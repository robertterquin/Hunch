import type { VercelRequest, VercelResponse } from '@vercel/node'
import { afterEach, describe, expect, it } from 'vitest'
import extractLink, { LinkExtractionError, extractPublicLink, extractReadableHtml, isBlockedIpAddress, parsePublicUrl } from '../../api/extract-link'
import { resetRateLimitForTests } from '../../api/rate-limit'

const pageHtml = '<html><head><title>Public Marketing OJT</title></head><body><main><h1>Marketing OJT</h1><p>Join a named company for an internship with a supervisor, clear work details, and an official application route.</p></main><script>ignore me</script></body></html>'
const publicHost = async () => undefined

afterEach(() => {
  resetRateLimitForTests()
})

function responseDouble() {
  const output = { statusCode: 0, body: undefined as Record<string, unknown> | undefined, headers: {} as Record<string, string> }
  const response = {
    status(statusCode: number) { output.statusCode = statusCode; return this },
    json(body: Record<string, unknown>) { output.body = body; return this },
    setHeader(name: string, value: string) { output.headers[name] = value },
  } as unknown as VercelResponse
  return { response, output }
}

describe('public-link extractor safeguards', () => {
  it('accepts public HTTP(S) links and removes URL fragments', () => {
    expect(parsePublicUrl('https://jobs.example.test/ojt#apply').toString()).toBe('https://jobs.example.test/ojt')
  })

  it('rejects unsupported, localhost, private IPv4 and reserved IPv6 targets', () => {
    expect(() => parsePublicUrl('file:///listing.html')).toThrow(LinkExtractionError)
    expect(() => parsePublicUrl('http://localhost/listing')).toThrow(LinkExtractionError)
    expect(() => parsePublicUrl('http://localhost./listing')).toThrow(expect.objectContaining({ code: 'BLOCKED_HOST', status: 400 }))
    expect(() => parsePublicUrl('http://internal.local./listing')).toThrow(expect.objectContaining({ code: 'BLOCKED_HOST', status: 400 }))
    expect(() => parsePublicUrl('http://192.168.1.5/listing')).toThrow(LinkExtractionError)
    expect(() => parsePublicUrl('http://[::1]/listing')).toThrow(expect.objectContaining({ code: 'BLOCKED_ADDRESS', status: 400 }))
    expect(() => parsePublicUrl('http://[fd00::1]/listing')).toThrow(expect.objectContaining({ code: 'BLOCKED_ADDRESS', status: 400 }))
    expect(() => parsePublicUrl('http://[::ffff:127.0.0.1]/listing')).toThrow(expect.objectContaining({ code: 'BLOCKED_ADDRESS', status: 400 }))
    expect(isBlockedIpAddress('127.0.0.1')).toBe(true)
    expect(isBlockedIpAddress('169.254.169.254')).toBe(true)
    expect(isBlockedIpAddress('::1')).toBe(true)
    expect(isBlockedIpAddress('::ffff:7f00:1')).toBe(true)
    expect(isBlockedIpAddress('fd00::1')).toBe(true)
    expect(isBlockedIpAddress('2001:db8::1')).toBe(true)
    expect(isBlockedIpAddress('64:ff9b::169.254.169.254')).toBe(true)
    expect(isBlockedIpAddress('2002:7f00:0001::')).toBe(true)
    expect(isBlockedIpAddress('100::1')).toBe(true)
    expect(isBlockedIpAddress('fec0::1')).toBe(true)
    expect(isBlockedIpAddress('fe80::1%eth0')).toBe(true)
    expect(isBlockedIpAddress('203.0.113.5')).toBe(true)
    expect(isBlockedIpAddress('198.51.100.12')).toBe(true)
    expect(isBlockedIpAddress('192.0.2.1')).toBe(true)
    expect(isBlockedIpAddress('203.0.1.10')).toBe(false)
    expect(isBlockedIpAddress('198.51.10.20')).toBe(false)
    expect(isBlockedIpAddress('8.8.8.8')).toBe(false)
  })

  it('rejects login-walled social platforms while allowing similarly named domains', () => {
    expect(() => parsePublicUrl('https://www.facebook.com/groups/123/posts/456')).toThrowError(
      /require a login and cannot be read directly/
    )
    expect(() => parsePublicUrl('https://facebook.com./groups/123')).toThrow(
      expect.objectContaining({ code: 'LOGIN_REQUIRED', status: 422 })
    )
    expect(() => parsePublicUrl('https://linkedin.com/jobs/view/123')).toThrowError(
      /require a login and cannot be read directly/
    )
    expect(() => parsePublicUrl('https://x.com/hunch/status/123')).toThrow(
      expect.objectContaining({ code: 'LOGIN_REQUIRED', status: 422 })
    )
    expect(() => parsePublicUrl('https://mobile.twitter.com/hunch/status/123')).toThrow(
      expect.objectContaining({ code: 'LOGIN_REQUIRED', status: 422 })
    )
    expect(parsePublicUrl('https://jobs.netflix.com/ojt').hostname).toBe('jobs.netflix.com')
    expect(parsePublicUrl('https://careers.dropbox.com/intern').hostname).toBe('careers.dropbox.com')
  })

  it('extracts readable HTML including job headers and form-wrapped portals while rejecting out-of-range pages', () => {
    const page = extractReadableHtml(pageHtml, 'https://jobs.example.test/ojt')
    expect(page.title).toBe('Public Marketing OJT')
    expect(page.text).toContain('named company')

    const formWrappedPortal = '<html><head><title>Portal OJT</title></head><body><form><header><h1>Brightline Digital Services</h1></header><p>Web Operations OJT for 400 hours under supervisor Ana Reyes with official careers application details.</p><button>Apply now</button></form></body></html>'
    const extractedPortal = extractReadableHtml(formWrappedPortal, 'https://portal.example.test/ojt')
    expect(extractedPortal.text).toContain('Brightline Digital Services')
    expect(extractedPortal.text).toContain('Ana Reyes')
    expect(extractedPortal.text).not.toContain('Apply now')

    expect(() => extractReadableHtml('<html><body>Too short</body></html>', 'https://jobs.example.test/ojt')).toThrow(LinkExtractionError)
    expect(() => extractReadableHtml(`<html><body>${'listing text '.repeat(1_100)}</body></html>`, 'https://jobs.example.test/ojt')).toThrow(LinkExtractionError)
  })

  it('follows a safe canonical redirect and extracts the title and text', async () => {
    const fetchFn = async (url: URL | RequestInfo) => String(url).includes('/old')
      ? new Response(null, { status: 302, headers: { location: '/marketing-ojt' } })
      : new Response(pageHtml, { status: 200, headers: { 'content-type': 'text/html' } })

    await expect(extractPublicLink('https://jobs.example.test/old', { fetchFn, verifyHost: publicHost })).resolves.toMatchObject({
      url: 'https://jobs.example.test/marketing-ojt',
      title: 'Public Marketing OJT',
    })
  })

  it('returns safe recovery errors for timeout, oversized, non-HTML, and JavaScript-only pages', async () => {
    const cases: Array<{ response: Promise<Response>; code: string }> = [
      { response: Promise.resolve(new Response('file', { status: 200, headers: { 'content-type': 'application/pdf' } })), code: 'NOT_HTML' },
      { response: Promise.resolve(new Response('<html><body>small</body></html>', { status: 200, headers: { 'content-type': 'text/html' } })), code: 'PAGE_TOO_SHORT' },
      { response: Promise.resolve(new Response('<html><body><script>document.write("listing")</script></body></html>', { status: 200, headers: { 'content-type': 'text/html' } })), code: 'PAGE_TOO_SHORT' },
      { response: Promise.resolve(new Response('ignored', { status: 200, headers: { 'content-type': 'text/html', 'content-length': '1000001' } })), code: 'PAGE_TOO_LARGE' },
    ]
    for (const testCase of cases) {
      await expect(extractPublicLink('https://jobs.example.test/ojt', { fetchFn: () => testCase.response, verifyHost: publicHost })).rejects.toMatchObject({ code: testCase.code })
    }
    await expect(extractPublicLink('https://jobs.example.test/ojt', { fetchFn: async () => { throw { name: 'AbortError' } }, verifyHost: publicHost })).rejects.toMatchObject({ code: 'FETCH_TIMEOUT' })
  })

  it('rejects invalid request methods and bodies before fetching a page', async () => {
    const method = responseDouble()
    await extractLink({ method: 'GET', body: {} } as VercelRequest, method.response)
    expect(method.output.statusCode).toBe(405)
    expect(method.output.headers.Allow).toBe('POST')
    expect(method.output.headers['Cache-Control']).toBe('no-store')

    const invalid = responseDouble()
    await extractLink({ method: 'POST', body: {} } as VercelRequest, invalid.response)
    expect(invalid.output.statusCode).toBe(400)
  })

  it('rejects oversized link request bodies before extraction', async () => {
    const oversized = responseDouble()
    await extractLink({ method: 'POST', headers: { 'content-length': '20000' }, body: { url: 'https://jobs.example.test/ojt' } } as VercelRequest, oversized.response)
    expect(oversized.output.statusCode).toBe(413)
    expect(oversized.output.body?.error).toBe('REQUEST_TOO_LARGE')
  })

  it('revalidates every redirect destination before fetching it', async () => {
    const checked: string[] = []
    const fetchFn = async () => new Response(null, { status: 302, headers: { location: 'https://internal.example.test/secret' } })
    const verifyHost = async (url: URL) => {
      checked.push(url.hostname)
      if (url.hostname === 'internal.example.test') throw new LinkExtractionError('BLOCKED_ADDRESS', 400, 'blocked')
      return undefined
    }

    await expect(extractPublicLink('https://jobs.example.test/ojt', { fetchFn, verifyHost })).rejects.toMatchObject({ code: 'BLOCKED_ADDRESS' })
    expect(checked).toEqual(['jobs.example.test', 'internal.example.test'])
  })

  it('rate limits repeated public-link extraction requests', async () => {
    for (let index = 0; index < 8; index += 1) {
      const { response, output } = responseDouble()
      await extractLink({ method: 'POST', headers: {}, body: { url: 'not-a-url' } } as VercelRequest, response)
      expect(output.statusCode).toBe(400)
    }

    const limited = responseDouble()
    await extractLink({ method: 'POST', headers: {}, body: { url: 'not-a-url' } } as VercelRequest, limited.response)
    expect(limited.output.statusCode).toBe(429)
    expect(limited.output.headers['Retry-After']).toBeDefined()
  })
})
