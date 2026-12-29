import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import { z } from 'zod'
import { Agent, fetch as undiciFetch, interceptors } from 'undici'
import { isRequestBodyTooLarge, MAX_LINK_BODY_BYTES } from './request-body.js'
import { consumeRateLimit, sendRateLimited } from './rate-limit.js'

const MAX_BODY_BYTES = 1_000_000
const MAX_REDIRECTS = 3
const FETCH_TIMEOUT_MS = 10_000
const EXTRACT_LINK_RATE_LIMIT = { prefix: 'extract-link', limit: 8, windowMs: 60_000 }

const LinkRequestSchema = z.object({
  url: z.string().trim().min(1).max(2_048),
}).strict()

export class LinkExtractionError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, status: number, message: string) {
    super(message)
    this.name = 'LinkExtractionError'
    this.code = code
    this.status = status
  }
}

export function parseExtractLinkBody(body: unknown) {
  if (typeof body !== 'string') return body
  try {
    return JSON.parse(body) as unknown
  } catch {
    return null
  }
}

function isBlockedIpv4(address: string) {
  const octets = address.split('.').map(Number)
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return true
  const [a, b, c] = octets
  return a === 0
    || a === 10
    || a === 127
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0 && (c === 0 || c === 2))
    || (a === 192 && b === 88 && c === 99)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113)
    || a >= 224
}

function ipv4FromGroups(high: number, low: number) {
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`
}

function expandIpv6(address: string) {
  let normalized = address
  const trailingIpv4 = normalized.match(/:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/)
  if (trailingIpv4) {
    const octets = trailingIpv4[1].split('.').map(Number)
    if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return null
    const high = ((octets[0] << 8) | octets[1]).toString(16)
    const low = ((octets[2] << 8) | octets[3]).toString(16)
    normalized = `${normalized.slice(0, normalized.length - trailingIpv4[1].length)}${high}:${low}`
  }

  const parts = normalized.split('::')
  if (parts.length > 2) return null
  const [head, tail] = parts
  const parseGroups = (part: string | undefined) => part ? part.split(':').filter(Boolean).map((group) => {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return NaN
    return Number.parseInt(group, 16)
  }) : []
  const headGroups = parseGroups(head)
  const tailGroups = parseGroups(tail)
  if ([...headGroups, ...tailGroups].some((group) => Number.isNaN(group)) || headGroups.length + tailGroups.length > 8) return null
  if (!normalized.includes('::') && headGroups.length !== 8) return null
  return [...headGroups, ...Array(8 - headGroups.length - tailGroups.length).fill(0), ...tailGroups]
}

export function isBlockedIpAddress(address: string) {
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, '')
  if (normalized.includes('%')) return true
  if (isIP(normalized) === 4) return isBlockedIpv4(normalized)
  if (isIP(normalized) !== 6) return true
  const groups = expandIpv6(normalized)
  if (!groups) return true
  const isIpv4Mapped = groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff
  if (isIpv4Mapped) return isBlockedIpv4(ipv4FromGroups(groups[6], groups[7]))
  const isIpv4Translated = groups.slice(0, 4).every((group) => group === 0) && groups[4] === 0xffff && groups[5] === 0
  if (isIpv4Translated) return isBlockedIpv4(ipv4FromGroups(groups[6], groups[7]))
  const isIpv4Compatible = groups.slice(0, 6).every((group) => group === 0) && (groups[6] !== 0 || groups[7] > 1)
  if (isIpv4Compatible) return isBlockedIpv4(ipv4FromGroups(groups[6], groups[7]))
  const isNat64 = groups[0] === 0x0064 && groups[1] === 0xff9b && (
    groups.slice(2, 6).every((group) => group === 0) || groups[2] === 0x0001
  )
  if (isNat64) return true
  if (groups[0] === 0x2002 && isBlockedIpv4(ipv4FromGroups(groups[1], groups[2]))) return true
  const first = groups[0]
  return groups.every((group) => group === 0)
    || (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1)
    || (first === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0)
    || (first & 0xffc0) === 0xfe80
    || (first & 0xffc0) === 0xfec0
    || (first & 0xfe00) === 0xfc00
    || (first & 0xff00) === 0xff00
    || (first === 0x2001 && groups[1] === 0x0db8)
}

function isWalledGardenHost(host: string) {
  return /(?:^|\.)(?:facebook\.com|fb\.com|fb\.watch|fb\.me|instagram\.com|linkedin\.com|tiktok\.com|twitter\.com|x\.com)$/i.test(host)
}

export function parsePublicUrl(input: string) {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    throw new LinkExtractionError('INVALID_URL', 400, 'Enter one valid public HTTP or HTTPS URL.')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new LinkExtractionError('UNSUPPORTED_URL', 400, 'Only public HTTP or HTTPS links can be analyzed.')
  }
  if (url.username || url.password || url.port) {
    throw new LinkExtractionError('UNSAFE_URL', 400, 'Use a standard public website link without credentials or a custom port.')
  }
  const host = url.hostname.toLowerCase().replace(/\.+$/, '')
  const ipCandidate = host.replace(/^\[|\]$/g, '')
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new LinkExtractionError('BLOCKED_HOST', 400, 'That link points to a private or local address and cannot be analyzed.')
  }
  if (isIP(ipCandidate) && isBlockedIpAddress(ipCandidate)) {
    throw new LinkExtractionError('BLOCKED_ADDRESS', 400, 'That link points to a private or reserved address and cannot be analyzed.')
  }
  if (isWalledGardenHost(host)) {
    throw new LinkExtractionError(
      'LOGIN_REQUIRED',
      422,
      'Social media links (such as Facebook, LinkedIn, or X) require a login and cannot be read directly via link. Paste the listing text manually instead.'
    )
  }
  url.hash = ''
  return url
}

interface VerifiedHost {
  address: string
  family: 4 | 6
}

export async function verifyPublicHost(url: URL): Promise<VerifiedHost> {
  let records
  try {
    records = await lookup(url.hostname, { all: true, verbatim: true })
  } catch {
    throw new LinkExtractionError('HOST_UNAVAILABLE', 422, 'Hunch could not reach that public page. Paste the listing text manually instead.')
  }
  if (!records.length || records.some((record) => isBlockedIpAddress(record.address))) {
    throw new LinkExtractionError('BLOCKED_ADDRESS', 400, 'That link resolves to a private or reserved address and cannot be analyzed.')
  }
  const record = records[0]
  return { address: record.address, family: record.family === 6 ? 6 : 4 }
}

async function readLimitedBody(response: Response) {
  const contentLength = Number(response.headers.get('content-length') ?? 0)
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new LinkExtractionError('PAGE_TOO_LARGE', 413, 'This page is too large to analyze. Paste the relevant listing text manually instead.')
  }
  if (!response.body) throw new LinkExtractionError('EMPTY_PAGE', 422, 'This page did not return readable listing text. Paste the listing text manually instead.')

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined)
        throw new LinkExtractionError('PAGE_TOO_LARGE', 413, 'This page is too large to analyze. Paste the relevant listing text manually instead.')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  const charsetMatch = response.headers.get('content-type')?.match(/charset=([^;\s]+)/i)
  const charset = charsetMatch?.[1]?.replace(/^["']|["']$/g, '').trim()
  if (charset) {
    try {
      return new TextDecoder(charset).decode(bytes)
    } catch {
      // Fall back to UTF-8 for unrecognized charset labels.
    }
  }
  return new TextDecoder('utf-8').decode(bytes)
}

function normalizeText(value: string) {
  return value.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
}

function validateExtractedText(text: string) {
  if (text.length < 40) {
    throw new LinkExtractionError('PAGE_TOO_SHORT', 422, 'This page does not expose enough readable listing text. Paste the listing text manually instead.')
  }
  if (text.length > 12_000) {
    throw new LinkExtractionError('PAGE_TOO_LONG', 422, 'This page has too much readable text to analyze safely. Paste the relevant listing section manually instead.')
  }
}

export function extractReadableHtml(html: string, pageUrl: string) {
  const { document } = parseHTML(html)
  if (!document.documentElement) {
    const text = normalizeText(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '))
    validateExtractedText(text)
    return { url: pageUrl, title: undefined, text }
  }
  document.querySelectorAll('script, style, noscript, svg, canvas, iframe, nav, footer, aside, button, input, select, textarea').forEach((element) => element.remove())
  let article: ReturnType<Readability['parse']> | null
  try {
    article = new Readability(document as unknown as Document, { charThreshold: 20 }).parse()
  } catch {
    article = null
  }
  const text = normalizeText(article?.textContent ?? document.body?.textContent ?? '')
  const title = normalizeText(article?.title ?? document.title ?? '')

  validateExtractedText(text)
  return { url: pageUrl, title: title.slice(0, 240) || undefined, text }
}

interface ExtractionDependencies {
  fetchFn?: typeof fetch
  verifyHost?: (url: URL) => Promise<VerifiedHost | void>
}

async function fetchPinnedUrl(url: URL, verifiedHost: VerifiedHost | void, fetchFn: typeof fetch, init: RequestInit) {
  if (fetchFn !== fetch || !verifiedHost) return { response: await fetchFn(url, init), close: undefined }

  const dispatcher = new Agent({
    interceptors: {
      Client: [interceptors.dns({
        lookup: (_origin, _options, callback) => {
          callback(null, [{ address: verifiedHost.address, family: verifiedHost.family, ttl: 0 }])
        },
      })],
    },
  })
  try {
    const response = await undiciFetch(url, {
      method: init.method,
      redirect: init.redirect,
      credentials: init.credentials,
      headers: init.headers as Record<string, string>,
      signal: init.signal ?? undefined,
      dispatcher,
    })
    return { response: response as unknown as Response, close: () => dispatcher.close() }
  } catch (error) {
    await dispatcher.close()
    throw error
  }
}

export async function extractPublicLink(input: string, dependencies: ExtractionDependencies = {}) {
  const fetchFn = dependencies.fetchFn ?? fetch
  const verifyHost = dependencies.verifyHost ?? verifyPublicHost
  let currentUrl = parsePublicUrl(input)
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const verifiedHost = await verifyHost(currentUrl)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    let response: Response
    let closeDispatcher: (() => Promise<void>) | undefined
    try {
      const fetched = await fetchPinnedUrl(currentUrl, verifiedHost, fetchFn, {
        method: 'GET',
        redirect: 'manual',
        credentials: 'omit',
        headers: {
          accept: 'text/html,application/xhtml+xml',
          'user-agent': 'HunchPublicLinkAnalyzer/1.0',
        },
        signal: controller.signal,
      })
      response = fetched.response
      closeDispatcher = fetched.close
    } catch (error) {
      if ((error as { name?: string }).name === 'AbortError') {
        throw new LinkExtractionError('FETCH_TIMEOUT', 504, 'This page took too long to load. Paste the listing text manually instead.')
      }
      throw new LinkExtractionError('FETCH_FAILED', 422, 'Hunch could not fetch that public page. Paste the listing text manually instead.')
    }
    try {
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel().catch(() => undefined)
        const location = response.headers.get('location')
        if (!location) throw new LinkExtractionError('BAD_REDIRECT', 422, 'This page returned an unusable redirect. Paste the listing text manually instead.')
        if (redirectCount === MAX_REDIRECTS) throw new LinkExtractionError('TOO_MANY_REDIRECTS', 422, 'This link redirected too many times. Paste the listing text manually instead.')
        currentUrl = parsePublicUrl(new URL(location, currentUrl).toString())
        continue
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined)
        throw new LinkExtractionError('PAGE_UNAVAILABLE', 422, 'This public page is unavailable or blocked. Paste the listing text manually instead.')
      }
      const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        await response.body?.cancel().catch(() => undefined)
        throw new LinkExtractionError('NOT_HTML', 422, 'This link does not return an HTML page. Paste the listing text manually instead.')
      }
      const html = await readLimitedBody(response)
      return extractReadableHtml(html, currentUrl.toString())
    } finally {
      clearTimeout(timer)
      if (closeDispatcher) await closeDispatcher()
    }
  }
  throw new LinkExtractionError('TOO_MANY_REDIRECTS', 422, 'This link redirected too many times. Paste the listing text manually instead.')
}

export default async function extractLink(request: VercelRequest, response: VercelResponse) {
  response.setHeader('Cache-Control', 'no-store')
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    return response.status(405).json({ error: 'METHOD_NOT_ALLOWED', message: 'Use POST to analyze a public link.' })
  }
  if (isRequestBodyTooLarge(request, MAX_LINK_BODY_BYTES)) {
    return response.status(413).json({ error: 'REQUEST_TOO_LARGE', message: 'The link request is too large.' })
  }
  const rateLimit = await consumeRateLimit(request, EXTRACT_LINK_RATE_LIMIT)
  if (!rateLimit.allowed) return sendRateLimited(response, rateLimit.retryAfterSeconds)

  const parsed = LinkRequestSchema.safeParse(parseExtractLinkBody(request.body))
  if (!parsed.success) return response.status(400).json({ error: 'INVALID_REQUEST', message: 'Provide one public HTTP or HTTPS URL.' })

  try {
    return response.status(200).json(await extractPublicLink(parsed.data.url))
  } catch (error) {
    if (error instanceof LinkExtractionError) return response.status(error.status).json({ error: error.code, message: error.message })
    return response.status(502).json({ error: 'LINK_UNAVAILABLE', message: 'Hunch could not read that public page. Paste the listing text manually instead.' })
  }
}
