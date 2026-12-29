import { analysisFixtures, getFixtureById } from '../data/analysisFixtures'
import { RULE_ENGINE_VERSION } from '../data/ruleCatalog'
import { runRuleEngine, type RuleEngineResult } from './ruleEngine'
import type { AnalysisFixture, AnalysisInput, AnalysisReport, ChecklistItem, SourceType } from '../types/analysis'

const delay = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

function chooseFixture(input: AnalysisInput): AnalysisFixture | undefined {
  if (input.fixtureId) {
    const requestedFixture = getFixtureById(input.fixtureId)
    if (requestedFixture) return requestedFixture
  }

  return analysisFixtures.find((fixture) => fixture.text.trim() === input.text.trim())
}

function deriveListingTitle(text: string) {
  const firstLine = text.split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).find(Boolean) ?? ''
  if (!firstLine) return 'Submitted listing'
  if (firstLine.length <= 64) return firstLine.replace(/[.!?]+$/, '') || 'Submitted listing'
  const clipped = firstLine.slice(0, 61).replace(/\s+\S*$/, '').trim().replace(/[.!?,;:]+$/, '')
  return `${clipped || firstLine.slice(0, 61).replace(/[.!?,;:]+$/, '')}...`
}

function makeFlags(result: RuleEngineResult) {
  return result.findings.map((finding, index) => ({
    id: `${finding.ruleId}-${index + 1}`,
    ruleId: finding.ruleId,
    source: 'rule' as const,
    category: finding.category,
    title: finding.title,
    severity: finding.severity,
    explanation: finding.explanation,
    evidence: finding.evidence,
    scoreImpact: finding.scoreImpact,
    confidence: finding.confidence,
    nextAction: finding.nextAction,
  }))
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function generateReportId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `analysis-${crypto.randomUUID()}`
  }
  return `analysis-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function makeChecklist(result: RuleEngineResult, fixture?: AnalysisFixture): ChecklistItem[] {
  if (result.findings.length > 0) {
    const seen = new Set<string>()
    const items: ChecklistItem[] = []
    for (const finding of result.findings) {
      const key = finding.nextAction.trim().toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      items.push({
        id: `${finding.ruleId}-check-${items.length + 1}`,
        label: capitalize(finding.nextAction),
        reason: finding.explanation,
        completed: false,
        relatedCategory: finding.category,
      })
    }
    return items
  }
  const themes = fixture?.expected.checklistThemes ?? ['verify the company independently before applying']
  return [...new Set(themes)].map((theme, index) => ({
    id: `general-verification-check-${index + 1}`,
    label: capitalize(theme),
    reason: 'A practical verification step before applying.',
    completed: false,
    relatedCategory: undefined,
  }))
}

function resultStateFor(result: RuleEngineResult) {
  if (result.confidence === 'low' || result.missingInformation.length > 3) return 'partial-uncertain' as const
  return result.riskLevel
}

function summaryFor(result: RuleEngineResult) {
  if (result.riskLevel === 'high-risk') return 'This post contains several visible warning signals that should be verified before you proceed.'
  if (result.findings.length === 0 && result.confidence === 'high') return 'Few visible warning signals were found. Verify the company independently before applying.'
  if (result.findings.length === 0) return 'The available details do not show a major warning category, but independent verification is still important.'
  return 'This post has some warning signals or missing details. Request more information before you proceed.'
}

function uncertaintyFor(result: RuleEngineResult) {
  if (result.missingInformation.length === 0) return 'This estimate is based on the visible details in the submitted post.'
  if (result.confidence === 'high') {
    return `Strong visible signals were found, though the post does not provide ${result.missingInformation.slice(0, 2).join(' or ')}.`
  }
  return `This estimate has ${result.confidence} confidence because the post does not provide ${result.missingInformation.slice(0, 2).join(' or ')}.`
}

function makeReport(result: RuleEngineResult, options: { fixture?: AnalysisFixture; id?: string; sourceType: SourceType; text: string; createdAt?: string; sourceUrl?: string; listingTitle?: string }): AnalysisReport {
  return {
    id: options.id ?? generateReportId(),
    fixtureId: options.fixture?.id ?? 'custom-listing',
    listingTitle: options.listingTitle ?? options.fixture?.title ?? deriveListingTitle(options.text),
    sourceUrl: options.sourceUrl,
    sourceType: options.sourceType,
    originalText: options.text,
    riskScore: result.score,
    riskLevel: result.riskLevel,
    resultState: resultStateFor(result),
    confidence: result.confidence,
    summary: summaryFor(result),
    uncertainty: uncertaintyFor(result),
    flags: makeFlags(result),
    missingInformation: result.missingInformation,
    checklist: makeChecklist(result, options.fixture),
    scoreBreakdown: result.scoreBreakdown,
    explanationSource: 'rules',
    studentAdvice: result.findings[0]?.nextAction ?? 'Verify the opportunity through an official company or school channel before applying.',
    analysisVersion: RULE_ENGINE_VERSION,
    createdAt: options.createdAt ?? new Date().toISOString(),
  }
}

export function createMockReport(
  fixture: AnalysisFixture,
  options: { id?: string; sourceType?: AnalysisInput['sourceType']; text?: string; createdAt?: string; sourceUrl?: string; listingTitle?: string } = {},
): AnalysisReport {
  const text = options.text ?? fixture.text
  return makeReport(runRuleEngine(text), { fixture, id: options.id, sourceType: options.sourceType ?? fixture.sourceType, text, createdAt: options.createdAt, sourceUrl: options.sourceUrl, listingTitle: options.listingTitle })
}

export async function analyzeListing(input: AnalysisInput): Promise<AnalysisReport> {
  const normalizedText = input.text.trim()
  if (normalizedText.length < 40) throw new Error('Paste at least 40 characters so Hunch has enough detail to analyze.')
  await delay(320)
  const fixture = chooseFixture({ ...input, text: normalizedText })
  return makeReport(runRuleEngine(normalizedText), { fixture, sourceType: input.sourceType, text: normalizedText, sourceUrl: input.sourceUrl, listingTitle: input.listingTitle })
}

export function buildRuleOnlyReport(input: AnalysisInput, result = runRuleEngine(input.text)) {
  const normalizedText = input.text.trim()
  if (normalizedText.length < 40) throw new Error('Paste at least 40 characters so Hunch has enough detail to analyze.')
  const fixture = chooseFixture({ ...input, text: normalizedText })
  return makeReport(result, { fixture, sourceType: input.sourceType, text: normalizedText, sourceUrl: input.sourceUrl, listingTitle: input.listingTitle })
}
