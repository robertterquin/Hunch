import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import { Link, useSearchParams } from 'react-router-dom'
import { SupportPage } from '../components/support/SupportPage'
import { completedChecklistCount, reportTitle, riskLabel, safeHttpUrl, sourceLabel } from '../data/supportContent'
import { MAX_COMPARE_REPORTS } from '../hooks/useSavedReportFilters'
import { useAppState } from '../app/stateContext'
import type { AnalysisReport } from '../types/analysis'

function contextNotesFor(report: AnalysisReport) {
  const flagRuleIds = new Set(report.flags.map((flag) => flag.ruleId))
  return report.scoreBreakdown.filter((item) => item.ruleId !== 'baseline-context' && !flagRuleIds.has(item.ruleId))
}

function signalsSummaryItems(report: AnalysisReport): Array<{ key: string; label: string; tone: 'high' | 'medium' | 'context' }> {
  const items: Array<{ key: string; label: string; tone: 'high' | 'medium' | 'context' }> = report.flags.map((flag) => ({
    key: flag.id,
    label: `${flag.title} (+${flag.scoreImpact})`,
    tone: flag.severity,
  }))
  for (const context of contextNotesFor(report)) {
    items.push({
      key: context.ruleId,
      label: `${context.label} (+${context.scoreImpact})`,
      tone: 'context' as const,
    })
  }
  return items
}

export function ComparePage() {
  const { savedReports, user, isSupabaseConfigured, isAuthLoading } = useAppState()
  const [searchParams] = useSearchParams()
  const requestedKey = searchParams.get('ids') ?? ''
  const [customSelection, setCustomSelection] = useState<{ key: string; ids: string[] } | null>(null)
  const [pickerToggled, setPickerToggled] = useState<boolean | null>(null)

  const defaultSelectedIds = useMemo(() => {
    const validIds = new Set(savedReports.map((report) => report.id))
    const requestedIds = [...new Set(requestedKey.split(',').filter((id) => validIds.has(id)))].slice(0, MAX_COMPARE_REPORTS)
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
    return base.filter((id) => validIds.has(id)).slice(0, MAX_COMPARE_REPORTS)
  }, [customSelection, defaultSelectedIds, requestedKey, savedReports])

  const selectedReports = savedReports.filter((report) => activeIds.includes(report.id))
  const isPickerOpen = selectedReports.length < 2 ? true : (pickerToggled ?? false)
  const atLimit = activeIds.length >= MAX_COMPARE_REPORTS

  const toggle = (id: string) => {
    setCustomSelection((current) => {
      const validIds = new Set(savedReports.map((report) => report.id))
      const base = (current && current.key === requestedKey ? current.ids : defaultSelectedIds).filter((item) => validIds.has(item))
      if (base.includes(id)) {
        return { key: requestedKey, ids: base.filter((item) => item !== id) }
      }
      if (base.length >= MAX_COMPARE_REPORTS) return { key: requestedKey, ids: base }
      return { key: requestedKey, ids: [...base, id] }
    })
  }

  if (isSupabaseConfigured && !user && !isAuthLoading) {
    return (
      <SupportPage breadcrumb={{ label: 'Saved', to: '/saved', current: 'Compare' }} title="Compare saved listings" description="Saved reports are private to your account." actions={<Link className="button button-primary" to="/analyze"><Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" />New analysis</Link>}>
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
      <SupportPage breadcrumb={{ label: 'Saved', to: '/saved', current: 'Compare' }} title="Compare saved listings" description="Loading your private reports.">
        <section className="panel empty-panel">
          <Icon icon="ph:magnifying-glass-duotone" width={28} height={28} aria-hidden="true" />
          <h2>Loading saved reports</h2>
          <p>Hunch is checking your account before showing private report data.</p>
        </section>
      </SupportPage>
    )
  }

  return (
    <SupportPage breadcrumb={{ label: 'Saved', to: '/saved', current: 'Compare' }} title="Compare saved listings" description="Compare visible evidence, context notes, and missing details without treating a lower score as guaranteed safe." actions={<Link className="button button-secondary" to="/saved"><Icon icon="ph:arrow-left" width={16} height={16} aria-hidden="true" />Back to Saved</Link>}>
      <section className="panel compare-selector">
        <div className="compare-selector-bar">
          <div>
            <h2>Comparing {selectedReports.length} of {savedReports.length} saved {savedReports.length === 1 ? 'report' : 'reports'}</h2>
            <p className="panel-subcopy">Select between 2 and {MAX_COMPARE_REPORTS} reports to compare side by side.</p>
          </div>
          {savedReports.length > 0 && selectedReports.length >= 2 && (
            <button
              className="button button-secondary button-compact"
              type="button"
              aria-expanded={isPickerOpen}
              aria-controls="compare-picker-list"
              onClick={() => setPickerToggled((open) => !(open ?? false))}
            >
              {isPickerOpen ? 'Hide picker' : 'Change selection'}
              <Icon icon={isPickerOpen ? 'ph:caret-up' : 'ph:caret-down'} width={14} height={14} aria-hidden="true" />
            </button>
          )}
        </div>

        {isPickerOpen && (
          <div id="compare-picker-list" className="compare-picker-body">
            {savedReports.length > 0 ? (
              <div className="compare-options">
                {savedReports.map((report) => {
                  const isSelected = activeIds.includes(report.id)
                  const isDisabled = !isSelected && atLimit
                  return (
                    <label className={`compare-option${isSelected ? ' is-selected' : ''}${isDisabled ? ' is-option-disabled' : ''}`} key={report.id}>
                      <input type="checkbox" checked={isSelected} disabled={isDisabled} onChange={() => toggle(report.id)} />
                      <span>
                        <strong>{reportTitle(report)}</strong>
                        <small className="tabular-nums">{sourceLabel(report)} · {riskLabel(report)} · {report.riskScore}/100</small>
                      </span>
                    </label>
                  )
                })}
              </div>
            ) : (
              <p className="muted-copy">Save at least two reports before comparing.</p>
            )}
          </div>
        )}
      </section>

      {selectedReports.length >= 2 ? (
        <section className="panel comparison-panel">
          <div className="comparison-note">
            <Icon icon="ph:warning-circle" width={17} height={17} aria-hidden="true" />
            <span>Comparison highlights visible evidence only. A lower score is not proof that a listing is safe.</span>
          </div>

          <div className="comparison-desktop-wrap">
            <div className="comparison-grid" style={{ gridTemplateColumns: `minmax(150px, 0.7fr) repeat(${selectedReports.length}, minmax(190px, 1fr))` }}>
              <div className="comparison-labels">
                <span>Listing</span>
                <span>Source</span>
                <span>Risk estimate</span>
                <span>Signals &amp; context</span>
                <span>Missing information</span>
                <span>Checklist progress</span>
              </div>
              {selectedReports.map((report) => {
                const sourceHref = safeHttpUrl(report.sourceUrl)
                const signals = signalsSummaryItems(report)
                return (
                  <div className="comparison-column" key={report.id}>
                    <strong><Link className="comparison-title-link" to={`/saved/${report.id}`}>{reportTitle(report)}</Link></strong>
                    <span>{sourceHref ? <a className="comparison-source-link" href={sourceHref} target="_blank" rel="noreferrer"><Icon icon="ph:arrow-square-out" width={13} height={13} aria-hidden="true" />{sourceLabel(report)}</a> : sourceLabel(report)}</span>
                    <span className={`risk-pill risk-pill-${report.riskLevel} tabular-nums`}>{riskLabel(report)} · {report.riskScore}/100</span>
                    <div className="comparison-signal-list">
                      {signals.length > 0 ? signals.map((item) => (
                        <span key={item.key} className={`comparison-signal-${item.tone}`}>{item.label}</span>
                      )) : (
                        <span className="comparison-signal-clean">No warning signals (baseline +8)</span>
                      )}
                    </div>
                    <span>{report.missingInformation.length > 0 ? report.missingInformation.join(', ') : 'No major missing detail listed'}</span>
                    <span className="tabular-nums">{completedChecklistCount(report)}/{report.checklist.length} complete</span>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="comparison-mobile-stack" aria-label="Side-by-side comparison">
            {[
              {
                label: 'Risk estimate',
                render: (report: AnalysisReport) => (
                  <span className={`risk-pill risk-pill-${report.riskLevel} tabular-nums`}>{riskLabel(report)} · {report.riskScore}/100</span>
                ),
              },
              {
                label: 'Signals & context',
                render: (report: AnalysisReport) => {
                  const signals = signalsSummaryItems(report)
                  return signals.length > 0 ? (
                    <div className="comparison-signal-list">
                      {signals.map((item) => <span key={item.key} className={`comparison-signal-${item.tone}`}>{item.label}</span>)}
                    </div>
                  ) : <span className="muted-copy">No warning signals (baseline +8)</span>
                },
              },
              {
                label: 'Missing information',
                render: (report: AnalysisReport) => (
                  <span>{report.missingInformation.length > 0 ? report.missingInformation.join(', ') : 'No major missing detail listed'}</span>
                ),
              },
              {
                label: 'Source & checklist',
                render: (report: AnalysisReport) => (
                  <span className="tabular-nums">{sourceLabel(report)} · {completedChecklistCount(report)}/{report.checklist.length} checks done</span>
                ),
              },
            ].map((section) => (
              <div className="comparison-mobile-group" key={section.label}>
                <p className="section-label">{section.label}</p>
                <div className="comparison-mobile-items">
                  {selectedReports.map((report) => (
                    <div className="comparison-mobile-row" key={`${section.label}-${report.id}`}>
                      <Link className="comparison-title-link" to={`/saved/${report.id}`}>{reportTitle(report)}</Link>
                      <div>{section.render(report)}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="panel empty-panel">
          <Icon icon="ph:warning-circle-duotone" width={28} height={28} aria-hidden="true" />
          <h2>Select two saved reports.</h2>
          <p>Choose another report above to build the comparison.</p>
        </section>
      )}
    </SupportPage>
  )
}
