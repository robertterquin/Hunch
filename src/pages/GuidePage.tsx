import { Icon } from '@iconify/react'
import { Link, useParams } from 'react-router-dom'
import { SupportPage } from '../components/support/SupportPage'
import { guideEntries } from '../data/supportContent'

export function GuidePage() {
  const { patternId } = useParams()
  const pattern = guideEntries.find((item) => item.id === patternId)
  if (patternId && !pattern) {
    return (
      <SupportPage eyebrow="Scam Guide > Pattern" title="Pattern not found" description="That guide pattern is not in Hunch's rule catalog." actions={<Link className="button button-secondary" to="/guide"><Icon icon="ph:arrow-left" width={16} height={16} aria-hidden="true" />All patterns</Link>}>
        <section className="panel empty-panel">
          <Icon icon="ph:warning-circle-duotone" width={28} height={28} aria-hidden="true" />
          <h2>That pattern is unavailable.</h2>
          <p>Browse all documented warning patterns in the Scam Guide.</p>
          <Link className="button button-primary" to="/guide">Back to Scam Guide</Link>
        </section>
      </SupportPage>
    )
  }
  if (pattern) return <SupportPage eyebrow="Scam Guide > Pattern" title={pattern.title} description={pattern.description} actions={<Link className="button button-secondary" to="/guide"><Icon icon="ph:arrow-left" width={16} height={16} aria-hidden="true" />All patterns</Link>}><section className="guide-detail-grid"><article className="panel guide-detail"><div className="guide-icon"><Icon icon="ph:book-open-text-duotone" width={22} height={22} aria-hidden="true" /></div><p className="section-label">Why it matters</p><p>{pattern.rationale}</p><p className="section-label">What to do</p><p>{pattern.safetyTip}</p><p className="section-label">Related checklist actions</p><ul className="guide-action-list"><li><Icon icon="ph:check-bold" width={15} height={15} aria-hidden="true" />Keep a copy of the original listing and recruiter contact details before replying.</li><li><Icon icon="ph:check-bold" width={15} height={15} aria-hidden="true" />Verify the organization through your school OJT coordinator or an independent official website.</li></ul><div className="guide-callout"><Icon icon="ph:shield-check" width={17} height={17} aria-hidden="true" /><span>Hunch describes signals in a post. It does not accuse a company or prove fraud.</span></div><Link className="button button-primary" to={`/analyze?fixture=${pattern.fixtureId}`}><Icon icon="ph:file-magnifying-glass" width={16} height={16} aria-hidden="true" />Try a sample post</Link></article><aside className="panel guide-next"><p className="eyebrow">Keep checking</p><h2>One signal is a reason to verify, not a verdict.</h2><ul className="signal-list"><li><Icon icon="ph:check-bold" width={16} height={16} aria-hidden="true" />Confirm the company through an independent channel.</li><li><Icon icon="ph:check-bold" width={16} height={16} aria-hidden="true" />Ask for clear role and supervisor details.</li><li><Icon icon="ph:check-bold" width={16} height={16} aria-hidden="true" />Do not send money or sensitive documents early.</li></ul></aside></section></SupportPage>
  return <SupportPage eyebrow="Scam Guide" title="Learn the common signals" description="Plain-language patterns from Hunch's rule catalog to help students pause, verify, and decide what to do next."><section className="support-grid guide-grid">{guideEntries.map((item) => <Link className="support-card guide-card" key={item.id} to={`/guide/${item.id}`}><div className="guide-icon"><Icon icon="ph:book-open-text-duotone" width={22} height={22} aria-hidden="true" /></div><strong>{item.title}</strong><span>{item.description}</span><span className="text-link">Read pattern <Icon icon="ph:arrow-right" width={14} height={14} aria-hidden="true" /></span></Link>)}</section></SupportPage>
}
