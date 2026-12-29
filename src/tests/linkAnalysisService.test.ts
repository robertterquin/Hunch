import { afterEach, describe, expect, it, vi } from 'vitest'

const { analyzeListingWithExplanation } = vi.hoisted(() => ({ analyzeListingWithExplanation: vi.fn() }))

vi.mock('../services/openaiAnalysisService', () => ({ analyzeListingWithExplanation }))

import { analyzePublicLink, detectSocialPlatform, normalizePublicLinkInput } from '../services/linkAnalysisService'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('public-link analysis client', () => {
  it('passes extracted content to the existing analysis service with its canonical URL and title', async () => {
    const report = { id: 'report-1' }
    analyzeListingWithExplanation.mockResolvedValue(report)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        url: 'https://jobs.example.test/ojt',
        title: 'Marketing OJT',
        text: 'A public OJT listing with a named company, supervisor, and enough text for a meaningful Hunch analysis.',
      }),
    }))

    await expect(analyzePublicLink('https://jobs.example.test/ojt')).resolves.toBe(report)
    expect(analyzeListingWithExplanation).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceType: 'public-link',
        sourceUrl: 'https://jobs.example.test/ojt',
        listingTitle: 'Marketing OJT',
      }),
      expect.any(Object),
    )
  })

  it('returns the server recovery message when extraction is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ message: 'This page is private. Paste the listing text manually instead.' }),
    }))
    await expect(analyzePublicLink('https://private.example.test/ojt')).rejects.toThrow('Paste the listing text manually instead.')
  })

  it('matches social platforms on exact or subdomain boundaries without blocking lookalike domains', () => {
    expect(detectSocialPlatform('https://www.facebook.com/groups/123')).toEqual({ name: 'Facebook', sourceType: 'facebook' })
    expect(detectSocialPlatform('https://fb.me/post/123')).toEqual({ name: 'Facebook', sourceType: 'facebook' })
    expect(detectSocialPlatform('https://www.linkedin.com/jobs/view/123')).toEqual({ name: 'LinkedIn', sourceType: 'linkedin' })
    expect(detectSocialPlatform('https://x.com/recruiter/status/123')).toEqual({ name: 'X / Twitter', sourceType: 'other' })
    expect(detectSocialPlatform('https://mobile.twitter.com/recruiter/status/123')).toEqual({ name: 'X / Twitter', sourceType: 'other' })
    expect(detectSocialPlatform('https://jobs.netflix.com/ojt')).toBeNull()
    expect(detectSocialPlatform('https://careers.dropbox.com/intern')).toBeNull()
    expect(detectSocialPlatform('https://careers.fedex.com/role')).toBeNull()
    expect(detectSocialPlatform('https://myfb.com/jobs')).toBeNull()
  })

  it('normalizes schemeless URLs, rejects unsafe schemes, and handles timeout aborts cleanly', async () => {
    expect(normalizePublicLinkInput('careers.example.test/ojt')).toBe('https://careers.example.test/ojt')
    expect(() => normalizePublicLinkInput('javascript:alert(1)')).toThrow(/Only public HTTP or HTTPS/)
    expect(() => normalizePublicLinkInput('file:///etc/passwd')).toThrow(/Only public HTTP or HTTPS/)

    const fetchMock = vi.fn().mockRejectedValue(Object.assign(new Error('timeout'), { name: 'AbortError' }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(analyzePublicLink('careers.example.test/ojt')).rejects.toThrow(/took too long to load/)
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({ url: 'https://careers.example.test/ojt' })
  })
})
