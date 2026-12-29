import { useMemo, useState } from 'react'
import { reportTitle, sourceLabels } from '../data/supportContent'
import type { AnalysisReport } from '../types/analysis'

export interface SavedReportFilterOptions {
  query: string
  risk: string
  source: string
  dateRange: string
  sort: string
  now: number
}

export function filterAndSortSavedReports(savedReports: AnalysisReport[], options: SavedReportFilterOptions) {
  const queryText = options.query.trim().toLowerCase()
  const minimumDate = options.dateRange === 'all' ? null : new Date(options.now - Number(options.dateRange) * 24 * 60 * 60 * 1000)
  const filtered = savedReports.filter((report) => {
    const matchesQuery = !queryText || [reportTitle(report), report.summary, report.originalText, report.sourceUrl ?? '', sourceLabels[report.sourceType]].some((value) => value.toLowerCase().includes(queryText))
    const matchesDate = !minimumDate || new Date(report.createdAt) >= minimumDate
    return matchesQuery && matchesDate && (options.risk === 'all' || report.riskLevel === options.risk) && (options.source === 'all' || report.sourceType === options.source)
  })
  return filtered.sort((left, right) => {
    if (options.sort === 'oldest') return new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
    if (options.sort === 'highest-risk') return right.riskScore - left.riskScore || new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
    if (options.sort === 'lowest-risk') return left.riskScore - right.riskScore || new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
    return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  })
}

export const MAX_COMPARE_REPORTS = 4

export function pruneSelectedIds(selectedIds: string[], savedReports: AnalysisReport[]) {
  const validIds = new Set(savedReports.map((report) => report.id))
  return selectedIds.filter((id) => validIds.has(id)).slice(0, MAX_COMPARE_REPORTS)
}

export function toggleCompareSelection(selectedIds: string[], id: string, limit = MAX_COMPARE_REPORTS) {
  if (selectedIds.includes(id)) return selectedIds.filter((item) => item !== id)
  if (selectedIds.length >= limit) return selectedIds
  return [...selectedIds, id]
}

export function useSavedReportFilters(savedReports: AnalysisReport[]) {
  const [filterTimestamp] = useState(() => Date.now())
  const [query, setQuery] = useState('')
  const [risk, setRisk] = useState('all')
  const [source, setSource] = useState('all')
  const [dateRange, setDateRange] = useState('all')
  const [sort, setSort] = useState('newest')
  const [rawSelectedIds, setSelectedIds] = useState<string[]>([])
  const selectedIds = useMemo(() => pruneSelectedIds(rawSelectedIds, savedReports), [rawSelectedIds, savedReports])
  const atCompareLimit = selectedIds.length >= MAX_COMPARE_REPORTS
  const availableSources = useMemo(() => [...new Set(savedReports.map((report) => report.sourceType))].sort((left, right) => sourceLabels[left].localeCompare(sourceLabels[right])), [savedReports])
  const visibleReports = useMemo(
    () => filterAndSortSavedReports(savedReports, { query, risk, source, dateRange, sort, now: filterTimestamp }),
    [dateRange, filterTimestamp, query, risk, savedReports, sort, source],
  )
  const toggleSelected = (id: string) => setSelectedIds((current) => toggleCompareSelection(pruneSelectedIds(current, savedReports), id))
  const hasFilters = Boolean(query || risk !== 'all' || source !== 'all' || dateRange !== 'all' || sort !== 'newest')
  const clearFilters = () => { setQuery(''); setRisk('all'); setSource('all'); setDateRange('all'); setSort('newest') }

  return { query, setQuery, risk, setRisk, source, setSource, dateRange, setDateRange, sort, setSort, selectedIds, atCompareLimit, visibleReports, availableSources, toggleSelected, hasFilters, clearFilters }
}
