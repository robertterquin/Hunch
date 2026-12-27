import rawFixtureData from '../../fixtures/hunch-analysis-fixtures.json'
import { getFixtureTitle } from './analysisFixtures'
import { RULE_CATALOG } from './ruleCatalog'
import type { AnalysisReport, RiskCategory, SourceType } from '../types/analysis'

interface CalibrationEntry {
  category: RiskCategory
  positive: string
  nonTriggering: string
  falsePositiveRisk: string
  expectedSeverity: 'medium' | 'high'
}

const calibrationByCategory = Object.fromEntries(
  (rawFixtureData.ruleCalibration as CalibrationEntry[]).map((entry) => [entry.category, entry]),
) as Partial<Record<RiskCategory, CalibrationEntry>>

const guideFixtures: Partial<Record<RiskCategory, string>> = {
  'payment-request': 'suspicious-01',
  'suspicious-email': 'informal-01',
  'vague-company': 'incomplete-01',
  'vague-role': 'incomplete-01',
  'unrealistic-compensation': 'suspicious-01',
  'urgency-pressure': 'suspicious-01',
  'chat-only-hiring': 'incomplete-01',
  'sensitive-information': 'suspicious-01',
}

const guideIcons: Record<RiskCategory, string> = {
  'payment-request': 'ph:warning-circle-duotone',
  'sensitive-information': 'ph:lock-simple-duotone',
  'suspicious-email': 'ph:magnifying-glass-duotone',
  'vague-company': 'ph:file-magnifying-glass',
  'vague-role': 'ph:list-checks-duotone',
  'unrealistic-compensation': 'ph:file-text',
  'urgency-pressure': 'ph:warning-circle',
  'chat-only-hiring': 'ph:link-simple',
}

const guideContextNotes: Record<RiskCategory, string> = {
  'payment-request': 'Some legitimate posts explicitly state that no fee is required. Hunch ignores clear fee denials and only flags wording that asks for upfront payments or deposits.',
  'suspicious-email': 'Small organizations, school offices, and local businesses sometimes use Gmail or Yahoo addresses. Treat a free inbox as a prompt to verify the company through an official site or your coordinator.',
  'vague-company': 'Forwarded posts from classmates or group chats often drop company details even when the original listing had them. Ask for the original posting link before deciding.',
  'vague-role': 'Short announcements sometimes summarize duties broadly and share full tasks in an attached job description. Ask for written responsibilities, hours, and supervision details before committing.',
  'unrealistic-compensation': 'Allowances vary by location, industry, and program. This signal focuses on guaranteed payouts or high pay paired with vague duties, not every paid internship.',
  'urgency-pressure': 'Legitimate programs have real application deadlines. The concern is sudden time pressure paired with skipped interviews, private chat handoffs, or missing verification.',
  'chat-only-hiring': 'Many recruiters answer quick questions on Messenger or Viber. This signal specifically looks for hiring flows that refuse official portals, school channels, or company email.',
  'sensitive-information': 'Employers may legitimately collect IDs or payroll details after formal acceptance and school endorsement. The concern is asking for sensitive documents during initial screening.',
}

export const guideEntries = RULE_CATALOG.map((rule) => {
  const calibration = calibrationByCategory[rule.category]
  return {
    id: rule.category,
    title: rule.title,
    severity: rule.severity,
    scoreImpact: rule.scoreImpact,
    icon: guideIcons[rule.category],
    description: rule.explanation,
    rationale: rule.rationale,
    safetyTip: rule.nextAction,
    positiveExample: calibration?.positive ?? '',
    nonTriggeringExample: calibration?.nonTriggering ?? '',
    falsePositiveRisk: guideContextNotes[rule.category],
    fixtureId: guideFixtures[rule.category] ?? 'suspicious-01',
  }
})

export const sourceLabels: Record<SourceType, string> = {
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  email: 'Email',
  messenger: 'Messenger',
  'school-group': 'School group',
  'school-referral': 'School referral',
  'student-group-chat': 'Student group chat',
  'messenger-forward': 'Forwarded message',
  other: 'Other',
  'public-link': 'Public link',
}

export const reusableChecklist = [
  'Verify the company website and official pages.',
  'Check that the recruiter email matches the company domain.',
  'Request a clear role description and supervisor details.',
  'Do not pay before independent verification.',
  'Do not send IDs or bank details too early.',
]

export const generalChecklistStorageKey = 'hunch.general-checklist'

export function formatDate(date: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(date))
}

export function riskLabel(report: AnalysisReport) {
  return report.riskLevel === 'low-risk' ? 'Low risk' : report.riskLevel === 'high-risk' ? 'High risk' : 'Caution'
}

export function reportTitle(report: AnalysisReport) {
  return report.listingTitle ?? getFixtureTitle(report.fixtureId)
}

export function sourceLabel(report: AnalysisReport) {
  return sourceLabels[report.sourceType]
}

export function completedChecklistCount(report: AnalysisReport) {
  return report.checklist.filter((item) => item.completed).length
}

export function safeHttpUrl(url?: string): string | undefined {
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined
  } catch {
    return undefined
  }
}
