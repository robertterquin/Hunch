import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { Link } from 'react-router-dom'
import { AnnotatedListing } from './AnnotatedListing'
import { safeHttpUrl } from '../data/supportContent'
import { buildCoordinatorSummary, buildVerificationMessage, synthesizeTopGuidance, type VerificationAudience } from '../services/evidenceHighlights'
import type { AnalysisReport } from '../types/analysis'

const riskLabels = {
  'low-risk': 'Low risk',
  caution: 'Caution',
  'high-risk': 'High risk',
} as const

const verdictHeadings = {
  'low-risk': 'Few warning signals found',
  caution: 'Verify missing details before applying',
  'high-risk': 'Pause and verify before proceeding',
} as const

const confidenceLabels = {
  low: 'Low confidence',
  medium: 'Medium confidence',
  high: 'High confidence',
} as const

interface AnalysisReportViewProps {
  report: AnalysisReport
  id?: string
  onToggleChecklist?: (checklistId: string) => void
  onEditAndRecheck?: () => void
  onSave?: () => void
  isSaved?: boolean
  isSaving?: boolean
}

function fallbackCopyText(text: string): boolean {
  if (typeof document === 'undefined') return false
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(textarea)
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
    return fallbackCopyText(text)
  } catch {
    return fallbackCopyText(text)
  }
}

export function AnalysisReportView({ report, id, onToggleChecklist, onEditAndRecheck, onSave, isSaved = false, isSaving = false }: AnalysisReportViewProps) {
  const [expandedFlagId, setExpandedFlagId] = useState<string | null>(null)
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const [messageAudience, setMessageAudience] = useState<VerificationAudience>(() => (report.riskLevel === 'high-risk' ? 'coordinator' : 'recruiter'))
  const [messageCopyStatus, setMessageCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const copyTimerRef = useRef<number | null>(null)
  const messageCopyTimerRef = useRef<number | null>(null)
  const completedCount = report.checklist.filter((item) => item.completed).length
  const sourceHref = safeHttpUrl(report.sourceUrl)
  const topGuidance = useMemo(() => synthesizeTopGuidance(report), [report])
  const verificationMessage = useMemo(() => buildVerificationMessage(report, messageAudience), [messageAudience, report])

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    if (messageCopyTimerRef.current !== null) window.clearTimeout(messageCopyTimerRef.current)
  }, [])

  const sortedFlags = useMemo(
    () => [...report.flags].sort((left, right) => {
      if (left.severity !== right.severity) return left.severity === 'high' ? -1 : 1
      return right.scoreImpact - left.scoreImpact
    }),
    [report.flags],
  )

  const handleSelectHighlight = (flagId: string) => {
    setExpandedFlagId((current) => (current === flagId ? null : flagId))
    window.requestAnimationFrame(() => {
      document.getElementById(`flag-card-${flagId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    })
  }

  const handleCopySummary = async () => {
    const ok = await copyTextToClipboard(buildCoordinatorSummary(report))
    setCopyStatus(ok ? 'copied' : 'error')
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => setCopyStatus('idle'), 2400)
  }

  const handleCopyMessage = async () => {
    const ok = await copyTextToClipboard(verificationMessage)
    setMessageCopyStatus(ok ? 'copied' : 'error')
    if (messageCopyTimerRef.current !== null) window.clearTimeout(messageCopyTimerRef.current)
    messageCopyTimerRef.current = window.setTimeout(() => setMessageCopyStatus('idle'), 2400)
  }

  const guidanceIcon = report.riskLevel === 'low-risk' ? 'ph:shield-check' : 'ph:warning-circle'

  return (
    <section id={id} className={`panel report-panel risk-${report.riskLevel}`} aria-labelledby={`report-${report.id}`}>
      <div className="report-header">
        <div className="report-header-main">
          <div className="result-title-row">
            <span className={`risk-pill risk-pill-${report.riskLevel}`}>{riskLabels[report.riskLevel]}</span>
            <span className="confidence-tag">{confidenceLabels[report.confidence]}</span>
          </div>
          <h2 id={`report-${report.id}`} tabIndex={-1} className="report-verdict-heading">
            {verdictHeadings[report.riskLevel]}
          </h2>
          <p className="report-summary">{report.summary}</p>
          {report.uncertainty && <p className="report-uncertainty">{report.uncertainty}</p>}
          {sourceHref && (
            <div className="report-source">
              <p className="section-label">Source URL</p>
              <a className="report-source-link" href={sourceHref} target="_blank" rel="noreferrer" title="Open the original public listing">
                <Icon icon="ph:arrow-square-out" width={14} height={14} aria-hidden="true" />
                <span>{sourceHref}</span>
              </a>
            </div>
          )}
        </div>

        <div className="report-header-aside">
          <div className={`score-readout score-readout-${report.riskLevel}`}>
            <strong className="tabular-nums">{report.riskScore}</strong>
            <span className="tabular-nums">/ 100</span>
            <small>risk estimate</small>
          </div>
          <div className="report-header-actions">
            {onEditAndRecheck && (
              <button className="button button-secondary button-compact" type="button" onClick={onEditAndRecheck}>
                <Icon icon="ph:arrow-counter-clockwise" width={15} height={15} aria-hidden="true" />
                Edit &amp; re-check
              </button>
            )}
            <button className="button button-secondary button-compact" type="button" onClick={() => void handleCopySummary()} aria-live="polite">
              <Icon icon={copyStatus === 'copied' ? 'ph:check-bold' : copyStatus === 'error' ? 'ph:warning-circle' : 'ph:file-text'} width={15} height={15} aria-hidden="true" />
              {copyStatus === 'copied' ? 'Copied brief' : copyStatus === 'error' ? 'Copy unavailable' : 'Copy brief'}
            </button>
            {onSave && (
              <button className="button button-primary button-compact" type="button" onClick={onSave} disabled={isSaved || isSaving}>
                {isSaved ? 'Report saved' : isSaving ? 'Saving...' : 'Save report'}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className={`report-guidance report-guidance-${report.riskLevel}`} role="note">
        <div className={`guidance-icon guidance-icon-${report.riskLevel}`} aria-hidden="true">
          <Icon icon={guidanceIcon} width={16} height={16} />
        </div>
        <div className="report-guidance-body">
          <p className="section-label">Recommended next step</p>
          <p className="uncertainty-copy">{topGuidance}</p>
        </div>
      </div>

      {report.originalText && (
        <AnnotatedListing
          originalText={report.originalText}
          flags={sortedFlags}
          activeFlagId={expandedFlagId}
          onSelectFlag={handleSelectHighlight}
        />
      )}

      <div className="report-grid">
        <div>
          <div className="section-heading-row">
            <p className="section-label">Detected warning signals</p>
            <span className="count-label tabular-nums">{sortedFlags.length} found</span>
          </div>
          {sortedFlags.length > 0 ? (
            <div className="flag-list">
              {sortedFlags.map((flag) => {
                const isExpanded = expandedFlagId === flag.id
                const detailId = `flag-detail-${flag.id}`
                return (
                  <article id={`flag-card-${flag.id}`} className={`flag-card flag-card-${flag.severity}${isExpanded ? ' is-expanded' : ''}`} key={flag.id}>
                    <button
                      className="flag-toggle"
                      type="button"
                      onClick={() => setExpandedFlagId(isExpanded ? null : flag.id)}
                      aria-expanded={isExpanded}
                      aria-controls={detailId}
                    >
                      <span className={`flag-marker flag-marker-${flag.severity}`} aria-hidden="true">
                        <Icon icon="ph:warning-circle" width={14} height={14} />
                      </span>
                      <span className="flag-title">
                        <strong>{flag.title}</strong>
                        <span className="flag-meta">
                          <span className={`severity-tag severity-tag-${flag.severity}`}>{flag.severity === 'high' ? 'High' : 'Medium'}</span>
                          <small className="tabular-nums">+{flag.scoreImpact} pts</small>
                        </span>
                      </span>
                      {isExpanded ? <Icon icon="ph:caret-up" width={17} height={17} aria-hidden="true" /> : <Icon icon="ph:caret-down" width={17} height={17} aria-hidden="true" />}
                    </button>
                    {isExpanded && (
                      <div id={detailId} className="flag-detail">
                        <p>{flag.explanation}</p>
                        <blockquote>{flag.evidence}</blockquote>
                        <p className="next-action"><strong>Next step:</strong> {flag.nextAction}</p>
                        <Link className="text-link flag-guide-link" to={`/guide/${flag.category}`}>
                          Learn why this signal matters <Icon icon="ph:arrow-right" width={14} height={14} aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          ) : (
            <p className="muted-copy">No confirmed warning signals were found by built-in rules. Always verify the company and role through your school or an official channel.</p>
          )}

          <details className="score-details">
            <summary className="score-details-summary">
              <span>How this score adds up</span>
              <span className="count-label tabular-nums">{report.riskScore}/100 (capped at 100)</span>
            </summary>
            <p className="score-details-note">Every check starts with a small baseline (+8) because any unverified listing carries baseline uncertainty.</p>
            <div className="breakdown-list">
              {report.scoreBreakdown.map((item) => (
                <div className="breakdown-row" key={item.ruleId}>
                  <span>{item.label}</span>
                  <strong className="tabular-nums">+{item.scoreImpact}</strong>
                </div>
              ))}
            </div>
          </details>
        </div>

        <div className="report-side-column">
          <div>
            <div className="section-heading-row">
              <p className="section-label">Before applying checklist</p>
              <span className="count-label tabular-nums">{completedCount}/{report.checklist.length} done</span>
            </div>
            <ul className="checklist-list report-checklist">
              {report.checklist.map((item) => (
                <li key={item.id}>
                  <button
                    className={`checklist-row-btn${item.completed ? ' is-complete' : ''}`}
                    type="button"
                    aria-pressed={item.completed}
                    onClick={() => onToggleChecklist?.(item.id)}
                  >
                    <span className={`check-box${item.completed ? ' is-complete' : ''}`} aria-hidden="true">
                      <Icon icon="ph:check-bold" width={13} height={13} />
                    </span>
                    <span className="checklist-row-label">{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="section-label">Missing details to ask about</p>
            {report.missingInformation.length > 0 ? (
              <ul className="missing-list">
                {report.missingInformation.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ) : (
              <p className="muted-copy">The post includes the main details Hunch can verify from text.</p>
            )}
          </div>
        </div>
      </div>

      <details className="verify-message-details">
        <summary className="score-details-summary">
          <span>Draft a verification message</span>
          <span className="count-label">Tailored questions for recruiter or coordinator</span>
        </summary>
        <div className="verify-message-body">
          <div className="verify-message-toolbar">
            <div className="audience-tabs" role="group" aria-label="Choose message recipient">
              <button
                type="button"
                className={`audience-tab${messageAudience === 'recruiter' ? ' is-active' : ''}`}
                aria-pressed={messageAudience === 'recruiter'}
                onClick={() => { setMessageAudience('recruiter'); setMessageCopyStatus('idle') }}
              >
                To recruiter
              </button>
              <button
                type="button"
                className={`audience-tab${messageAudience === 'coordinator' ? ' is-active' : ''}`}
                aria-pressed={messageAudience === 'coordinator'}
                onClick={() => { setMessageAudience('coordinator'); setMessageCopyStatus('idle') }}
              >
                To OJT coordinator
              </button>
            </div>
            <button className="button button-secondary button-compact" type="button" onClick={() => void handleCopyMessage()} aria-live="polite">
              <Icon icon={messageCopyStatus === 'copied' ? 'ph:check-bold' : messageCopyStatus === 'error' ? 'ph:warning-circle' : 'ph:file-text'} width={15} height={15} aria-hidden="true" />
              {messageCopyStatus === 'copied' ? 'Copied message' : messageCopyStatus === 'error' ? 'Copy unavailable' : 'Copy message'}
            </button>
          </div>
          <pre className="verify-message-preview">{verificationMessage}</pre>
        </div>
      </details>

      <div className="report-footer">
        <span className="safety-note">
          <Icon icon="ph:lock-simple" width={14} height={14} aria-hidden="true" />
          A lower score is not a guarantee of safety.
        </span>
        <span className="provenance-note" role="status" title={report.explanationNote}>
          {report.explanationSource === 'openai' ? 'Checked with rules + AI wording support' : 'Checked with Hunch’s built-in rules'}
        </span>
      </div>
    </section>
  )
}
