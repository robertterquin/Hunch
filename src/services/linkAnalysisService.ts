import { z } from 'zod'
import { analyzeListingWithExplanation } from './openaiAnalysisService'
import type { SourceType } from '../types/analysis'

const ExtractedLinkSchema = z.object({
  url: z.string().url().max(2_048),
  title: z.string().min(1).max(240).optional(),
  text: z.string().trim().min(40).max(12_000),
}).strict()

const LinkErrorSchema = z.object({ message: z.string().min(1).max(500) }).passthrough()

const SOCIAL_PLATFORMS: ReadonlyArray<{ name: string; sourceType: SourceType; domains: readonly string[] }> = [
  { name: 'Facebook', sourceType: 'facebook', domains: ['facebook.com', 'fb.com', 'fb.watch', 'fb.me'] },
  { name: 'LinkedIn', sourceType: 'linkedin', domains: ['linkedin.com'] },
  { name: 'Instagram', sourceType: 'other', domains: ['instagram.com'] },
  { name: 'TikTok', sourceType: 'other', domains: ['tiktok.com'] },
  { name: 'X / Twitter', sourceType: 'other', domains: ['twitter.com', 'x.com'] },
]

function matchesDomain(host: string, domains: readonly string[]) {
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`))
}

export function detectSocialPlatform(url: string): { name: string; sourceType: SourceType } | null {
  try {
    const trimmed = url.trim()
    if (!trimmed) return null
    const parsed = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`)
    const host = parsed.hostname.toLowerCase().replace(/\.+$/, '')
    const match = SOCIAL_PLATFORMS.find((platform) => matchesDomain(host, platform.domains))
    return match ? { name: match.name, sourceType: match.sourceType } : null
  } catch {
    return null
  }
}

const EXTRACT_LINK_TIMEOUT_MS = 15_000

export function normalizePublicLinkInput(sourceUrl: string): string {
  const trimmed = sourceUrl.trim()
  if (!trimmed) {
    throw new Error('Enter one public HTTP or HTTPS listing link.')
  }
  const hasExplicitScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  const candidate = hasExplicitScheme ? trimmed : `https://${trimmed}`
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    throw new Error('Enter one valid public HTTP or HTTPS URL.')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only public HTTP or HTTPS links can be analyzed.')
  }
  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    throw new Error('Enter one valid public HTTP or HTTPS URL.')
  }
  return parsed.toString()
}

export async function analyzePublicLink(sourceUrl: string, options: { signal?: AbortSignal } = {}) {
  const normalizedUrl = normalizePublicLinkInput(sourceUrl)
  if (options.signal?.aborted) {
    throw new DOMException('Analysis cancelled.', 'AbortError')
  }

  const controller = new AbortController()
  let timedOut = false
  const onExternalAbort = () => controller.abort()
  options.signal?.addEventListener('abort', onExternalAbort, { once: true })
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, EXTRACT_LINK_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetch('/api/extract-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: normalizedUrl }),
      signal: controller.signal,
    })
  } catch (error) {
    if (options.signal?.aborted) throw error
    if (timedOut || (error as { name?: string })?.name === 'AbortError') {
      throw new Error('This page took too long to load. Paste the listing text manually instead.', { cause: error })
    }
    throw new Error('Hunch could not reach the link service right now. Paste the listing text manually instead.', { cause: error })
  } finally {
    globalThis.clearTimeout(timeoutId)
    options.signal?.removeEventListener('abort', onExternalAbort)
  }

  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = LinkErrorSchema.safeParse(payload)
    throw new Error(error.success ? error.data.message : 'Hunch could not read that public page. Paste the listing text manually instead.')
  }
  const extracted = ExtractedLinkSchema.safeParse(payload)
  if (!extracted.success) throw new Error('Hunch received an invalid page extraction. Paste the listing text manually instead.')
  return analyzeListingWithExplanation(
    {
      text: extracted.data.text,
      sourceType: 'public-link',
      sourceUrl: extracted.data.url,
      listingTitle: extracted.data.title,
    },
    options,
  )
}
