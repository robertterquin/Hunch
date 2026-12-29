import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react'
import type { User } from '@supabase/supabase-js'
import { getFixtureById } from '../data/analysisFixtures'
import { isSupabaseConfigured } from '../lib/supabase'
import { readLocalSavedReports, readStoredActiveReport, writeLocalSavedReports, writeStoredActiveReport } from '../services/localReportStorage'
import { createMockReport } from '../services/mockAnalysisService'
import { deleteAllSavedReports, deleteSavedReport, fetchSavedReports, getCurrentUser, saveAnalysisReport, sendPasswordReset, signInWithPassword, signOut as supabaseSignOut, signUpWithPassword, subscribeToAuthChanges, updatePassword as updateSupabasePassword, updateSavedChecklistItem } from '../services/supabaseAnalysisService'
import type { AnalysisReport } from '../types/analysis'
import { AppStateContext, type AppStateValue } from './stateContext'

function makeSeedReports(): AnalysisReport[] {
  const seeds = [
    { fixtureId: 'safe-01', id: 'saved-brightline', createdAt: '2026-07-18T09:30:00.000Z' },
    { fixtureId: 'informal-01', id: 'saved-northstar', createdAt: '2026-07-17T14:10:00.000Z' },
  ]

  return seeds.flatMap(({ fixtureId, id, createdAt }) => {
    const fixture = getFixtureById(fixtureId)
    return fixture ? [createMockReport(fixture, { id, createdAt })] : []
  })
}

function authErrorMessage(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : ''
  if (/invalid login credentials/i.test(message)) return 'Email or password is incorrect.'
  if (/user already registered/i.test(message)) return 'An account with this email already exists. Sign in instead.'
  if (/email not confirmed/i.test(message)) return 'Email confirmation is enabled. Disable it in the account authentication settings for immediate access.'
  return message || fallback
}

function applyChecklistValue(report: AnalysisReport, analysisId: string, checklistId: string, nextCompleted: boolean): AnalysisReport {
  if (report.id !== analysisId) return report
  return {
    ...report,
    checklist: report.checklist.map((item) => item.id === checklistId ? { ...item, completed: nextCompleted } : item),
  }
}

export function AppStateProvider({ children }: PropsWithChildren) {
  const [activeReport, setActiveReportState] = useState<AnalysisReport | null>(() => readStoredActiveReport())
  const [savedReports, setSavedReportsState] = useState<AnalysisReport[]>(() => isSupabaseConfigured ? [] : readLocalSavedReports(makeSeedReports))
  const [user, setUser] = useState<User | null>(null)
  const [isAuthLoading, setIsAuthLoading] = useState(isSupabaseConfigured)

  const activeReportRef = useRef<AnalysisReport | null>(activeReport)
  const savedReportsRef = useRef<AnalysisReport[]>(savedReports)
  const checklistToggleSeqRef = useRef<Map<string, number>>(new Map())

  const setActiveReport = useCallback((report: AnalysisReport | null) => {
    activeReportRef.current = report
    setActiveReportState(report)
    writeStoredActiveReport(report)
  }, [])

  const updateSavedReports = useCallback((updater: (current: AnalysisReport[]) => AnalysisReport[]) => {
    const next = updater(savedReportsRef.current)
    savedReportsRef.current = next
    setSavedReportsState(next)
    if (!isSupabaseConfigured) writeLocalSavedReports(next)
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let mounted = true
    let requestSeq = 0
    let loadedUserId: string | null = null

    const loadReports = async (userId: string) => {
      const seq = ++requestSeq
      setIsAuthLoading(true)
      try {
        const reports = await fetchSavedReports(userId)
        if (mounted && seq === requestSeq) {
          loadedUserId = userId
          savedReportsRef.current = reports
          setSavedReportsState(reports)
        }
      } catch {
        if (mounted && seq === requestSeq) {
          savedReportsRef.current = []
          setSavedReportsState([])
        }
      } finally {
        if (mounted && seq === requestSeq) setIsAuthLoading(false)
      }
    }

    const hydrate = async () => {
      try {
        const currentUser = await getCurrentUser()
        if (!mounted) return
        setUser(currentUser)
        if (currentUser) {
          await loadReports(currentUser.id)
          return
        }
        loadedUserId = null
        savedReportsRef.current = []
        setSavedReportsState([])
      } catch {
        if (mounted) {
          savedReportsRef.current = []
          setSavedReportsState([])
        }
      } finally {
        if (mounted && !loadedUserId) setIsAuthLoading(false)
      }
    }

    void hydrate()
    const unsubscribe = subscribeToAuthChanges((nextUser) => {
      if (!mounted) return
      setUser(nextUser)
      if (nextUser) {
        if (nextUser.id !== loadedUserId) {
          void loadReports(nextUser.id)
        }
      } else {
        requestSeq += 1
        loadedUserId = null
        savedReportsRef.current = []
        setSavedReportsState([])
        setIsAuthLoading(false)
      }
    })
    return () => { mounted = false; unsubscribe() }
  }, [])

  const value = useMemo<AppStateValue>(() => ({
    activeReport,
    savedReports,
    user,
    isAuthLoading,
    isSupabaseConfigured,
    setActiveReport,
    saveReport: async (report) => {
      if (!isSupabaseConfigured) {
        updateSavedReports((current) => [report, ...current.filter((item) => item.id !== report.id)])
        return {}
      }
      if (!user) return { error: 'Sign in to save this report. Your current result will be preserved.' }
      try {
        const persistedReport = await saveAnalysisReport(report, user.id)
        updateSavedReports((current) => [persistedReport, ...current.filter((item) => item.id !== persistedReport.id)])
        setActiveReport(persistedReport)
        return {}
      } catch (error) {
        return { error: error instanceof Error ? error.message : 'The report could not be saved.' }
      }
    },
    deleteReport: async (analysisId) => {
      if (isSupabaseConfigured && user) {
        try {
          await deleteSavedReport(analysisId, user.id)
        } catch (error) {
          return { error: error instanceof Error ? error.message : 'The report could not be deleted.' }
        }
      }
      updateSavedReports((current) => current.filter((report) => report.id !== analysisId))
      return {}
    },
    deleteAllReports: async () => {
      if (isSupabaseConfigured && user) {
        try {
          await deleteAllSavedReports(user.id)
        } catch (error) {
          return { error: error instanceof Error ? error.message : 'Saved reports could not be deleted.' }
        }
      }
      updateSavedReports(() => [])
      return {}
    },
    toggleChecklistItem: (analysisId, checklistId) => {
      const sourceReport = savedReportsRef.current.find((report) => report.id === analysisId)
        ?? (activeReportRef.current?.id === analysisId ? activeReportRef.current : undefined)
      const currentItem = sourceReport?.checklist.find((item) => item.id === checklistId)
      if (!currentItem) return

      const previousCompleted = currentItem.completed
      const nextCompleted = !previousCompleted
      const isSavedReport = savedReportsRef.current.some((report) => report.id === analysisId)

      updateSavedReports((current) => current.map((report) => applyChecklistValue(report, analysisId, checklistId, nextCompleted)))
      if (activeReportRef.current) {
        const updatedActive = applyChecklistValue(activeReportRef.current, analysisId, checklistId, nextCompleted)
        setActiveReport(updatedActive)
      }

      if (isSupabaseConfigured && user && isSavedReport) {
        const toggleSeq = (checklistToggleSeqRef.current.get(checklistId) ?? 0) + 1
        checklistToggleSeqRef.current.set(checklistId, toggleSeq)
        void updateSavedChecklistItem(checklistId, nextCompleted).catch(() => {
          if (checklistToggleSeqRef.current.get(checklistId) !== toggleSeq) return
          updateSavedReports((current) => current.map((report) => applyChecklistValue(report, analysisId, checklistId, previousCompleted)))
          if (activeReportRef.current) {
            setActiveReport(applyChecklistValue(activeReportRef.current, analysisId, checklistId, previousCompleted))
          }
        })
      }
    },
    signUp: async (displayName, email, password) => {
      try {
        await signUpWithPassword(displayName, email, password)
        return { message: 'Your account is ready. Your private report will be saved now.' }
      } catch (error) {
        return { error: authErrorMessage(error, 'Your account could not be created.') }
      }
    },
    signIn: async (email, password) => {
      try {
        await signInWithPassword(email, password)
        return { message: 'You are signed in. Your private reports are loading.' }
      } catch (error) {
        return { error: authErrorMessage(error, 'Could not sign in.') }
      }
    },
    requestPasswordReset: async (email) => {
      try {
        await sendPasswordReset(email)
        return { message: 'Password reset instructions are on their way if this email is registered.' }
      } catch (error) {
        return { error: authErrorMessage(error, 'Password reset instructions could not be sent.') }
      }
    },
    updatePassword: async (password) => {
      try {
        await updateSupabasePassword(password)
        return { message: 'Your password has been updated.' }
      } catch (error) {
        return { error: authErrorMessage(error, 'Your password could not be updated.') }
      }
    },
    signOut: async () => {
      if (!isSupabaseConfigured) return {}
      try {
        await supabaseSignOut()
        setUser(null)
        savedReportsRef.current = []
        setSavedReportsState([])
        return {}
      } catch (error) {
        return { error: error instanceof Error ? error.message : 'Could not sign out.' }
      }
    },
  }), [activeReport, isAuthLoading, savedReports, setActiveReport, updateSavedReports, user])

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}
