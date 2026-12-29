import { useState } from 'react'
import { Icon } from '@iconify/react'
import { Link } from 'react-router-dom'
import { ReportListCard } from '../components/support/ReportListCard'
import { SupportPage } from '../components/support/SupportPage'
import { sourceLabels } from '../data/supportContent'
import { MAX_COMPARE_REPORTS, useSavedReportFilters } from '../hooks/useSavedReportFilters'
import { useAppState } from '../app/stateContext'
import type { SourceType } from '../types/analysis'

const riskFilterLabels: Record<string, string> = {
  'low-risk': 'Low risk',
  caution: 'Caution',
  'high-risk': 'High risk',
}

const dateFilterLabels: Record<string, string> = {
  '7': 'Last 7 days',
  '30': 'Last 30 days',
  '90': 'Last 90 days',
}

const sortFilterLabels: Record<string, string> = {
  oldest: 'Oldest first',
  'highest-risk': 'Highest risk',
  'lowest-risk': 'Lowest risk',
}

export function SavedPage() {
  const { savedReports, user, isSupabaseConfigured, isAuthLoading } = useAppState()
  const { query, setQuery, risk, setRisk, source, setSource, dateRange, setDateRange, sort, setSort, selectedIds, atCompareLimit, visibleReports, availableSources, toggleSelected, hasFilters, clearFilters } = useSavedReportFilters(savedReports)
  const [showFilters, setShowFilters] = useState(false)

  const activeFilterCount = Number(risk !== 'all') + Number(source !== 'all') + Number(dateRange !== 'all') + Number(sort !== 'newest')

  if (isSupabaseConfigured && !user && !isAuthLoading) {
    return (
      <SupportPage title="Your saved checks" description="Saved reports are private to your account." actions={<Link className="button button-primary" to="/analyze"><Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" />New analysis</Link>}>
        <section className="panel empty-panel">
          <Icon icon="ph:lock-simple-duotone" width={28} height={28} aria-hidden="true" />
          <h2>Sign in to open Saved.</h2>
          <p>Your current analysis can stay anonymous. Sign in only when you want to save or revisit a report.</p>
          <Link className="button button-primary" to="/auth/sign-in">Sign in to continue <Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" /></Link>
        </section>
      </SupportPage>
    )
  }

  if (isSupabaseConfigured && isAuthLoading) {
    return (
      <SupportPage title="Your saved checks" description="Loading your private reports.">
        <section className="panel empty-panel">
          <Icon icon="ph:magnifying-glass-duotone" width={28} height={28} aria-hidden="true" />
          <h2>Loading saved reports</h2>
          <p>Hunch is checking your account before showing private report data.</p>
        </section>
      </SupportPage>
    )
  }

  return (
    <SupportPage title="Your saved checks" description="Keep private report snapshots here so you can review or compare them later." actions={<Link className="button button-primary" to="/analyze"><Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" />New analysis</Link>}>
      <section className="saved-layout">
        <div className="saved-list-panel panel">
          <div className="saved-toolbar">
            <label className="search-field">
              <Icon icon="ph:magnifying-glass" width={16} height={16} aria-hidden="true" />
              <span className="sr-only">Search saved checks</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, summary, source, or link" />
              {query && (
                <button className="search-clear" type="button" onClick={() => setQuery('')} aria-label="Clear search">
                  <Icon icon="ph:x" width={14} height={14} aria-hidden="true" />
                </button>
              )}
            </label>
            <button
              className={`button button-secondary filter-toggle-btn${showFilters || activeFilterCount > 0 ? ' is-active' : ''}`}
              type="button"
              aria-expanded={showFilters}
              aria-controls="saved-filters-drawer"
              onClick={() => setShowFilters((open) => !open)}
            >
              <Icon icon="ph:list-checks-duotone" width={16} height={16} aria-hidden="true" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              <Icon icon={showFilters ? 'ph:caret-up' : 'ph:caret-down'} width={14} height={14} aria-hidden="true" />
            </button>
          </div>

          {showFilters && (
            <div id="saved-filters-drawer" className="saved-filters-drawer">
              <div className="filter-field">
                <label className="filter-field-label" htmlFor="filter-risk">Risk level</label>
                <select id="filter-risk" value={risk} onChange={(event) => setRisk(event.target.value)}>
                  <option value="all">All risk levels</option>
                  <option value="low-risk">Low risk</option>
                  <option value="caution">Caution</option>
                  <option value="high-risk">High risk</option>
                </select>
              </div>
              <div className="filter-field">
                <label className="filter-field-label" htmlFor="filter-source">Source</label>
                <select id="filter-source" value={source} onChange={(event) => setSource(event.target.value)}>
                  <option value="all">All sources</option>
                  {availableSources.map((value) => <option key={value} value={value}>{sourceLabels[value]}</option>)}
                </select>
              </div>
              <div className="filter-field">
                <label className="filter-field-label" htmlFor="filter-date">Date saved</label>
                <select id="filter-date" value={dateRange} onChange={(event) => setDateRange(event.target.value)}>
                  <option value="all">Any date</option>
                  <option value="7">Last 7 days</option>
                  <option value="30">Last 30 days</option>
                  <option value="90">Last 90 days</option>
                </select>
              </div>
              <div className="filter-field">
                <label className="filter-field-label" htmlFor="filter-sort">Sort by</label>
                <select id="filter-sort" value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="highest-risk">Highest risk</option>
                  <option value="lowest-risk">Lowest risk</option>
                </select>
              </div>
            </div>
          )}

          {activeFilterCount > 0 && (
            <div className="active-filter-chips" aria-label="Active filters">
              {risk !== 'all' && (
                <button className="filter-chip" type="button" onClick={() => setRisk('all')}>
                  Risk: {riskFilterLabels[risk] ?? risk} <Icon icon="ph:x" width={12} height={12} aria-hidden="true" />
                </button>
              )}
              {source !== 'all' && (
                <button className="filter-chip" type="button" onClick={() => setSource('all')}>
                  Source: {sourceLabels[source as SourceType] ?? source} <Icon icon="ph:x" width={12} height={12} aria-hidden="true" />
                </button>
              )}
              {dateRange !== 'all' && (
                <button className="filter-chip" type="button" onClick={() => setDateRange('all')}>
                  {dateFilterLabels[dateRange]} <Icon icon="ph:x" width={12} height={12} aria-hidden="true" />
                </button>
              )}
              {sort !== 'newest' && (
                <button className="filter-chip" type="button" onClick={() => setSort('newest')}>
                  Sort: {sortFilterLabels[sort]} <Icon icon="ph:x" width={12} height={12} aria-hidden="true" />
                </button>
              )}
              <button className="filter-chip filter-chip-clear" type="button" onClick={clearFilters}>
                Clear all
              </button>
            </div>
          )}

          <div className="list-heading">
            <div className="list-heading-meta">
              <span className="section-label">Private reports</span>
              <span className="muted-copy tabular-nums">{visibleReports.length} of {savedReports.length}</span>
            </div>
            {hasFilters && activeFilterCount === 0 && (
              <button className="button button-secondary button-compact" type="button" onClick={clearFilters}>
                <Icon icon="ph:x" width={14} height={14} aria-hidden="true" />
                Clear search
              </button>
            )}
          </div>

          {visibleReports.length > 0 ? (
            <div className="saved-report-list">
              {visibleReports.map((report) => {
                const isSelected = selectedIds.includes(report.id)
                return (
                  <ReportListCard
                    key={report.id}
                    report={report}
                    selected={isSelected}
                    selectionDisabled={!isSelected && atCompareLimit}
                    onSelect={() => toggleSelected(report.id)}
                  />
                )
              })}
            </div>
          ) : (
            <div className="empty-inline">
              <Icon icon="ph:magnifying-glass-duotone" width={22} height={22} aria-hidden="true" />
              <strong>{savedReports.length === 0 ? 'No saved checks yet.' : 'No checks match those filters.'}</strong>
              <span>{savedReports.length === 0 ? 'Analyze an OJT post and save the report to compare it later.' : 'Try a different search or clear the filters.'}</span>
            </div>
          )}
        </div>

        <aside className="panel compare-rail">
          <h2>Compare reports</h2>
          <p className="muted-copy">Select 2 to {MAX_COMPARE_REPORTS} saved checks using the left checkboxes to review scores, signals, and missing details side by side.</p>
          <div className="selection-count">
            <span className="tabular-nums">{selectedIds.length}</span>
            <span>{selectedIds.length === 1 ? 'selected — pick 1 more' : atCompareLimit ? `of ${MAX_COMPARE_REPORTS} selected (max)` : `of ${MAX_COMPARE_REPORTS} selected`}</span>
          </div>
          <Link
            className={`button button-primary${selectedIds.length < 2 ? ' is-disabled' : ''}`}
            to={selectedIds.length >= 2 ? `/compare?ids=${selectedIds.join(',')}` : '/saved'}
            aria-disabled={selectedIds.length < 2}
            tabIndex={selectedIds.length < 2 ? -1 : undefined}
            onClick={(event) => { if (selectedIds.length < 2) event.preventDefault() }}
          >
            <Icon icon="ph:check-square" width={16} height={16} aria-hidden="true" />
            Compare selected
          </Link>
          <p className="safety-note"><Icon icon="ph:shield-check" width={14} height={14} aria-hidden="true" />The lower score is not guaranteed safe.</p>
        </aside>
      </section>

      {selectedIds.length > 0 && (
        <div className="mobile-compare-bar" role="region" aria-label="Comparison selection">
          <span className="tabular-nums">
            <strong>{selectedIds.length}/{MAX_COMPARE_REPORTS} selected</strong>
            {selectedIds.length < 2 ? ' · pick 1 more to compare' : atCompareLimit ? ' · max reached' : ' · ready to compare'}
          </span>
          <Link
            className={`button button-primary button-compact${selectedIds.length < 2 ? ' is-disabled' : ''}`}
            to={selectedIds.length >= 2 ? `/compare?ids=${selectedIds.join(',')}` : '/saved'}
            aria-disabled={selectedIds.length < 2}
            tabIndex={selectedIds.length < 2 ? -1 : undefined}
            onClick={(event) => { if (selectedIds.length < 2) event.preventDefault() }}
          >
            Compare
          </Link>
        </div>
      )}
    </SupportPage>
  )
}
