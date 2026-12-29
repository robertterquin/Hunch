import { RULE_CATALOG, RULE_CATALOG_BY_ID, RULE_ENGINE_VERSION, type RuleDefinition } from '../data/ruleCatalog.js'
import type { Confidence, RiskCategory, RiskLevel, ScoreBreakdownItem } from '../types/analysis.js'

export interface NormalizedListing {
  originalText: string
  text: string
  lowerText: string
}

export interface RuleFinding {
  ruleId: string
  category: RiskCategory
  title: string
  severity: RuleDefinition['severity']
  scoreImpact: number
  evidence: string
  start: number
  end: number
  confidence: Confidence
  explanation: string
  nextAction: string
}

export interface RuleEngineResult {
  version: string
  normalized: NormalizedListing
  findings: RuleFinding[]
  score: number
  riskLevel: RiskLevel
  confidence: Confidence
  missingInformation: string[]
  scoreBreakdown: ScoreBreakdownItem[]
}

const personalEmailPattern = /\b[A-Z0-9._%+-]+@(gmail|yahoo|ymail|hotmail|outlook|live|icloud|protonmail|proton|gmx|mail|aol)\.[A-Z]{2,}(?:\.[A-Z]{2,})?\b/gi
const anyEmailPattern = /\b[A-Z0-9._%+-]+@([A-Z0-9-]+(?:\.[A-Z0-9-]+)+)\b/gi
const httpUrlPattern = /https?:\/\/[^\s<>"')]+/gi
const neutralThirdPartyDomains = new Set([
  'forms.gle',
  'google.com',
  'notion.site',
  'notion.so',
  'lever.co',
  'greenhouse.io',
  'workday.com',
  'myworkdayjobs.com',
  'ashbyhq.com',
  'jobstreet.com',
  'jobstreet.com.ph',
  'kalibrr.com',
  'indeed.com',
  'canva.site',
  'github.io',
  'typeform.com',
  'jotform.com',
  'airtable.com',
])
const multiPartPublicSuffixes = new Set(['com.ph', 'edu.ph', 'gov.ph', 'org.ph', 'net.ph', 'co.uk', 'org.uk', 'com.au', 'co.jp', 'com.sg'])
const nonOfficialUrlHosts = [
  't.me',
  'telegram.me',
  'wa.me',
  'whatsapp.com',
  'm.me',
  'messenger.com',
  'viber.com',
  'bit.ly',
  'tinyurl.com',
  't.co',
  'rb.gy',
  'cutt.ly',
  'shorturl.at',
  'rebrand.ly',
  'is.gd',
  'ow.ly',
  'goo.gl',
  'linktr.ee',
  'facebook.com',
  'fb.com',
  'fb.me',
  'fb.watch',
  'instagram.com',
  'tiktok.com',
  'twitter.com',
  'x.com',
]

function registrableDomain(hostname: string) {
  const host = hostname.toLowerCase().replace(/^www\./, '').replace(/\.+$/, '')
  const parts = host.split('.').filter(Boolean)
  if (parts.length <= 2) return host
  const lastTwo = parts.slice(-2).join('.')
  if (multiPartPublicSuffixes.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.')
  }
  return lastTwo
}

function isNonOfficialHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/\.+$/, '')
  return nonOfficialUrlHosts.some((domain) => host === domain || host.endsWith(`.${domain}`))
}

function extractOfficialUrls(text: string): URL[] {
  const urls: URL[] = []
  for (const match of text.matchAll(httpUrlPattern)) {
    const cleaned = match[0].replace(/[.,!?;:]+$/, '')
    try {
      const parsed = new URL(cleaned)
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname && !isNonOfficialHost(parsed.hostname)) {
        urls.push(parsed)
      }
    } catch {
      // Ignore malformed URLs in free-form listing text.
    }
  }
  return urls
}

export function normalizeListingText(input: string): NormalizedListing {
  const text = input.normalize('NFKC').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  return { originalText: input, text, lowerText: text.toLowerCase() }
}

function firstMatch(text: string, pattern: RegExp, valid: (match: RegExpMatchArray, start: number) => boolean = () => true) {
  const globalPattern = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  for (const match of text.matchAll(globalPattern)) {
    const start = match.index ?? 0
    if (valid(match, start)) {
      const trailingPunctuation = text.slice(start + match[0].length).match(/^[.!?]/)?.[0] ?? ''
      return { evidence: match[0] + trailingPunctuation, start, end: start + match[0].length + trailingPunctuation.length }
    }
  }
  return null
}

function isNegated(text: string, start: number) {
  const preceding = text.slice(Math.max(0, start - 80), start).toLowerCase()
  const clause = preceding.split(/[.!?;\n]/).pop() ?? ''
  const activeClause = clause.replace(/^.*,\s*(?=(?:please\s+)?(?:pay|send|submit|provide|upload|deposit|transfer|just|simply|kindly|bayad|magbayad|mag-?send|ipasa)\b)/, '')
  const cleaned = activeClause.replace(/\b(?:no|without|walang)\s+(?:experience|interview|resume|cv|qualifications?|degree|age\s+limit|skills?|prior\s+experience)(?:\s+(?:needed|required|necessary))?\b/g, '')
  return /\b(?:no|without|never|won't|will not|do not|does not|don't|walang|hindi\s+(?:kailangan|required|maniningil)|free\s+of\s+charge)\b.{0,60}$/.test(cleaned)
}

function hasOfficialPath(text: string) {
  return extractOfficialUrls(text).length > 0
    || /\b(?:school placement|placement form|placement office|careers?\s+(?:page|portal|site|form)|application\s+(?:portal|form)|official\s+(?:website|site|portal|page|channel|email))\b/i.test(text)
}

function hasNamedOrganization(text: string) {
  return /\b(?:inc\.?|llc|ltd\.?|corp\.?|corporation|services|lab|studio|agency|university|college|solutions|technologies|systems|enterprises|hospital|clinic|foundation|institute)\b/i.test(text)
    || extractOfficialUrls(text).length > 0
}

function hasStructuredRoleContext(text: string) {
  return /\b(?:supervisor|mentor|responsibilit|hours?\b|team|department|under\s+the)\b/i.test(text)
    && /\b(?:develop|design|test|documentation|support|assist|engineer|analyst|interns?\s+will|students?\s+will|trainees?\s+will|prepare|reconcile|audit|ledger|bookkeep|coordinate|research|draft|campaign|recruit|patient|clinical|inventory|operations?|customer|hospitality|curriculum|teach)\b/i.test(text)
}

function detectPersonalOrMismatchedEmail(text: string) {
  const personalEmails = [...text.matchAll(personalEmailPattern)]
  if (personalEmails.length > 0 && !(hasOfficialPath(text) && hasNamedOrganization(text))) {
    const match = personalEmails[0]
    const start = match.index ?? 0
    return { evidence: match[0], start, end: start + match[0].length }
  }

  // Flag corporate/custom recruiter emails whose domain does not match any listed company website.
  const officialSiteDomains = new Set(
    extractOfficialUrls(text)
      .map((url) => registrableDomain(url.hostname))
      .filter((domain) => !neutralThirdPartyDomains.has(domain) && !domain.endsWith('.edu') && !domain.endsWith('.edu.ph')),
  )
  if (officialSiteDomains.size === 0) return null

  for (const match of text.matchAll(anyEmailPattern)) {
    const fullEmail = match[0]
    if (personalEmailPattern.test(fullEmail)) {
      personalEmailPattern.lastIndex = 0
      continue
    }
    personalEmailPattern.lastIndex = 0
    const emailDomain = registrableDomain(match[1])
    if (neutralThirdPartyDomains.has(emailDomain) || emailDomain.endsWith('.edu') || emailDomain.endsWith('.edu.ph')) continue
    if (!officialSiteDomains.has(emailDomain)) {
      const start = match.index ?? 0
      return { evidence: fullEmail, start, end: start + fullEmail.length }
    }
  }
  return null
}

function detectFinding(rule: RuleDefinition, normalized: NormalizedListing) {
  const text = normalized.text
  const lowerText = normalized.lowerText
  switch (rule.id) {
    case 'payment-before-start':
      return firstMatch(
        text,
        /\bpay(?:ing)?\s+(?:a|an|the|for\s+a|php|p\.?|₱|\$|usd)?(?:[^.!?,;\n]|,\d){0,60}\b(?:fee|deposit|registration|training|processing|application|bond|gcash|maya|upfront|before starting|before you start)\b[^.!?\n]{0,45}|\bpay(?:ing)?\s+(?:php|p\.?|₱)\s?\d[\d,]*(?:[^.!?\n]{0,45})?|\b(?:registration|training|application|processing|onboarding|orientation|reservation|slot|uniform|id|medical)\s+(?:and\s+\w+\s+)?(?:fee|payment|deposit)\b(?:\s+(?:of|is|for)\b[^.!?\n]{0,40})?|\b(?:upfront|advance)\s+(?:payment|fee|deposit)\b|\b(?:down\s*payment|cash\s+bond|security\s+deposit|starter\s+kit|slot\s+reservation|bayad\s+muna|may\s+bayad|babayaran\s+bago)\b(?:[^.!?\n]{0,40})?|\b(?:send|transfer|deposit|magbayad|pa-?gcash)\b(?:[^.!?,;\n]|,\d){0,50}\b(?:gcash|maya|paymaya)\b(?:[^.!?\n]{0,40})?|\b(?:payment|fee)\b(?:[^.!?,;\n]|,\d){0,45}\b(?:before starting|before you start|upfront|deposit|gcash|maya)\b|\bfee\b(?:[^.!?,;\n]|,\d){0,30}\b(?:required|must be paid|to apply|to join|to start|to reserve)\b/i,
        (_match, start) => !isNegated(lowerText, start),
      )
    case 'personal-recruiter-email':
      return detectPersonalOrMismatchedEmail(text)
    case 'vague-company-identity':
      return firstMatch(
        text,
        /\b(?:our\s+)?company\s+(?:name(?: and website)?|details|info(?:rmation)?)\s+(?:will be shared|not provided)[^.!?\n]{0,120}|\b(?:no|without)\s+(?:company|organization)\s+(?:name|details)\b/i,
      ) ?? (
        !hasNamedOrganization(text)
          ? firstMatch(text, /\b(?:our|the)\s+(?:growing|leading|new|local)?\s*company\b(?!\s+name)/i)
          : null
      )
    case 'vague-role-details':
      return firstMatch(
        text,
        /\boffice work and online tasks,\s*flexible schedule\b|\boffice work and online tasks\b|\beasy\s+online\s+office\s+work\b|\bsimple\s+online\s+office\s+work\b|\b(?:copy\s*-?\s*paste|typing\s+jobs?|encoding\s+(?:tasks?|jobs?)|click\s+tasks?|like\s+and\s+subscribe|product\s+reviewing|just\s+using\s+your\s+phone|gamit\s+lang\s+(?:ang\s+)?cellphone)\b|\bflexible schedule\b/i,
        (match) => !/^flexible schedule$/i.test(match[0]) || !hasStructuredRoleContext(text),
      )
    case 'unclear-compensation':
      return firstMatch(
        text,
        /\b(?:earn|make|salary|allowance|pay)\b[^.!?\n]{0,80}\bguaranteed\b|\b(?:earn|make|kita(?:\s+ka)?)\b[^.!?\n]{0,80}(?:\b(?:per month|monthly|per week|weekly|per day|daily|a day|every day|araw-?araw|daily payout|instant payout)\b|\/\s*(?:month|mo|week|wk|day)\b)|\b(?:daily\s+payout|guaranteed\s+(?:income|payout|earnings?))\b|\b(?:salary|allowance|pay)\b[^.!?\n]{0,80}(?:\b(?:per month|monthly)\b|\/\s*(?:month|mo)\b)/i,
        (match) => /\b(?:guaranteed|earn|make|kita|daily\s+payout|instant\s+payout)\b/i.test(match[0]) || !hasStructuredRoleContext(text),
      )
    case 'urgency-pressure':
      return firstMatch(text, /\burgent!+|\b(?:instant hiring|limited slots available|limited slot available|limited slots?|no interview|wala\s+nang\s+interview|walang\s+interview|apply today|today before|hiring\s+asap|start\s+immediately|guaranteed\s+hired|first\s+come\s+first\s+served|act\s+fast|slots?\s+filling\s+fast)\b/i)
    case 'chat-only-application':
      return firstMatch(
        text,
        /\bto our recruiter on (?:whatsapp|messenger|telegram|viber)[^.!?\n]{0,45}\b(?:only|know more)\b|\bmessage the recruiter on (?:whatsapp|messenger|telegram|viber)[^.!?\n]{0,45}\b(?:only|know more)\b|\b(?:whatsapp|messenger|telegram|viber)\b[^.!?\n]{0,45}\b(?:only|lang|message|know more)\b|\b(?:message|chat|add|contact)\s+(?:me|us|our\s+recruiter)?\s*(?:on|via|sa)\s+(?:whatsapp|messenger|telegram|viber)\b[^.!?\n]{0,40}|\b(?:pm|dm|inbox)\s+(?:me|us|for\s+details|for\s+info|is\s+the\s+key|lang|na|now)\b|https?:\/\/(?:t\.me|telegram\.me|wa\.me|m\.me|chat\.whatsapp\.com)\/[^\s<>"')]+/i,
        (match) => /\b(?:only|lang)\b/i.test(match[0]) || !hasOfficialPath(text),
      )
    case 'early-sensitive-data':
      return firstMatch(
        text,
        /\b(?:send|submit|provide|upload|mag-?send|ipasa)\s+(?:your\s+|ng\s+)?(?:government ids?|government identification|valid\s+ids?|national\s+id|philsys|umid|passport|driver'?s?\s+license|sss|tin|pag-?ibig|philhealth|bank account details?|bank details?|bank account number|atm\s+card|card\s+number|cvv|otp|mpin|pin\s+code|login\s+credentials?|passwords?|selfies?|full personal documents?)[^.!?\n]{0,80}|\b(?:valid\s+ids?|national\s+id|philsys|passport)\b[^.!?\n]{0,40}\b(?:selfie|holding|front\s+and\s+back|today|now|agad)\b|\b(?:government ids?|government identification|bank account details?|bank details?|bank account number|atm\s+card|cvv|gcash\s+(?:mpin|pin|otp)|one-?time\s+pin|login\s+credentials?|passwords?|selfies?|full personal documents?)\b/i,
        (_match, start) => !isNegated(lowerText, start),
      )
    default:
      return null
  }
}

function confidenceFor(normalized: NormalizedListing, findings: RuleFinding[]): Confidence {
  if (findings.some((finding) => finding.severity === 'high') && findings.length >= 3) return 'high'
  if (/\b(?:supervisor|mentor)\b/i.test(normalized.text) && /https?:\/\//i.test(normalized.text) && /\b(?:role|responsibilit|placement)\b/i.test(normalized.text)) return findings.length > 0 ? 'medium' : 'high'
  if (findings.length > 0) return 'medium'
  return normalized.text.length > 160 ? 'medium' : 'low'
}

function missingInformationFor(findings: RuleFinding[]) {
  const missingByCategory: Partial<Record<RiskCategory, string>> = {
    'suspicious-email': 'an official recruiter email',
    'vague-company': 'company identity or an official website',
    'vague-role': 'specific responsibilities, schedule, or supervisor details',
    'unrealistic-compensation': 'clear compensation conditions',
    'chat-only-hiring': 'an official application channel',
    'payment-request': 'independent confirmation before payment',
    'sensitive-information': 'verification before sharing documents',
  }
  return [...new Set(findings.map((finding) => missingByCategory[finding.category]).filter((item): item is string => Boolean(item)))]
}

function riskLevelFor(score: number): RiskLevel {
  if (score <= 30) return 'low-risk'
  if (score <= 65) return 'caution'
  return 'high-risk'
}

export function runRuleEngine(input: string): RuleEngineResult {
  const normalized = normalizeListingText(input)
  if (!normalized.text) {
    return { version: RULE_ENGINE_VERSION, normalized, findings: [], score: 0, riskLevel: 'low-risk', confidence: 'low', missingInformation: ['listing text'], scoreBreakdown: [] }
  }

  const findings = RULE_CATALOG.flatMap((rule) => {
    const match = detectFinding(rule, normalized)
    if (!match) return []
    return [{
      ruleId: rule.id,
      category: rule.category,
      title: rule.title,
      severity: rule.severity,
      scoreImpact: rule.scoreImpact,
      evidence: match.evidence,
      start: match.start,
      end: match.end,
      confidence: rule.severity === 'high' ? 'high' : 'medium',
      explanation: rule.explanation,
      nextAction: rule.nextAction,
    } satisfies RuleFinding]
  })
  const personalEmailContext = [...normalized.text.matchAll(personalEmailPattern)].length > 0 && hasOfficialPath(normalized.text) && hasNamedOrganization(normalized.text)
  const scoreBreakdown: ScoreBreakdownItem[] = [{ ruleId: 'baseline-context', label: 'Baseline context', scoreImpact: 8 }]
  if (personalEmailContext) scoreBreakdown.push({ ruleId: 'context-personal-email', category: 'suspicious-email', label: 'Personal email balanced by public or school application path', scoreImpact: 10 })
  for (const finding of findings) scoreBreakdown.push({ ruleId: finding.ruleId, category: finding.category, label: finding.title, scoreImpact: finding.scoreImpact, evidence: finding.evidence })
  const score = Math.min(100, scoreBreakdown.reduce((total, item) => total + item.scoreImpact, 0))
  return { version: RULE_ENGINE_VERSION, normalized, findings, score, riskLevel: riskLevelFor(score), confidence: confidenceFor(normalized, findings), missingInformation: missingInformationFor(findings), scoreBreakdown }
}

export function getRuleDefinition(ruleId: string) {
  return RULE_CATALOG_BY_ID[ruleId]
}
