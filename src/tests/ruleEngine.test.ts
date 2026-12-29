import { describe, expect, it } from 'vitest'
import { analysisFixtures } from '../data/analysisFixtures'
import { buildRuleOnlyReport } from '../services/mockAnalysisService'
import { runRuleEngine } from '../services/ruleEngine'

describe('rule engine fixture calibration', () => {
  for (const fixture of analysisFixtures) {
    it(`${fixture.id} stays inside its calibrated result contract`, () => {
      const result = runRuleEngine(fixture.text)
      const categories = result.findings.map((finding) => finding.category)

      expect(result.score).toBeGreaterThanOrEqual(fixture.expected.scoreRange[0])
      expect(result.score).toBeLessThanOrEqual(fixture.expected.scoreRange[1])
      expect(result.riskLevel).toBe(fixture.expected.riskLevel)
      expect(result.confidence).toBe(fixture.expected.confidence)
      expect([...new Set(categories)].sort()).toEqual([...fixture.expected.findingCategories].sort())

      for (const category of fixture.expected.nonTriggeringCategories ?? []) {
        expect(categories).not.toContain(category)
      }
      for (const evidence of fixture.expected.evidence ?? []) {
        if (!evidence.category) continue
        const finding = result.findings.find((item) => item.category === evidence.category)
        expect(finding?.evidence.toLowerCase()).toContain(evidence.text.toLowerCase())
      }
    })
  }
})

describe('rule engine safety behavior', () => {
  it('does not score explicit no-fee or do-not-send language as warnings', () => {
    const result = runRuleEngine('This placement has no application, training, or registration fee. We will not ask for passwords, bank details, or government IDs during initial screening. Apply through the school placement form for review.')
    expect(result.findings.map((finding) => finding.category)).not.toEqual(expect.arrayContaining(['payment-request', 'sensitive-information']))
  })

  it('keeps an informal personal email contextual when official paths are present', () => {
    const result = runRuleEngine('Northstar Student Tech Lab offers QA support through northstarstudentlab.example. Questions may use northstar.lab@gmail.com, but students apply through the school placement form and follow the school schedule.')
    expect(result.findings.map((finding) => finding.category)).not.toContain('suspicious-email')
    expect(result.score).toBeGreaterThanOrEqual(18)
  })

  it('caps repeated signals at 100 and keeps every finding explainable', () => {
    const result = runRuleEngine('URGENT instant hiring. Our growing company offers easy online office work. Pay a registration fee before starting. Send your government ID and bank account details to WhatsApp only. Earn PHP 35,000 every month, guaranteed. '.repeat(20))
    expect(result.score).toBe(100)
    expect(result.scoreBreakdown.length).toBeGreaterThan(result.findings.length)
    expect(result.findings.every((finding) => result.normalized.text.slice(finding.start, finding.end) === finding.evidence)).toBe(true)
  })

  it('normalizes whitespace and returns a safe empty-input result', () => {
    const normalized = runRuleEngine('  Clear   placement\r\n\r\nwith a supervisor.  ')
    expect(normalized.normalized.text).toBe('Clear placement\n\nwith a supervisor.')

    const empty = runRuleEngine('')
    expect(empty.score).toBe(0)
    expect(empty.confidence).toBe('low')
    expect(empty.missingInformation).toContain('listing text')
  })

  it('avoids false positives for flexible schedule and transparent monthly allowance in structured listings', () => {
    const structured = runRuleEngine('Brightline Digital Services offers a Web Operations OJT under supervisor Ana Reyes. Students will assist with testing and documentation for 400 hours with a flexible schedule. Allowance: PHP 5,000 per month. Apply at https://brightline.example/careers.')
    expect(structured.findings.map((finding) => finding.category)).not.toContain('vague-role')
    expect(structured.findings.map((finding) => finding.category)).not.toContain('unrealistic-compensation')

    const promotional = runRuleEngine('URGENT: OJT students needed for easy online office work. Earn PHP 25,000/month. Pay a PHP 1,000 training fee today.')
    expect(promotional.findings.map((finding) => finding.category)).toContain('unrealistic-compensation')
  })

  it('catches payment and sensitive-data requests even after scam filler negations like no experience needed', () => {
    const commaBypass = runRuleEngine('No experience needed, pay a PHP 1,500 registration fee before starting. No interview required, send your government ID and bank details today.')
    expect(commaBypass.findings.map((finding) => finding.category)).toEqual(expect.arrayContaining(['payment-request', 'sensitive-information']))

    const standaloneFee = runRuleEngine('OJT opening for students. PHP 1,000 registration fee is required for onboarding materials.')
    expect(standaloneFee.findings.map((finding) => finding.category)).toContain('payment-request')
  })

  it('does not treat the bare word apply as an official application path', () => {
    const scamWithApply = runRuleEngine('Apex Agency is hiring OJT students! Apply by emailing fast.hiring@gmail.com or message us on WhatsApp to know more.')
    expect(scamWithApply.findings.map((finding) => finding.category)).toEqual(expect.arrayContaining(['suspicious-email', 'chat-only-hiring']))
  })

  it('does not stamp fake fixture titles onto custom student listings', () => {
    const report = buildRuleOnlyReport({
      text: 'Acme Studio Web Intern\nWork with our supervisor and check our company website for details.',
      sourceType: 'facebook',
    })
    expect(report.fixtureId).toBe('custom-listing')
    expect(report.listingTitle).toBe('Acme Studio Web Intern')
    expect(report.listingTitle).not.toContain('Brightline')
  })

  it('avoids payment, company, and compensation false positives on legitimate non-IT listings', () => {
    const accountingPost = runRuleEngine(
      'Reyes & Santos Accounting Services Inc. (https://reyessantos.example/careers) is accepting Finance OJT interns under the Accounting Department for 400 hours. Join our growing company! Trainees will prepare vouchers and reconcile ledgers. Hourly pay rate and allowance of PHP 5,000 per month will be discussed; laptop required.',
    )
    const categories = accountingPost.findings.map((finding) => finding.category)
    expect(categories).not.toContain('payment-request')
    expect(categories).not.toContain('vague-company')
    expect(categories).not.toContain('unrealistic-compensation')
  })

  it('does not treat chat links or URL shorteners as official application paths and bounds evidence length', () => {
    const chatShortenerScam = runRuleEngine(
      'Apex Services is hiring OJT students! Email fast.hiring@gmail.com or apply via https://t.me/apexofficerecruit and https://bit.ly/apex-ojt, message the recruiter on Telegram to know more.',
    )
    const categories = chatShortenerScam.findings.map((finding) => finding.category)
    expect(categories).toEqual(expect.arrayContaining(['suspicious-email', 'chat-only-hiring']))

    const longRunOn = runRuleEngine(`Our company name will be shared after onboarding ${'details '.repeat(90)}`)
    const companyFinding = longRunOn.findings.find((finding) => finding.category === 'vague-company')
    expect(companyFinding).toBeDefined()
    expect(companyFinding!.evidence.length).toBeLessThanOrEqual(500)
  })

  it('catches PH OJT and Taglish scam signals while respecting Taglish fee negations', () => {
    const taglishScam = runRuleEngine(
      'Hiring ASAP, wala nang interview! Kita ka agad ng PHP 1,500 daily sa typing jobs gamit lang ang cellphone. Bayad muna ng PHP 500 slot reservation via GCash. PM is the key or join https://t.me/ojtquickcash. Send valid ID and selfie with PhilSys today.',
    )
    const categories = taglishScam.findings.map((finding) => finding.category)
    expect(categories).toEqual(expect.arrayContaining([
      'payment-request',
      'vague-role',
      'unrealistic-compensation',
      'urgency-pressure',
      'chat-only-hiring',
      'sensitive-information',
    ]))
    expect(taglishScam.riskLevel).toBe('high-risk')

    const taglishNoFee = runRuleEngine(
      'Walang registration fee o bayad muna para sa OJT na ito. Mag-apply sa school placement form para sa 400-hour IT support internship sa Brightline Digital Services.',
    )
    expect(taglishNoFee.findings.map((finding) => finding.category)).not.toContain('payment-request')
  })

  it('detects recruiter email vs company website domain mismatches and extra free email providers', () => {
    const mismatched = runRuleEngine(
      'Acme Digital Solutions (https://acmedigital.com.ph/careers) is accepting OJT interns. Email hr@acme-fast-onboarding.xyz with your resume.',
    )
    const emailFinding = mismatched.findings.find((finding) => finding.category === 'suspicious-email')
    expect(emailFinding?.evidence).toBe('hr@acme-fast-onboarding.xyz')

    const sameDomain = runRuleEngine(
      'Acme Digital Solutions (https://www.acmedigital.com.ph/careers) is accepting OJT interns. Email careers@acmedigital.com.ph with your resume.',
    )
    expect(sameDomain.findings.map((finding) => finding.category)).not.toContain('suspicious-email')

    const icloudRecruiter = runRuleEngine(
      'OJT opening for college students. Send your resume to hiring.team@icloud.com for screening.',
    )
    expect(icloudRecruiter.findings.map((finding) => finding.category)).toContain('suspicious-email')
  })
})
