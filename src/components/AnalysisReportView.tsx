import { useState } from 'react'
import { Icon } from '@iconify/react'
import { AnnotatedListing } from './AnnotatedListing'
import { safeHttpUrl } from '../data/supportContent'
import type { AnalysisReport } from '../types/analysis'

const riskLabels = {
  'low-risk': 'Low risk',
  caution: 'Caution',
  'high-risk': 'High risk',
} as const

interface AnalysisReportViewProps {
  report: AnalysisReport
  id?: string
  onToggleChecklist?: (checklistId: string) => void
  onSave?: () => void
  isSaved?: boolean
  isSaving?: boolean
}

export function AnalysisReportView({ report, id, onToggleChecklist, onSave, isSaved = false, isSaving = false }: AnalysisReportViewProps) {
  const [expandedFlagId, setExpandedFlagId] = useState<string | null>(null)
  const completedCount = report.checklist.filter((item) => item.completed).length
  const sourceHref = safeHttpUrl(report.sourceUrl)

  const handleSelectHighlight = (flagId: string) => {
    setExpandedFlagId((current) => (current === flagId ? null : flagId))
    window.requestAnimationFrame(() => {
      document.getElementById(`flag-card-${flagId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    })
  }

  return (
    <section id={id} className={`panel report-panel risk-${report.riskLevel}`} aria-labelledby={`report-${report.id}`}>
      <div className="report-header">
        <div>
          <p className="eyebrow eyebrow-with-mark"><Icon icon="ph:sparkle" width={13} height={13} aria-hidden="true" />Check result</p>
          <div className="result-title-row">
            <h2 id={`report-${report.id}`}>{riskLabels[report.riskLevel]}</h2>
            <span className={`risk-pill risk-pill-${report.riskLevel}`}>{report.confidence} confidence</span>
          </div>
          <p className="report-summary">{report.summary}</p>
          {report.uncertainty && <p className="report-uncertainty">{report.uncertainty}</p>}
          {report.explanationSource === 'rule-only-fallback' && report.explanationNote && (
            <p className="report-fallback-note" role="status">
              <Icon icon="ph:warning-circle" width={14} height={14} aria-hidden="true" />
              <span>{report.explanationNote}</span>
            </p>
          )}
          {sourceHref && <div className="report-source">
            <p className="section-label">Source URL</p>
            <a className="report-source-link" href={sourceHref} target="_blank" rel="noreferrer" title="Open the original public listing">
              <Icon icon="ph:arrow-square-out" width={14} height={14} aria-hidden="true" /><span>{sourceHref}</span>
            </a>
          </div>}
        </div>
        <div className="report-header-side">
          <div className="score-block">
            <strong>{report.riskScore}</strong>
            <span>/ 100</span>
            <small>risk estimate</small>
          </div>
          <div className="report-guidance">
            <div className="guidance-icon" aria-hidden="true"><Icon icon="ph:check-bold" width={16} height={16}  /></div>
            <div><p className="section-label">What to do next</p><p className="uncertainty-copy">{report.studentAdvice}</p></div>
          </div>
        </div>
      </div>

      {report.originalText && (
        <AnnotatedListing
          originalText={report.originalText}
          flags={report.flags}
          activeFlagId={expandedFlagId}
          onSelectFlag={handleSelectHighlight}
        />
      )}

      <div className="report-grid">
        <div>
          <div className="section-heading-row">
            <div><p className="section-label">What we noticed</p><p className="report-subheading">Confirmed signals</p></div>
            <span className="count-label">{report.flags.length} found</span>
          </div>
          {report.flags.length > 0 ? (
            <div className="flag-list">
              {report.flags.map((flag) => {
                const isExpanded = expandedFlagId === flag.id
                return (
                  <article id={`flag-card-${flag.id}`} className={`flag-card${isExpanded ? ' is-expanded' : ''}`} key={flag.id}>
                    <button className="flag-toggle" type="button" onClick={() => setExpandedFlagId(isExpanded ? null : flag.id)} aria-expanded={isExpanded}>
                      <span className="flag-marker" aria-hidden="true"><Icon icon="ph:warning-circle" width={14} height={14}  /></span>
                      <span className="flag-title"><strong>{flag.title}</strong><small>{flag.scoreImpact} points</small></span>
                      {isExpanded ? <Icon icon="ph:caret-up" width={17} height={17} aria-hidden="true" /> : <Icon icon="ph:caret-down" width={17} height={17} aria-hidden="true" />}
                    </button>
                    {isExpanded && <div className="flag-detail"><p>{flag.explanation}</p><blockquote>{flag.evidence}</blockquote><p className="next-action"><strong>Next step:</strong> {flag.nextAction}</p></div>}
                  </article>
                )
              })}
            </div>
          ) : <p className="muted-copy">No confirmed warning signals were found in this listing.</p>}
        </div>

        <div className="report-side-column">
          <div>
            <div className="section-heading-row"><p className="section-label">How the score adds up</p><span className="count-label">capped at 100</span></div>
            <div className="breakdown-list">{report.scoreBreakdown.map((item) => <div className="breakdown-row" key={item.ruleId}><span>{item.label}</span><strong>+{item.scoreImpact}</strong></div>)}</div>
          </div>
          <div>
            <p className="section-label">Missing information</p>
            {report.missingInformation.length > 0 ? <ul className="missing-list">{report.missingInformation.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="muted-copy">The post includes the main details Hunch can check.</p>}
          </div>
          <div>
            <div className="section-heading-row"><p className="section-label">Before applying</p><span className="count-label">{completedCount}/{report.checklist.length}</span></div>
            <ul className="checklist-list report-checklist">
              {report.checklist.map((item) => <li key={item.id}><button className={`check-button${item.completed ? ' is-complete' : ''}`} type="button" aria-pressed={item.completed} onClick={() => onToggleChecklist?.(item.id)} aria-label={`${item.completed ? 'Mark incomplete' : 'Complete'}: ${item.label}`}><Icon icon="ph:check-bold" width={14} height={14} aria-hidden="true" /></button><span className={item.completed ? 'is-complete' : ''}>{item.label}</span></li>)}
            </ul>
          </div>
        </div>
      </div>

      <div className="report-footer"><span className="safety-note"><Icon icon="ph:lock-simple" width={14} height={14} aria-hidden="true" /> A lower score is not a guarantee of safety.</span>{onSave && <button className="button button-primary button-compact" type="button" onClick={onSave} disabled={isSaved || isSaving}>{isSaved ? 'Report saved' : isSaving ? 'Saving...' : 'Save report'}</button>}</div>
    </section>
  )
}
