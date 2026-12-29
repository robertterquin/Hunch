import type { AnalysisReport, RedFlag, RiskCategory } from '../types/analysis'

export type VerificationAudience = 'recruiter' | 'coordinator'

export interface AnnotatedSegment {
  text: string
  flagId?: string
  flagTitle?: string
  severity?: RedFlag['severity']
  scoreImpact?: number
}

interface MatchedSpan {
  start: number
  end: number
  flag: RedFlag
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function findEvidenceSpan(originalText: string, evidence: string): { start: number; end: number } | null {
  const trimmed = evidence.trim()
  if (!trimmed) return null

  const exactIndex = originalText.indexOf(trimmed)
  if (exactIndex !== -1) return { start: exactIndex, end: exactIndex + trimmed.length }

  const lowerIndex = originalText.toLowerCase().indexOf(trimmed.toLowerCase())
  if (lowerIndex !== -1) return { start: lowerIndex, end: lowerIndex + trimmed.length }

  // Match across whitespace differences (e.g. newlines vs spaces from normalized text).
  const tokens = trimmed.split(/\s+/).filter(Boolean).map(escapeRegex)
  if (tokens.length === 0) return null
  const pattern = new RegExp(tokens.join('\\s+'), 'i')
  const match = pattern.exec(originalText)
  if (!match || match.index === undefined) return null
  return { start: match.index, end: match.index + match[0].length }
}

export function buildAnnotatedListingSegments(originalText: string, flags: RedFlag[]): AnnotatedSegment[] {
  if (!originalText) return []
  if (flags.length === 0) return [{ text: originalText }]

  const spans: MatchedSpan[] = []
  for (const flag of flags) {
    const span = findEvidenceSpan(originalText, flag.evidence)
    if (span && span.end > span.start) {
      spans.push({ start: span.start, end: span.end, flag })
    }
  }

  if (spans.length === 0) return [{ text: originalText }]

  spans.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start
    if (a.flag.severity !== b.flag.severity) return a.flag.severity === 'high' ? -1 : 1
    return (b.end - b.start) - (a.end - a.start)
  })

  const nonOverlapping: MatchedSpan[] = []
  let cursor = 0
  for (const span of spans) {
    if (span.start < cursor) continue
    nonOverlapping.push(span)
    cursor = span.end
  }

  const segments: AnnotatedSegment[] = []
  let offset = 0
  for (const span of nonOverlapping) {
    if (span.start > offset) {
      segments.push({ text: originalText.slice(offset, span.start) })
    }
    segments.push({
      text: originalText.slice(span.start, span.end),
      flagId: span.flag.id,
      flagTitle: span.flag.title,
      severity: span.flag.severity,
      scoreImpact: span.flag.scoreImpact,
    })
    offset = span.end
  }
  if (offset < originalText.length) {
    segments.push({ text: originalText.slice(offset) })
  }
  return segments
}

export function extractPositiveSignals(originalText: string, flags: RedFlag[]): string[] {
  const categories = new Set(flags.map((flag) => flag.category))
  const signals: string[] = []

  if (/https?:\/\/[^\s]+/i.test(originalText)) {
    signals.push('Includes a web link you can inspect independently')
  }
  if (/\b(?:supervisor|mentor|team lead|operations lead)\b/i.test(originalText)) {
    signals.push('Names a supervisor, mentor, or supervising team')
  }
  if (!categories.has('vague-role') && /\b(?:\d{2,4}\s*-?\s*hours?|monday\s+to\s+friday|schedule:)/i.test(originalText)) {
    signals.push('States a concrete OJT schedule or hour requirement')
  }
  if (!categories.has('payment-request') && /\b(?:no|without)\b[^.!?\n]{0,45}\bfee\b/i.test(originalText)) {
    signals.push('Explicitly states no application or training fee')
  }
  if (/\b(?:school\s+(?:placement|ojt|coordinator|endorsement)|placement\s+form)\b/i.test(originalText)) {
    signals.push('References a school OJT coordinator or placement channel')
  }
  if (!categories.has('sensitive-information') && /\b(?:will not|won't|do not|don't|no)\b[^.!?\n]{0,55}\b(?:government ids?|bank details?|passwords?)\b/i.test(originalText)) {
    signals.push('Notes that sensitive IDs or bank details are not needed upfront')
  }

  return signals
}

export function synthesizeTopGuidance(report: AnalysisReport): string {
  const highFlags = report.flags.filter((flag) => flag.severity === 'high')
  const categories = new Set(highFlags.map((flag) => flag.category))
  if (categories.has('payment-request') && categories.has('sensitive-information')) {
    return 'Do not pay any fee or send IDs/bank details yet. Ask your school OJT coordinator to verify this listing first.'
  }
  if (highFlags.length > 1) {
    return 'Multiple high-risk signals were found. Pause and verify the company through your school OJT coordinator before replying.'
  }
  return report.studentAdvice
}

export function buildCoordinatorSummary(report: AnalysisReport): string {
  const level = report.riskLevel === 'high-risk' ? 'High risk' : report.riskLevel === 'caution' ? 'Caution' : 'Low risk'
  const lines: string[] = [
    `Hunch OJT Check — ${report.listingTitle ?? 'Submitted listing'}`,
    `Estimate: ${level} (${report.riskScore}/100, ${report.confidence} confidence)`,
    '',
    `Summary: ${report.summary}`,
  ]
  if (report.sourceUrl) {
    lines.push(`Source URL: ${report.sourceUrl}`)
  }
  if (report.flags.length > 0) {
    lines.push('', 'Flagged signals:')
    for (const flag of report.flags) {
      lines.push(`- ${flag.title} (${flag.severity}, +${flag.scoreImpact} pts): "${flag.evidence}"`)
    }
  } else {
    lines.push('', 'Flagged signals: None detected by built-in rules.')
  }
  if (report.missingInformation.length > 0) {
    lines.push('', `Missing details to clarify: ${report.missingInformation.join('; ')}.`)
  }
  if (report.checklist.length > 0) {
    lines.push('', 'Suggested verification steps:')
    for (const item of report.checklist.slice(0, 5)) {
      lines.push(`- [ ] ${item.label}`)
    }
  }
  lines.push('', 'Note: Hunch screens visible warning signals and is not proof that a listing is legitimate or fraudulent.')
  return lines.join('\n')
}

const recruiterQuestionByCategory: Record<RiskCategory, string> = {
  'payment-request': 'Our school does not allow upfront training or registration fees for OJT. Could you confirm that no payment or deposit is required before starting?',
  'sensitive-information': 'Can we defer government IDs, bank details, or personal documents until after formal acceptance and school endorsement signing?',
  'vague-company': 'Could you share the full registered company name, office address, and official website?',
  'suspicious-email': 'Could you share an official company email address or HR contact I can include in my school endorsement?',
  'vague-role': 'Could you share the written job description, OJT schedule/hours, and my assigned supervisor?',
  'chat-only-hiring': 'Is there an official application portal, company email, or school placement channel where I can submit my resume?',
  'unrealistic-compensation': 'Could you clarify the allowance or compensation terms in writing?',
  'urgency-pressure': 'Could you share the standard interview process and application deadline so I can coordinate with our OJT office?',
}

export function buildVerificationMessage(report: AnalysisReport, audience: VerificationAudience): string {
  const title = report.listingTitle?.trim()
  const titleReference = title && title !== 'Submitted listing' ? ` ("${title}")` : ''
  const prioritizedFlags = [...report.flags].sort((left, right) => {
    if (left.severity !== right.severity) return left.severity === 'high' ? -1 : 1
    return right.scoreImpact - left.scoreImpact
  })

  if (audience === 'coordinator') {
    const level = report.riskLevel === 'high-risk' ? 'High risk' : report.riskLevel === 'caution' ? 'Caution' : 'Low risk'
    const lines: string[] = [
      `Hello Ma'am/Sir, could you help me verify an OJT/internship listing${titleReference} before I apply?`,
    ]
    if (report.sourceUrl) {
      lines.push('', `Listing link: ${report.sourceUrl}`)
    }
    lines.push('', `Hunch risk estimate: ${level} (${report.riskScore}/100)`)
    if (prioritizedFlags.length > 0) {
      lines.push('', 'Signals that stood out:')
      for (const flag of prioritizedFlags.slice(0, 5)) {
        lines.push(`- ${flag.title}: "${flag.evidence}"`)
      }
    } else {
      lines.push('', 'No major warning flags appeared in the text, though I want to verify the host company before sending my resume.')
    }
    if (report.missingInformation.length > 0) {
      lines.push('', `Details still missing: ${report.missingInformation.join(', ')}.`)
    }
    lines.push('', 'Could you confirm whether this organization has an active partnership or MOA with our school, or advise if I should skip it? Thank you!')
    return lines.join('\n')
  }

  const questions: string[] = []
  const seenCategories = new Set<RiskCategory>()
  for (const flag of prioritizedFlags) {
    if (seenCategories.has(flag.category)) continue
    seenCategories.add(flag.category)
    questions.push(recruiterQuestionByCategory[flag.category])
  }

  if (questions.length === 0) {
    questions.push(
      'Could you confirm the official company contact and assigned supervisor for my school endorsement letter?',
      'Could you confirm the OJT schedule, required hours, and onboarding steps after the interview?',
    )
  }

  const lines: string[] = [
    `Hello! I saw the OJT/internship listing${titleReference} and I'm interested in applying. Before I submit my requirements, could you help me clarify a few details for my school's OJT clearance?`,
    '',
    ...questions.slice(0, 5).map((question, index) => `${index + 1}. ${question}`),
    '',
    'Thank you! Once confirmed, I will coordinate with our school OJT coordinator right away.',
  ]
  return lines.join('\n')
}
