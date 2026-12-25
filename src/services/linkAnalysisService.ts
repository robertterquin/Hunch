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

export async function analyzePublicLink(sourceUrl: string) {
  const response = await fetch('/api/extract-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: sourceUrl.trim() }),
  })
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = LinkErrorSchema.safeParse(payload)
    throw new Error(error.success ? error.data.message : 'Hunch could not read that public page. Paste the listing text manually instead.')
  }
  const extracted = ExtractedLinkSchema.safeParse(payload)
  if (!extracted.success) throw new Error('Hunch received an invalid page extraction. Paste the listing text manually instead.')
  return analyzeListingWithExplanation({
    text: extracted.data.text,
    sourceType: 'public-link',
    sourceUrl: extracted.data.url,
    listingTitle: extracted.data.title,
  })
}
