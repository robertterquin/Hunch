import { describe, expect, it } from 'vitest'
import { getFixtureById } from '../data/analysisFixtures'
import { buildCoordinatorSummary, buildAnnotatedListingSegments, buildVerificationMessage, extractPositiveSignals, synthesizeTopGuidance } from '../services/evidenceHighlights'
import { createMockReport } from '../services/mockAnalysisService'

describe('evidence highlighting and report helpers', () => {
  it('highlights matched evidence spans while preserving originalText verbatim', () => {
    const suspicious = getFixtureById('suspicious-01')!
    const report = createMockReport(suspicious)
    const segments = buildAnnotatedListingSegments(report.originalText, report.flags)

    expect(segments.map((segment) => segment.text).join('')).toBe(report.originalText)
    const highlighted = segments.filter((segment) => Boolean(segment.flagId))
    expect(highlighted.length).toBeGreaterThanOrEqual(4)
    expect(highlighted.some((segment) => segment.severity === 'high')).toBe(true)
  })

  it('matches evidence across line breaks and handles empty flags safely', () => {
    const suspicious = getFixtureById('suspicious-01')!
    const report = createMockReport(suspicious)
    const multilineText = report.originalText.replace('registration and training fee', 'registration\nand training fee')
    const segments = buildAnnotatedListingSegments(multilineText, report.flags)

    expect(segments.map((segment) => segment.text).join('')).toBe(multilineText)
    expect(segments.some((segment) => segment.flagId && segment.text.includes('registration\nand training fee'))).toBe(true)

    expect(buildAnnotatedListingSegments('Plain text listing', [])).toEqual([{ text: 'Plain text listing' }])
  })

  it('extracts positive verification signals for structured low-risk listings', () => {
    const safe = getFixtureById('safe-01')!
    const safeReport = createMockReport(safe)
    const positives = extractPositiveSignals(safeReport.originalText, safeReport.flags)
    expect(positives.length).toBeGreaterThanOrEqual(4)

    const suspicious = getFixtureById('suspicious-01')!
    const suspiciousReport = createMockReport(suspicious)
    expect(extractPositiveSignals(suspiciousReport.originalText, suspiciousReport.flags)).toEqual([])
  })

  it('synthesizes combined guidance when both payment and ID risks are flagged', () => {
    const suspicious = createMockReport(getFixtureById('suspicious-01')!)
    const guidance = synthesizeTopGuidance(suspicious)
    expect(guidance.toLowerCase()).toContain('fee')
    expect(guidance.toLowerCase()).toContain('id')
  })

  it('formats a cautious plain-text brief for an OJT coordinator', () => {
    const suspicious = createMockReport(getFixtureById('suspicious-01')!)
    const brief = buildCoordinatorSummary(suspicious)
    expect(brief).toContain('High risk')
    expect(brief).toContain('Flagged signals:')
    expect(brief).toContain('Suggested verification steps:')
    expect(brief).toContain('not proof that a listing is legitimate or fraudulent')
  })

  it('builds tailored recruiter and coordinator verification messages from detected flags', () => {
    const suspicious = createMockReport(getFixtureById('suspicious-01')!)
    const recruiterMsg = buildVerificationMessage(suspicious, 'recruiter')
    expect(recruiterMsg).toContain('school\'s OJT clearance')
    expect(recruiterMsg).toContain('no payment or deposit is required')
    expect(recruiterMsg).toContain('government IDs')
    expect(recruiterMsg.toLowerCase()).not.toContain('scam')

    const coordinatorMsg = buildVerificationMessage(suspicious, 'coordinator')
    expect(coordinatorMsg).toContain('Hello Ma\'am/Sir')
    expect(coordinatorMsg).toContain('High risk')
    expect(coordinatorMsg).toContain('MOA')

    const safe = createMockReport(getFixtureById('safe-01')!)
    const safeRecruiterMsg = buildVerificationMessage(safe, 'recruiter')
    expect(safeRecruiterMsg).toContain('assigned supervisor')
    expect(safeRecruiterMsg).toContain('OJT schedule')
  })
})
