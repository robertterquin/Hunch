import { Icon } from '@iconify/react'
import { Link, useParams } from 'react-router-dom'
import { SupportPage } from '../components/support/SupportPage'
import { guideEntries } from '../data/supportContent'

export function GuidePage() {
  const { patternId } = useParams()
  const pattern = guideEntries.find((item) => item.id === patternId)

  if (patternId && !pattern) {
    return (
      <SupportPage
        breadcrumb={{ label: 'Scam Guide', to: '/guide', current: 'Not found' }}
        title="Pattern not found"
        description="That guide pattern is not in Hunch's rule catalog."
        actions={<Link className="button button-secondary" to="/guide"><Icon icon="ph:arrow-left" width={16} height={16} aria-hidden="true" />All patterns</Link>}
      >
        <section className="panel empty-panel">
          <Icon icon="ph:warning-circle-duotone" width={28} height={28} aria-hidden="true" />
          <h2>That pattern is unavailable.</h2>
          <p>Browse all documented warning patterns in the Scam Guide.</p>
          <Link className="button button-primary" to="/guide">Back to Scam Guide</Link>
        </section>
      </SupportPage>
    )
  }

  if (pattern) {
    return (
      <SupportPage
        breadcrumb={{ label: 'Scam Guide', to: '/guide', current: pattern.title }}
        title={pattern.title}
        description={pattern.description}
        actions={<Link className="button button-secondary" to="/guide"><Icon icon="ph:arrow-left" width={16} height={16} aria-hidden="true" />All patterns</Link>}
      >
        <section className="guide-detail-grid">
          <article className="panel guide-detail">
            <div className="guide-detail-meta">
              <div className={`guide-icon guide-icon-${pattern.severity}`}>
                <Icon icon={pattern.icon} width={20} height={20} aria-hidden="true" />
              </div>
              <span className={`severity-tag severity-tag-${pattern.severity}`}>
                {pattern.severity === 'high' ? 'High-priority signal' : 'Caution signal'}
              </span>
              <span className="count-label tabular-nums">+{pattern.scoreImpact} pts</span>
            </div>

            <p className="section-label">Why it matters</p>
            <p>{pattern.rationale}</p>

            {pattern.positiveExample && (
              <div className="guide-examples">
                <div className={`guide-example guide-example-${pattern.severity}`}>
                  <p className="section-label">Flagged wording example</p>
                  <blockquote>“{pattern.positiveExample}”</blockquote>
                </div>
                {pattern.nonTriggeringExample && (
                  <div className="guide-example guide-example-safe">
                    <p className="section-label">Usually safer phrasing</p>
                    <blockquote>“{pattern.nonTriggeringExample}”</blockquote>
                  </div>
                )}
              </div>
            )}

            <p className="section-label">What to do</p>
            <p>{pattern.safetyTip}</p>

            {pattern.falsePositiveRisk && (
              <>
                <p className="section-label">Context &amp; false positives</p>
                <p>{pattern.falsePositiveRisk}</p>
              </>
            )}

            <div className="guide-callout">
              <Icon icon="ph:shield-check" width={17} height={17} aria-hidden="true" />
              <span>Hunch describes visible signals in a post. It does not accuse a company or prove fraud.</span>
            </div>

            <div className="guide-cta-row">
              <Link className="button button-primary" to={`/analyze?fixture=${pattern.fixtureId}`}>
                <Icon icon="ph:file-magnifying-glass" width={16} height={16} aria-hidden="true" />
                Try a matching sample in Analyze
              </Link>
            </div>
          </article>

          <aside className="panel guide-next">
            <h2>One signal is a reason to verify, not a verdict.</h2>
            <ul className="signal-list">
              <li><Icon icon="ph:check-bold" width={16} height={16} aria-hidden="true" />Keep a copy of the original listing and recruiter contact details before replying.</li>
              <li><Icon icon="ph:check-bold" width={16} height={16} aria-hidden="true" />Confirm the organization through your school OJT coordinator or an official website.</li>
              <li><Icon icon="ph:check-bold" width={16} height={16} aria-hidden="true" />Do not send money, government IDs, or bank details before independent verification.</li>
            </ul>
          </aside>
        </section>
      </SupportPage>
    )
  }

  const highEntries = guideEntries.filter((item) => item.severity === 'high')
  const mediumEntries = guideEntries.filter((item) => item.severity === 'medium')

  return (
    <SupportPage
      title="Learn the common signals"
      description="Plain-language patterns from Hunch's rule catalog, grouped by severity so you know what to verify first."
    >
      <section className="guide-group" aria-labelledby="guide-high-heading">
        <div className="guide-group-heading">
          <h2 id="guide-high-heading">High-priority warning signals</h2>
          <span className="count-label">Pause immediately and verify independently</span>
        </div>
        <div className="support-grid guide-grid-two">
          {highEntries.map((item) => (
            <Link className="support-card guide-card guide-card-high" key={item.id} to={`/guide/${item.id}`}>
              <div className="guide-card-top">
                <div className="guide-icon guide-icon-high"><Icon icon={item.icon} width={20} height={20} aria-hidden="true" /></div>
                <span className="severity-tag severity-tag-high tabular-nums">High · +{item.scoreImpact} pts</span>
              </div>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
              <span className="text-link">See examples <Icon icon="ph:arrow-right" width={14} height={14} aria-hidden="true" /></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="guide-group" aria-labelledby="guide-medium-heading">
        <div className="guide-group-heading">
          <h2 id="guide-medium-heading">Caution &amp; verification signals</h2>
          <span className="count-label">Ask clarifying questions before sharing details</span>
        </div>
        <div className="support-grid guide-grid-two">
          {mediumEntries.map((item) => (
            <Link className="support-card guide-card" key={item.id} to={`/guide/${item.id}`}>
              <div className="guide-card-top">
                <div className="guide-icon guide-icon-medium"><Icon icon={item.icon} width={20} height={20} aria-hidden="true" /></div>
                <span className="severity-tag severity-tag-medium tabular-nums">Medium · +{item.scoreImpact} pts</span>
              </div>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
              <span className="text-link">See examples <Icon icon="ph:arrow-right" width={14} height={14} aria-hidden="true" /></span>
            </Link>
          ))}
        </div>
      </section>
    </SupportPage>
  )
}
