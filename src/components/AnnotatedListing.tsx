import { useMemo } from 'react'
import { Icon } from '@iconify/react'
import { buildAnnotatedListingSegments, extractPositiveSignals } from '../services/evidenceHighlights'
import type { RedFlag } from '../types/analysis'

interface AnnotatedListingProps {
  originalText: string
  flags: RedFlag[]
  activeFlagId: string | null
  onSelectFlag: (flagId: string) => void
}

export function AnnotatedListing({ originalText, flags, activeFlagId, onSelectFlag }: AnnotatedListingProps) {
  const segments = useMemo(() => buildAnnotatedListingSegments(originalText, flags), [flags, originalText])
  const positiveSignals = useMemo(() => extractPositiveSignals(originalText, flags), [flags, originalText])
  const highlightCount = segments.filter((segment) => Boolean(segment.flagId)).length

  return (
    <div className="annotated-listing">
      <div className="section-heading-row">
        <p className="section-label">{highlightCount > 0 ? 'Annotated listing' : 'Submitted listing'}</p>
        <span className="count-label">
          {highlightCount > 0 ? `${highlightCount} highlighted phrase${highlightCount === 1 ? '' : 's'} — click to inspect` : 'No phrases flagged'}
        </span>
      </div>
      <div className="annotated-listing-body">
        {segments.map((segment, index) => {
          if (!segment.flagId) return <span key={index}>{segment.text}</span>
          const isActive = activeFlagId === segment.flagId
          return (
            <button
              key={`${segment.flagId}-${index}`}
              type="button"
              className={`evidence-mark evidence-mark-${segment.severity ?? 'medium'}${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              title={`${segment.flagTitle ?? 'Flagged phrase'}${segment.scoreImpact ? ` (+${segment.scoreImpact} pts)` : ''}`}
              onClick={() => onSelectFlag(segment.flagId!)}
            >
              {segment.text}
            </button>
          )
        })}
      </div>
      {flags.length === 0 && positiveSignals.length > 0 && (
        <div className="positive-signals">
          <p className="section-label">Helpful details present</p>
          <ul className="positive-signal-list">
            {positiveSignals.map((signal) => (
              <li key={signal}>
                <Icon icon="ph:check-bold" width={14} height={14} aria-hidden="true" />
                <span>{signal}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
