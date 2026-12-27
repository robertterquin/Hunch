import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import { Link } from 'react-router-dom'
import { SupportPage } from '../components/support/SupportPage'
import { completedChecklistCount, reportTitle, reusableChecklist, riskLabel } from '../data/supportContent'
import { useGeneralChecklist } from '../hooks/useGeneralChecklist'
import { useAppState } from '../app/stateContext'

export function ChecklistPage() {
  const { activeReport, savedReports, toggleChecklistItem } = useAppState()
  const { completed, toggle, reset } = useGeneralChecklist()
  const [selectedReportId, setSelectedReportId] = useState('')
  const reports = useMemo(() => {
    const allReports = activeReport ? [activeReport, ...savedReports] : savedReports
    return allReports.filter((report, index) => allReports.findIndex((item) => item.id === report.id) === index)
  }, [activeReport, savedReports])
  const selectedReport = reports.find((report) => report.id === selectedReportId) ?? reports.find((report) => report.id === activeReport?.id) ?? reports[0]
  const allGeneralDone = completed.length === reusableChecklist.length

  return (
    <SupportPage
      eyebrow="Checklist"
      title="Before you apply"
      description="Run through the essentials for any OJT listing, then follow the specific actions tied to a checked report."
      actions={
        <button className="button button-secondary" type="button" onClick={reset} disabled={completed.length === 0}>
          <Icon icon="ph:arrow-counter-clockwise" width={16} height={16} aria-hidden="true" />
          Reset checklist
        </button>
      }
    >
      <section className="checklist-depth-grid">
        <section className="panel checklist-panel">
          <div className="checklist-progress">
            <div>
              <h2>Reusable checklist</h2>
              <p className="panel-subcopy">Saved automatically in this browser for every listing you review.</p>
            </div>
            <strong className="tabular-nums">{completed.length}/{reusableChecklist.length}</strong>
          </div>
          <div className="progress-track" role="progressbar" aria-label="Reusable checklist progress" aria-valuemin={0} aria-valuemax={reusableChecklist.length} aria-valuenow={completed.length}>
            <span style={{ width: `${(completed.length / reusableChecklist.length) * 100}%` }} />
          </div>
          {allGeneralDone && (
            <p className="checklist-complete-note" role="status">
              <Icon icon="ph:check-bold" width={14} height={14} aria-hidden="true" />
              All general checks completed.
            </p>
          )}
          <ul className="full-checklist">
            {reusableChecklist.map((item) => {
              const isDone = completed.includes(item)
              return (
                <li key={item}>
                  <button
                    className={`checklist-row-btn${isDone ? ' is-complete' : ''}`}
                    type="button"
                    aria-pressed={isDone}
                    onClick={() => toggle(item)}
                  >
                    <span className={`check-box${isDone ? ' is-complete' : ''}`} aria-hidden="true">
                      <Icon icon="ph:check-bold" width={13} height={13} />
                    </span>
                    <span className="checklist-row-label">{item}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="panel report-checklist-panel">
          <div className="panel-heading">
            <div>
              <h2>Report-specific checklist</h2>
              <p className="panel-subcopy">Actions generated from a report’s flagged signals and missing details.</p>
            </div>
            <Icon icon="ph:list-checks-duotone" width={20} height={20} aria-hidden="true" />
          </div>
          {reports.length > 0 ? (
            <>
              <label className="field-label" htmlFor="checklist-report">Choose a report</label>
              <select id="checklist-report" value={selectedReport?.id ?? ''} onChange={(event) => setSelectedReportId(event.target.value)}>
                {reports.map((report) => (
                  <option key={report.id} value={report.id}>{reportTitle(report)} - {riskLabel(report)}</option>
                ))}
              </select>
              {selectedReport && (
                <>
                  <div className="list-heading">
                    <span className="section-label">Suggested actions</span>
                    <span className="count-label tabular-nums">{completedChecklistCount(selectedReport)}/{selectedReport.checklist.length}</span>
                  </div>
                  <ul className="full-checklist report-specific-checklist">
                    {selectedReport.checklist.map((item) => (
                      <li key={item.id}>
                        <button
                          className={`checklist-row-btn${item.completed ? ' is-complete' : ''}`}
                          type="button"
                          aria-pressed={item.completed}
                          onClick={() => toggleChecklistItem(selectedReport.id, item.id)}
                        >
                          <span className={`check-box${item.completed ? ' is-complete' : ''}`} aria-hidden="true">
                            <Icon icon="ph:check-bold" width={13} height={13} />
                          </span>
                          <span className="checklist-row-label checklist-row-detailed">
                            <strong>{item.label}</strong>
                            <small>{item.reason}</small>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : (
            <div className="empty-inline">
              <Icon icon="ph:list-checks-duotone" width={22} height={22} aria-hidden="true" />
              <strong>No report-specific actions yet.</strong>
              <span>Analyze a listing to receive practical next steps tied to its visible signals.</span>
              <Link className="button button-secondary" to="/analyze">Analyze a listing</Link>
            </div>
          )}
        </section>
      </section>
    </SupportPage>
  )
}
