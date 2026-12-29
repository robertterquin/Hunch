import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { AnalysisReport, ChecklistItem, RedFlag } from '../types/analysis'

interface AnalysisRow {
  id: string
  user_id: string
  listing_title: string
  source_url: string | null
  source_type: AnalysisReport['sourceType']
  original_text: string
  risk_score: number
  risk_level: AnalysisReport['riskLevel']
  result_state: AnalysisReport['resultState']
  confidence: AnalysisReport['confidence']
  summary: string
  uncertainty: string
  explanation_source: AnalysisReport['explanationSource']
  explanation_note: string | null
  student_advice: string
  missing_information: string[]
  score_breakdown: AnalysisReport['scoreBreakdown']
  analysis_version: string
  created_at: string
  red_flags?: RedFlagRow[]
  checklist_items?: ChecklistRow[]
}

interface RedFlagRow {
  id: string
  rule_id: string
  category: RedFlag['category']
  title: string
  severity: RedFlag['severity']
  explanation: string
  evidence: string
  score_impact: number
  confidence: RedFlag['confidence']
  next_action: string
  source: RedFlag['source']
}

interface ChecklistRow {
  id: string
  label: string
  reason: string
  completed: boolean
  related_category: ChecklistItem['relatedCategory']
  position: number
}

function requireClient() {
  if (!supabase) throw new Error('Account storage is not configured. Add the required account environment variables.')
  return supabase
}

export function formatSaveErrorMessage(error: { message?: string } | null) {
  const message = error?.message ?? ''
  if (/source_url/i.test(message) && /(column|schema cache|could not find)/i.test(message)) {
    return 'Account storage needs the latest database update before public-link reports can be saved. Run the latest database setup script, then try again.'
  }
  return message || 'The report could not be saved.'
}

export function mapAnalysisRow(row: AnalysisRow): AnalysisReport {
  return {
    id: row.id,
    fixtureId: `saved-${row.id}`,
    listingTitle: row.listing_title,
    sourceUrl: row.source_url ?? undefined,
    sourceType: row.source_type,
    originalText: row.original_text,
    riskScore: row.risk_score,
    riskLevel: row.risk_level,
    resultState: row.result_state,
    confidence: row.confidence,
    summary: row.summary,
    uncertainty: row.uncertainty,
    explanationSource: row.explanation_source,
    explanationNote: row.explanation_note ?? undefined,
    studentAdvice: row.student_advice,
    flags: (row.red_flags ?? []).map((flag) => ({
      id: flag.id,
      ruleId: flag.rule_id,
      source: flag.source,
      category: flag.category,
      title: flag.title,
      severity: flag.severity,
      explanation: flag.explanation,
      evidence: flag.evidence,
      scoreImpact: flag.score_impact,
      confidence: flag.confidence,
      nextAction: flag.next_action,
    })),
    missingInformation: row.missing_information ?? [],
    checklist: (row.checklist_items ?? []).sort((a, b) => a.position - b.position).map((item) => ({
      id: item.id,
      label: item.label,
      reason: item.reason,
      completed: item.completed,
      relatedCategory: item.related_category,
    })),
    analysisVersion: row.analysis_version,
    scoreBreakdown: row.score_breakdown ?? [],
    createdAt: row.created_at,
  }
}

export async function getCurrentUser(): Promise<User | null> {
  const client = requireClient()
  const { data, error } = await client.auth.getUser()
  if (error && error.name !== 'AuthSessionMissingError') throw error
  return data.user
}

export function subscribeToAuthChanges(onUser: (user: User | null) => void) {
  if (!supabase) return () => undefined
  const { data } = supabase.auth.onAuthStateChange((_event, session) => onUser(session?.user ?? null))
  return () => data.subscription.unsubscribe()
}

export async function signUpWithPassword(displayName: string, email: string, password: string) {
  const client = requireClient()
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { display_name: displayName.trim() } },
  })
  if (error) throw error

  if (!data.user || !data.session) {
    throw new Error('Account created, but it cannot be used yet. Disable email confirmation in the authentication settings, then try again.')
  }

  const { error: profileError } = await client.from('profiles').upsert({ id: data.user.id, display_name: displayName.trim() })
  if (profileError) throw profileError
}

export async function signInWithPassword(email: string, password: string) {
  const client = requireClient()
  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw error
}

export async function sendPasswordReset(email: string) {
  const client = requireClient()
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/auth/reset' })
  if (error) throw error
}

export async function updatePassword(password: string) {
  const client = requireClient()
  const { error } = await client.auth.updateUser({ password })
  if (error) throw error
}

export async function signOut() {
  const client = requireClient()
  const { error } = await client.auth.signOut()
  if (error) throw error
}

export async function fetchSavedReports(userId: string): Promise<AnalysisReport[]> {
  const client = requireClient()
  const { data, error } = await client.from('analyses').select('*, red_flags(*), checklist_items(*)').eq('user_id', userId).order('created_at', { ascending: false })
  if (error) throw error
  return (data as AnalysisRow[]).map(mapAnalysisRow)
}

export async function saveAnalysisReport(report: AnalysisReport, userId: string): Promise<AnalysisReport> {
  const client = requireClient()
  const analysisPayload = {
    user_id: userId,
    listing_title: report.listingTitle ?? 'Saved Hunch report',
    source_type: report.sourceType,
    original_text: report.originalText,
    risk_score: report.riskScore,
    risk_level: report.riskLevel,
    result_state: report.resultState,
    confidence: report.confidence,
    summary: report.summary,
    uncertainty: report.uncertainty,
    explanation_source: report.explanationSource,
    explanation_note: report.explanationNote ?? null,
    student_advice: report.studentAdvice,
    missing_information: report.missingInformation,
    score_breakdown: report.scoreBreakdown,
    analysis_version: report.analysisVersion,
  }
  const payloadWithSourceUrl = report.sourceUrl ? { ...analysisPayload, source_url: report.sourceUrl } : analysisPayload
  const { data: analysis, error: analysisError } = await client.from('analyses').insert(payloadWithSourceUrl).select().single()
  if (analysisError) throw new Error(formatSaveErrorMessage(analysisError))

  if (report.flags.length > 0) {
    const { error: flagsError } = await client.from('red_flags').insert(report.flags.map((flag) => ({
      analysis_id: analysis.id,
      rule_id: flag.ruleId,
      category: flag.category,
      title: flag.title,
      severity: flag.severity,
      explanation: flag.explanation,
      evidence: flag.evidence,
      score_impact: flag.scoreImpact,
      confidence: flag.confidence,
      next_action: flag.nextAction,
      source: flag.source,
    })))
    if (flagsError) {
      await client.from('analyses').delete().eq('id', analysis.id)
      throw flagsError
    }
  }

  if (report.checklist.length > 0) {
    const { error: checklistError } = await client.from('checklist_items').insert(report.checklist.map((item, position) => ({
      analysis_id: analysis.id,
      label: item.label,
      reason: item.reason,
      completed: item.completed,
      related_category: item.relatedCategory ?? null,
      position,
    })))
    if (checklistError) {
      await client.from('analyses').delete().eq('id', analysis.id)
      throw checklistError
    }
  }

  const { data: persistedRow, error: reloadError } = await client
    .from('analyses')
    .select('*, red_flags(*), checklist_items(*)')
    .eq('id', analysis.id)
    .eq('user_id', userId)
    .single()
  if (reloadError || !persistedRow) throw new Error('The report was saved but could not be reloaded.')
  return mapAnalysisRow(persistedRow as AnalysisRow)
}

export async function deleteSavedReport(analysisId: string, userId: string) {
  const client = requireClient()
  const { error } = await client.from('analyses').delete().eq('id', analysisId).eq('user_id', userId)
  if (error) throw error
}

export async function deleteAllSavedReports(userId: string) {
  const client = requireClient()
  const { error } = await client.from('analyses').delete().eq('user_id', userId)
  if (error) throw error
}

export async function updateSavedChecklistItem(checklistId: string, completed: boolean) {
  const client = requireClient()
  const { data, error } = await client
    .from('checklist_items')
    .update({ completed })
    .eq('id', checklistId)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Checklist item could not be updated.')
}
