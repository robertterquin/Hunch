import { describe, expect, it } from 'vitest'
import { getFixtureById } from '../data/analysisFixtures'
import { generalChecklistStorageKey, safeHttpUrl } from '../data/supportContent'
import { readGeneralChecklist, toggleChecklistEntry } from '../hooks/useGeneralChecklist'
import { filterAndSortSavedReports, MAX_COMPARE_REPORTS, pruneSelectedIds, toggleCompareSelection } from '../hooks/useSavedReportFilters'
import { createMockReport } from '../services/mockAnalysisService'
import { LOCAL_SAVED_REPORTS_STORAGE_KEY, readLocalSavedReports, writeLocalSavedReports } from '../services/localReportStorage'
import type { AnalysisReport } from '../types/analysis'

function makeSampleReports(): AnalysisReport[] {
  const safe = getFixtureById('safe-01')!
  const suspicious = getFixtureById('suspicious-01')!
  const informal = getFixtureById('informal-01')!
  return [
    createMockReport(safe, {
      id: 'rep-safe',
      createdAt: '2026-07-18T10:00:00.000Z',
      sourceType: 'public-link',
      sourceUrl: 'https://brightline.example/careers',
    }),
    createMockReport(suspicious, {
      id: 'rep-high',
      createdAt: '2026-07-10T10:00:00.000Z',
      sourceType: 'messenger-forward',
    }),
    createMockReport(informal, {
      id: 'rep-informal',
      createdAt: '2026-05-01T10:00:00.000Z',
      sourceType: 'school-group',
    }),
  ]
}

describe('saved report filtering and sorting', () => {
  const reports = makeSampleReports()
  const now = new Date('2026-07-19T00:00:00.000Z').getTime()

  it('filters by query, risk level, source type, and date window', () => {
    const byUrl = filterAndSortSavedReports(reports, { query: 'brightline.example', risk: 'all', source: 'all', dateRange: 'all', sort: 'newest', now })
    expect(byUrl.map((r) => r.id)).toEqual(['rep-safe'])

    const bySummary = filterAndSortSavedReports(reports, { query: 'several visible warning signals', risk: 'all', source: 'all', dateRange: 'all', sort: 'newest', now })
    expect(bySummary.map((r) => r.id)).toEqual(['rep-high'])

    const byRisk = filterAndSortSavedReports(reports, { query: '', risk: 'high-risk', source: 'all', dateRange: 'all', sort: 'newest', now })
    expect(byRisk.map((r) => r.id)).toEqual(['rep-high'])

    const bySource = filterAndSortSavedReports(reports, { query: '', risk: 'all', source: 'school-group', dateRange: 'all', sort: 'newest', now })
    expect(bySource.map((r) => r.id)).toEqual(['rep-informal'])

    const last7Days = filterAndSortSavedReports(reports, { query: '', risk: 'all', source: 'all', dateRange: '7', sort: 'newest', now })
    expect(last7Days.map((r) => r.id)).toEqual(['rep-safe'])

    const last30Days = filterAndSortSavedReports(reports, { query: '', risk: 'all', source: 'all', dateRange: '30', sort: 'newest', now })
    expect(last30Days.map((r) => r.id)).toEqual(['rep-safe', 'rep-high'])
  })

  it('sorts by newest, oldest, highest risk, and lowest risk', () => {
    expect(filterAndSortSavedReports(reports, { query: '', risk: 'all', source: 'all', dateRange: 'all', sort: 'newest', now }).map((r) => r.id))
      .toEqual(['rep-safe', 'rep-high', 'rep-informal'])
    expect(filterAndSortSavedReports(reports, { query: '', risk: 'all', source: 'all', dateRange: 'all', sort: 'oldest', now }).map((r) => r.id))
      .toEqual(['rep-informal', 'rep-high', 'rep-safe'])
    expect(filterAndSortSavedReports(reports, { query: '', risk: 'all', source: 'all', dateRange: 'all', sort: 'highest-risk', now })[0]?.id)
      .toBe('rep-high')
    expect(filterAndSortSavedReports(reports, { query: '', risk: 'all', source: 'all', dateRange: 'all', sort: 'lowest-risk', now })[0]?.id)
      .toBe('rep-safe')
  })

  it('prunes deleted or stale report IDs and enforces the 4-report compare cap', () => {
    expect(pruneSelectedIds(['rep-safe', 'deleted-id', 'rep-high'], reports)).toEqual(['rep-safe', 'rep-high'])

    let selected: string[] = []
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      selected = toggleCompareSelection(selected, id)
    }
    expect(selected).toHaveLength(MAX_COMPARE_REPORTS)
    expect(selected).toEqual(['a', 'b', 'c', 'd'])
    expect(toggleCompareSelection(selected, 'b')).toEqual(['a', 'c', 'd'])
  })
})

describe('general checklist storage helpers', () => {
  it('reads valid string arrays and safely recovers from invalid or non-array storage values', () => {
    const validStorage = { getItem: (key: string) => key === generalChecklistStorageKey ? JSON.stringify(['Item A', 42, 'Item B']) : null }
    expect(readGeneralChecklist(validStorage)).toEqual(['Item A', 'Item B'])

    const malformedStorage = { getItem: () => '{bad json' }
    expect(readGeneralChecklist(malformedStorage)).toEqual([])

    const nonArrayStorage = { getItem: () => JSON.stringify({ completed: true }) }
    expect(readGeneralChecklist(nonArrayStorage)).toEqual([])
  })

  it('toggles checklist items without mutating the original array', () => {
    const initial = ['Verify website']
    const added = toggleChecklistEntry(initial, 'Check email')
    expect(initial).toEqual(['Verify website'])
    expect(added).toEqual(['Verify website', 'Check email'])
    expect(toggleChecklistEntry(added, 'Verify website')).toEqual(['Check email'])
  })

  it('only allows http and https protocols for rendered external source URLs', () => {
    expect(safeHttpUrl('https://jobs.example.test/ojt')).toBe('https://jobs.example.test/ojt')
    expect(safeHttpUrl('http://jobs.example.test/ojt')).toBe('http://jobs.example.test/ojt')
    expect(safeHttpUrl('javascript:alert(1)')).toBeUndefined()
    expect(safeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined()
    expect(safeHttpUrl('not a url')).toBeUndefined()
  })

  it('persists local-mode saved reports and respects an intentionally empty saved list', () => {
    const store = new Map<string, string>()
    const mockStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
    }
    const seeds = makeSampleReports().slice(0, 2)
    expect(readLocalSavedReports(() => seeds, mockStorage).map((r) => r.id)).toEqual(['rep-safe', 'rep-high'])
    expect(store.has(LOCAL_SAVED_REPORTS_STORAGE_KEY)).toBe(true)

    writeLocalSavedReports([], mockStorage)
    expect(readLocalSavedReports(() => seeds, mockStorage)).toEqual([])

    store.set(LOCAL_SAVED_REPORTS_STORAGE_KEY, JSON.stringify([{ bad: true }, seeds[0]]))
    expect(readLocalSavedReports(() => seeds, mockStorage).map((r) => r.id)).toEqual(['rep-safe'])
  })
})
