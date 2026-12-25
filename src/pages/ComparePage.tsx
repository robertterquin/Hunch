import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import { Link, useSearchParams } from 'react-router-dom'
import { SupportPage } from '../components/support/SupportPage'
import { completedChecklistCount, reportTitle, riskLabel, safeHttpUrl, sourceLabel } from '../data/supportContent'
import { useAppState } from '../app/stateContext'

export function ComparePage() {
  const { savedReports, user, isSupabaseConfigured, isAuthLoading } = useAppState()
  const [searchParams] = useSearchParams()
  const requestedKey = searchParams.get('ids') ?? ''
  const [customSelection, setCustomSelection] = useState<{ key: string; ids: string[] } | null>(null)

  const defaultSelectedIds = useMemo(() => {
    const validIds = new Set(savedReports.map((report) => report.id))
    const requestedIds = [...new Set(requestedKey.split(',').filter((id) => validIds.has(id)))]
    if (requestedIds.length >= 2) return requestedIds
    if (requestedIds.length === 1) {
      const companion = savedReports.find((report) => report.id !== requestedIds[0])
      return companion ? [requestedIds[0], companion.id] : requestedIds
    }
    return savedReports.slice(0, 2).map((report) => report.id)
  }, [requestedKey, savedReports])

  const activeIds = useMemo(() => {
    const validIds = new Set(savedReports.map((report) => report.id))
    const base = customSelection && customSelection.key === requestedKey ? customSelection.ids : defaultSelectedIds
    return base.filter((id) => validIds.has(id))
  }, [customSelection, defaultSelectedIds, requestedKey, savedReports])

  const selectedReports = savedReports.filter((report) => activeIds.includes(report.id))

  const toggle = (id: string) => {
    setCustomSelection((current) => {
      const validIds = new Set(savedReports.map((report) => report.id))
      const base = (current && current.key === requestedKey ? current.ids : defaultSelectedIds).filter((item) => validIds.has(item))
      const nextIds = base.includes(id) ? base.filter((item) => item !== id) : [...base, id]
      return { key: requestedKey, ids: nextIds }
    })
  }

  if (isSupabaseConfigured && !user && !isAuthLoading) {
    return (
      <SupportPage eyebrow="Saved > Compare" title="Compare saved listings" description="Saved reports are private to your account." actions={<Link className="button button-primary" to="/analyze"><Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" />New analysis</Link>}>
        <section className="panel empty-panel">
          <Icon icon="ph:lock-simple-duotone" width={28} height={28} aria-hidden="true" />
          <h2>Sign in to compare saved reports.</h2>
          <p>Sign in to view and compare the reports saved privately to your account.</p>
          <Link className="button button-primary" to="/auth/sign-in">Sign in to continue <Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" /></Link>
        </section>
      </SupportPage>
    )
  }

  if (isSupabaseConfigured && isAuthLoading) {
    return (
      <SupportPage eyebrow="Saved > Compare" title="Compare saved listings" description="Loading your private reports.">
        <section className="panel empty-panel">
          <Icon icon="ph:magnifying-glass-duotone" width={28} height={28} aria-hidden="true" />
          <h2>Loading saved reports</h2>
          <p>Hunch is checking your account before showing private report data.</p>
        </section>
      </SupportPage>
    )
  }

  return <SupportPage eyebrow="Saved > Compare" title="Compare saved listings" description="Compare visible evidence and missing details without treating a lower score as a guarantee." actions={<Link className="button button-secondary" to="/saved"><Icon icon="ph:arrow-left" width={16} height={16} aria-hidden="true" />Back to Saved</Link>}>
    <section className="panel compare-selector"><div className="panel-heading"><div><p className="eyebrow">Choose reports</p><h2>{selectedReports.length} selected</h2></div><span className="panel-kicker">At least 2 required</span></div>{savedReports.length > 0 ? <div className="compare-options">{savedReports.map((report) => <label className={`compare-option${activeIds.includes(report.id) ? ' is-selected' : ''}`} key={report.id}><input type="checkbox" checked={activeIds.includes(report.id)} onChange={() => toggle(report.id)} /><span><strong>{reportTitle(report)}</strong><small>{sourceLabel(report)} - {riskLabel(report)} - {report.riskScore}/100</small></span></label>)}</div> : <p className="muted-copy">Save at least two reports before comparing.</p>}</section>
    {selectedReports.length >= 2 ? <section className="panel comparison-panel"><div className="comparison-note"><Icon icon="ph:warning-circle" width={17} height={17} aria-hidden="true" /><span>Comparison highlights visible evidence only. A lower score is not proof that a listing is safe.</span></div><div className="comparison-grid" style={{ gridTemplateColumns: `minmax(150px, 0.7fr) repeat(${selectedReports.length}, minmax(190px, 1fr))` }}><div className="comparison-labels"><span>Listing</span><span>Source</span><span>Risk estimate</span><span>Visible signals</span><span>Missing information</span><span>Checklist progress</span></div>{selectedReports.map((report) => {
  const sourceHref = safeHttpUrl(report.sourceUrl)
  return <div className="comparison-column" key={report.id}><strong>{reportTitle(report)}</strong><span>{sourceHref ? <a className="comparison-source-link" href={sourceHref} target="_blank" rel="noreferrer"><Icon icon="ph:arrow-square-out" width={13} height={13} aria-hidden="true" />{sourceLabel(report)}</a> : sourceLabel(report)}</span><span className={`risk-pill risk-pill-${report.riskLevel}`}>{riskLabel(report)} - {report.riskScore}/100</span><div className="comparison-signal-list">{report.flags.length > 0 ? report.flags.map((flag) => <span key={flag.id}>{flag.title}</span>) : <span>No matched warning category</span>}</div><span>{report.missingInformation.length > 0 ? report.missingInformation.join(', ') : 'No major missing detail listed'}</span><span>{completedChecklistCount(report)}/{report.checklist.length} complete</span></div>
})}</div></section> : <section className="panel empty-panel"><Icon icon="ph:warning-circle-duotone" width={28} height={28} aria-hidden="true" /><h2>Select two saved reports.</h2><p>Choose another report above to build the comparison.</p></section>}
  </SupportPage>
}
