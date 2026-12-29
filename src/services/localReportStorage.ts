import type { AnalysisReport } from '../types/analysis'

export const ACTIVE_REPORT_STORAGE_KEY = 'hunch.active-report'
export const LOCAL_SAVED_REPORTS_STORAGE_KEY = 'hunch.local-saved-reports'

export function isValidStoredReport(value: unknown): value is AnalysisReport {
  if (!value || typeof value !== 'object') return false
  const report = value as Partial<AnalysisReport>
  return typeof report.id === 'string'
    && typeof report.originalText === 'string'
    && typeof report.riskScore === 'number'
    && (report.riskLevel === 'low-risk' || report.riskLevel === 'caution' || report.riskLevel === 'high-risk')
    && typeof report.summary === 'string'
    && Array.isArray(report.flags)
    && Array.isArray(report.checklist)
    && Array.isArray(report.scoreBreakdown)
    && Array.isArray(report.missingInformation)
}

export function readStoredActiveReport(
  storage: Pick<Storage, 'getItem' | 'removeItem'> | undefined = typeof sessionStorage !== 'undefined' ? sessionStorage : undefined,
): AnalysisReport | null {
  try {
    const stored = storage?.getItem(ACTIVE_REPORT_STORAGE_KEY)
    if (!stored) return null
    const parsed: unknown = JSON.parse(stored)
    if (isValidStoredReport(parsed)) return parsed
    storage?.removeItem(ACTIVE_REPORT_STORAGE_KEY)
    return null
  } catch {
    return null
  }
}

export function writeStoredActiveReport(
  report: AnalysisReport | null,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = typeof sessionStorage !== 'undefined' ? sessionStorage : undefined,
) {
  try {
    if (report) storage?.setItem(ACTIVE_REPORT_STORAGE_KEY, JSON.stringify(report))
    else storage?.removeItem(ACTIVE_REPORT_STORAGE_KEY)
  } catch {
    // Session storage is optional; the active report still works in memory.
  }
}

export function readLocalSavedReports(
  createSeeds: () => AnalysisReport[],
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): AnalysisReport[] {
  try {
    const stored = storage?.getItem(LOCAL_SAVED_REPORTS_STORAGE_KEY)
    if (stored === null || stored === undefined) {
      const seeds = createSeeds()
      try {
        storage?.setItem(LOCAL_SAVED_REPORTS_STORAGE_KEY, JSON.stringify(seeds))
      } catch {
        // Ignore storage quota / privacy-mode failures.
      }
      return seeds
    }
    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed)) return createSeeds()
    return parsed.filter(isValidStoredReport)
  } catch {
    return createSeeds()
  }
}

export function writeLocalSavedReports(
  reports: AnalysisReport[],
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
) {
  try {
    storage?.setItem(LOCAL_SAVED_REPORTS_STORAGE_KEY, JSON.stringify(reports))
  } catch {
    // Browser storage is optional; saved reports still work in memory.
  }
}
