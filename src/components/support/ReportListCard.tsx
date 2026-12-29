import { Icon } from '@iconify/react'
import { Link } from 'react-router-dom'
import { reportTitle, formatDate, riskLabel, sourceLabel } from '../../data/supportContent'
import type { AnalysisReport } from '../../types/analysis'

interface ReportListCardProps {
  report: AnalysisReport
  selected: boolean
  selectionDisabled?: boolean
  onSelect: () => void
}

export function ReportListCard({ report, selected, selectionDisabled = false, onSelect }: ReportListCardProps) {
  const title = reportTitle(report)
  return (
    <article className={`saved-report-row${selected ? ' is-selected' : ''}`}>
      <button
        className={`select-report${selected ? ' is-selected' : ''}`}
        type="button"
        aria-pressed={selected}
        disabled={selectionDisabled}
        onClick={onSelect}
        aria-label={selectionDisabled ? `Compare limit reached; deselect another report before selecting ${title}` : `${selected ? 'Deselect' : 'Select'} ${title} for comparison`}
        title={selectionDisabled ? 'You can compare up to 4 reports at a time' : undefined}
      >
        <span className={`check-box${selected ? ' is-complete' : ''}`} aria-hidden="true">
          <Icon icon="ph:check-bold" width={13} height={13} />
        </span>
      </button>
      <Link to={`/saved/${report.id}`} className="saved-report-main">
        <div className="saved-report-content">
          <div className="saved-report-heading">
            <strong>{title}</strong>
            <span className={`risk-pill risk-pill-${report.riskLevel}`}>{riskLabel(report)}</span>
          </div>
          <p>{report.summary}</p>
          <div className="saved-report-meta tabular-nums">
            <span>{sourceLabel(report)}</span>
            <span className="meta-dot" aria-hidden="true">·</span>
            <span>{report.riskScore}/100</span>
            <span className="meta-dot" aria-hidden="true">·</span>
            <span>{report.flags.length} {report.flags.length === 1 ? 'signal' : 'signals'}</span>
            <span className="meta-dot" aria-hidden="true">·</span>
            <span>{formatDate(report.createdAt)}</span>
          </div>
        </div>
        <span className="saved-report-arrow" aria-hidden="true">
          <Icon icon="ph:arrow-right" width={17} height={17} />
        </span>
      </Link>
    </article>
  )
}
