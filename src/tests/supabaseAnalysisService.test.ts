import { afterEach, describe, expect, it, vi } from 'vitest'
import { getFixtureById } from '../data/analysisFixtures'
import { createMockReport } from '../services/mockAnalysisService'

const mockState = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  insertAnalysisResult: { data: { id: 'db-analysis-1' }, error: null as { message: string } | null },
  insertFlagsError: null as { message: string } | null,
  insertChecklistError: null as { message: string } | null,
  deletedIds: [] as string[],
  fetchedRows: [] as unknown[],
  singleRow: null as unknown,
  listSelectCalled: false,
  updatedChecklist: null as { id: string; completed: boolean } | null,
  checklistUpdateReturnsRow: true,
}))

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      resetPasswordForEmail: (...args: unknown[]) => mockState.resetPasswordForEmail(...args),
    },
    from(table: string) {
      if (table === 'analyses') {
        return {
          select: () => ({
            eq: (col: string) => ({
              eq: () => ({
                single: async () => ({ data: mockState.singleRow, error: null }),
              }),
              order: async () => {
                if (col === 'user_id') mockState.listSelectCalled = true
                return { data: mockState.fetchedRows, error: null }
              },
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => mockState.insertAnalysisResult,
            }),
          }),
          delete: () => ({
            eq: (_col: string, id: string) => {
              mockState.deletedIds.push(id)
              return Promise.resolve({ error: null })
            },
          }),
        }
      }
      if (table === 'red_flags') {
        return {
          insert: async () => ({ error: mockState.insertFlagsError }),
        }
      }
      if (table === 'checklist_items') {
        return {
          insert: async () => ({ error: mockState.insertChecklistError }),
          update: (values: { completed: boolean }) => ({
            eq: (_col: string, id: string) => ({
              select: () => ({
                maybeSingle: async () => {
                  mockState.updatedChecklist = { id, completed: values.completed }
                  return { data: mockState.checklistUpdateReturnsRow ? { id } : null, error: null }
                },
              }),
            }),
          }),
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  },
}))

import { formatSaveErrorMessage, mapAnalysisRow, saveAnalysisReport, sendPasswordReset, updateSavedChecklistItem } from '../services/supabaseAnalysisService'

afterEach(() => {
  mockState.resetPasswordForEmail.mockReset()
  mockState.insertAnalysisResult = { data: { id: 'db-analysis-1' }, error: null }
  mockState.insertFlagsError = null
  mockState.insertChecklistError = null
  mockState.deletedIds = []
  mockState.fetchedRows = []
  mockState.singleRow = null
  mockState.listSelectCalled = false
  mockState.updatedChecklist = null
  mockState.checklistUpdateReturnsRow = true
  vi.unstubAllGlobals()
})

describe('supabase analysis persistence mapping and safeguards', () => {
  it('maps database rows and sorts checklist items by position', () => {
    const mapped = mapAnalysisRow({
      id: 'uuid-1',
      user_id: 'user-1',
      listing_title: 'Marketing OJT',
      source_url: 'https://jobs.example.test/ojt',
      source_type: 'public-link',
      original_text: 'A sufficiently detailed public listing with a supervisor and company website.',
      risk_score: 18,
      risk_level: 'low-risk',
      result_state: 'low-risk',
      confidence: 'high',
      summary: 'Few warning signals found.',
      uncertainty: 'Based on visible text only.',
      explanation_source: 'openai',
      explanation_note: 'Evidence grounded.',
      student_advice: 'Verify through your school coordinator.',
      missing_information: [],
      score_breakdown: [{ ruleId: 'baseline-context', label: 'Baseline context', scoreImpact: 8 }],
      analysis_version: 'rules-1.0.0',
      created_at: '2026-07-18T10:00:00.000Z',
      red_flags: [],
      checklist_items: [
        { id: 'c2', label: 'Second step', reason: 'Second reason', completed: true, related_category: undefined, position: 1 },
        { id: 'c1', label: 'First step', reason: 'First reason', completed: false, related_category: 'vague-company', position: 0 },
      ],
    })

    expect(mapped.id).toBe('uuid-1')
    expect(mapped.sourceUrl).toBe('https://jobs.example.test/ojt')
    expect(mapped.checklist.map((item) => item.id)).toEqual(['c1', 'c2'])
    expect(mapped.checklist[1]?.completed).toBe(true)
  })

  it('translates missing source_url schema errors into an actionable setup message', () => {
    expect(formatSaveErrorMessage({ message: "Could not find the 'source_url' column of 'analyses' in the schema cache" }))
      .toContain('database setup script')
    expect(formatSaveErrorMessage({ message: 'RLS violation' })).toBe('RLS violation')
  })

  it('rolls back the parent analysis row if child checklist insertion fails', async () => {
    const report = createMockReport(getFixtureById('suspicious-01')!)
    mockState.insertChecklistError = { message: 'checklist insert failed' }

    await expect(saveAnalysisReport(report, 'user-1')).rejects.toMatchObject({ message: 'checklist insert failed' })
    expect(mockState.deletedIds).toEqual(['db-analysis-1'])
  })

  it('reloads only the saved report by ID instead of fetching all historical reports', async () => {
    const report = createMockReport(getFixtureById('safe-01')!)
    mockState.singleRow = {
      id: 'db-analysis-1',
      user_id: 'user-1',
      listing_title: report.listingTitle ?? 'Saved Hunch report',
      source_url: null,
      source_type: report.sourceType,
      original_text: report.originalText,
      risk_score: report.riskScore,
      risk_level: report.riskLevel,
      result_state: report.resultState,
      confidence: report.confidence,
      summary: report.summary,
      uncertainty: report.uncertainty,
      explanation_source: report.explanationSource,
      explanation_note: null,
      student_advice: report.studentAdvice,
      missing_information: report.missingInformation,
      score_breakdown: report.scoreBreakdown,
      analysis_version: report.analysisVersion,
      created_at: '2026-07-18T10:00:00.000Z',
      red_flags: [],
      checklist_items: [],
    }

    const persisted = await saveAnalysisReport(report, 'user-1')
    expect(persisted.id).toBe('db-analysis-1')
    expect(mockState.listSelectCalled).toBe(false)
  })

  it('trims the email address when requesting a password reset and persists checklist updates', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://hunch.example' } })
    mockState.resetPasswordForEmail.mockResolvedValue({ error: null })

    await sendPasswordReset('  student@example.edu  ')
    expect(mockState.resetPasswordForEmail).toHaveBeenCalledWith('student@example.edu', {
      redirectTo: 'https://hunch.example/auth/reset',
    })

    await updateSavedChecklistItem('check-9', true)
    expect(mockState.updatedChecklist).toEqual({ id: 'check-9', completed: true })

    mockState.checklistUpdateReturnsRow = false
    await expect(updateSavedChecklistItem('missing-check', true)).rejects.toThrow(/could not be updated/)
  })
})
