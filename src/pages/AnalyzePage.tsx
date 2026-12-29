import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Icon } from '@iconify/react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AnalysisReportView } from '../components/AnalysisReportView'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { useAppState } from '../app/stateContext'
import { getFixtureById } from '../data/analysisFixtures'
import { analyzePublicLink, detectSocialPlatform, normalizePublicLinkInput } from '../services/linkAnalysisService'
import { analyzeListingWithExplanation } from '../services/openaiAnalysisService'
import type { AnalysisReport, RiskLevel, SourceType } from '../types/analysis'

const sourceOptions: Array<{ value: SourceType; label: string }> = [
  { value: 'facebook', label: 'Facebook' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'email', label: 'Email' },
  { value: 'messenger', label: 'Messenger' },
  { value: 'messenger-forward', label: 'Forwarded message' },
  { value: 'school-group', label: 'School group' },
  { value: 'school-referral', label: 'School referral' },
  { value: 'student-group-chat', label: 'Student group chat' },
  { value: 'other', label: 'Other' },
]

function pasteSourceType(value: SourceType): SourceType {
  return sourceOptions.some((option) => option.value === value) ? value : 'other'
}

type InputMode = 'paste' | 'link'
type AnalysisStage = 'idle' | 'reading-link' | 'scanning' | 'explaining'

const shortSampleListing = 'URGENT: OJT students needed for easy online office work. Earn PHP 25,000/month. Pay a PHP 1,000 training fee today. Send your government ID to our recruiter on WhatsApp. Company details will be shared after payment.'
const DRAFT_STORAGE_KEY = 'hunch.analyze-draft'
const MAX_AI_LISTING_LENGTH = 12_000

interface SamplePreset {
  id: string
  fixtureId: string
  tier: RiskLevel
  tierLabel: string
  title: string
  subtitle: string
  textOverride?: string
}

const samplePresets: readonly SamplePreset[] = [
  {
    id: 'high-risk',
    fixtureId: 'suspicious-01',
    tier: 'high-risk',
    tierLabel: 'High risk',
    title: 'Upfront fee & ID request',
    subtitle: 'Training fee, government ID & WhatsApp-only',
    textOverride: shortSampleListing,
  },
  {
    id: 'caution',
    fixtureId: 'incomplete-01',
    tier: 'caution',
    tierLabel: 'Caution',
    title: 'Vague company & chat-only',
    subtitle: 'Missing company identity, schedule & channel',
  },
  {
    id: 'low-risk',
    fixtureId: 'safe-01',
    tier: 'low-risk',
    tierLabel: 'Low risk',
    title: 'Verified school referral',
    subtitle: 'Named company, supervisor & explicit no-fee note',
  },
]

interface EditReportLocationState {
  editReport?: {
    text: string
    sourceType: SourceType
    title?: string
  }
}

function readDraftText(): string {
  try {
    return sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

function writeDraftText(value: string) {
  try {
    if (value) sessionStorage.setItem(DRAFT_STORAGE_KEY, value)
    else sessionStorage.removeItem(DRAFT_STORAGE_KEY)
  } catch {
    // Session storage is optional.
  }
}

const analysisStageCopy: Record<Exclude<AnalysisStage, 'idle'>, { label: string; detail: string }> = {
  'reading-link': { label: 'Reading the public listing', detail: 'Preparing the details Hunch can check safely.' },
  scanning: { label: 'Checking the listing', detail: 'Looking for clear warning signs and missing details.' },
  explaining: { label: 'Preparing your guidance', detail: 'Turning the checked details into clear next steps.' },
}

export function AnalyzePage() {
  const { activeReport, setActiveReport, saveReport, savedReports, toggleChecklistItem, user, isSupabaseConfigured } = useAppState()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const formRef = useRef<HTMLFormElement>(null)
  const samplePickerRef = useRef<HTMLDivElement>(null)
  const analysisAbortRef = useRef<AbortController | null>(null)
  const [inputMode, setInputMode] = useState<InputMode>('paste')
  const [text, setText] = useState<string>(() => readDraftText())
  const [previousText, setPreviousText] = useState<string | null>(null)
  const [linkUrl, setLinkUrl] = useState('')
  const [sourceType, setSourceType] = useState<SourceType>('facebook')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [analysisStage, setAnalysisStage] = useState<AnalysisStage>('idle')
  const [isSaving, setIsSaving] = useState(false)
  const [isClearDialogOpen, setIsClearDialogOpen] = useState(false)
  const [isSampleMenuOpen, setIsSampleMenuOpen] = useState(false)
  const isAnalyzing = analysisStage !== 'idle'
  const detectedSocial = inputMode === 'link' ? detectSocialPlatform(linkUrl) : null

  const switchMode = (nextMode: InputMode) => {
    setInputMode(nextMode)
    setError('')
    setNotice('')
    setPreviousText(null)
  }

  const switchToPaste = (targetSource?: SourceType, platformName?: string) => {
    setInputMode('paste')
    if (targetSource) {
      setSourceType(targetSource)
    }
    setError('')
    setPreviousText(null)
    setNotice(platformName ? `Switched to Paste mode for ${platformName}. Paste your post text below.` : 'Switched to Paste mode.')
    window.requestAnimationFrame(() => {
      document.getElementById('listing')?.focus()
    })
  }

  useEffect(() => {
    writeDraftText(text)
  }, [text])

  useEffect(() => () => {
    analysisAbortRef.current?.abort()
  }, [])

  useEffect(() => {
    if (!isSampleMenuOpen) return
    const handlePointerDown = (event: globalThis.MouseEvent) => {
      if (samplePickerRef.current && !samplePickerRef.current.contains(event.target as Node)) {
        setIsSampleMenuOpen(false)
      }
    }
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setIsSampleMenuOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isSampleMenuOpen])

  useEffect(() => {
    const state = location.state as EditReportLocationState | null
    if (!state?.editReport?.text) return
    const editTarget = state.editReport
    const timer = window.setTimeout(() => {
      setInputMode('paste')
      setText(editTarget.text)
      setPreviousText(null)
      setSourceType(pasteSourceType(editTarget.sourceType))
      setError('')
      setNotice(
        editTarget.title
          ? `Loaded "${editTarget.title}" into the editor. Update it or append a recruiter follow-up, then click Analyze post.`
          : 'Loaded listing text into the editor. Update it or append a recruiter follow-up, then click Analyze post.',
      )
      navigate('/analyze', { replace: true, state: null })
      window.requestAnimationFrame(() => {
        const textarea = document.getElementById('listing') as HTMLTextAreaElement | null
        textarea?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        textarea?.focus({ preventScroll: true })
        textarea?.setSelectionRange(editTarget.text.length, editTarget.text.length)
      })
    })
    return () => window.clearTimeout(timer)
  }, [location.state, navigate])

  useEffect(() => {
    const fixtureId = searchParams.get('fixture')
    const fixture = fixtureId ? getFixtureById(fixtureId) : undefined
    if (!fixture) return
    const timer = window.setTimeout(() => {
      setInputMode('paste')
      setText(fixture.text)
      setPreviousText(null)
      setSourceType(pasteSourceType(fixture.sourceType))
      setActiveReport(null)
      setNotice(`${fixture.title} is ready for review.`)
      setSearchParams({}, { replace: true })
    })
    return () => window.clearTimeout(timer)
  }, [searchParams, setActiveReport, setSearchParams])

  const showReport = (nextReport: AnalysisReport) => {
    setActiveReport(nextReport)
    setPreviousText(null)
    setNotice('Check complete. Review the highlighted phrases and next steps below.')
    window.requestAnimationFrame(() => {
      const resultHeading = document.getElementById(`report-${nextReport.id}`)
      const resultPanel = document.getElementById('analysis-result')
      resultPanel?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      resultHeading?.focus({ preventScroll: true })
    })
  }

  const handleAnalyze = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setPreviousText(null)

    if (inputMode === 'paste' && text.trim().length < 40) {
      setError('Paste at least 40 characters so Hunch has enough detail to analyze.')
      return
    }
    if (inputMode === 'link') {
      if (!linkUrl.trim()) {
        setError('Enter one public HTTP or HTTPS listing link.')
        return
      }
      const social = detectSocialPlatform(linkUrl)
      if (social) {
        setError(`${social.name} posts require a login and cannot be read via link. Switch to "Paste text" to analyze this post.`)
        return
      }
      try {
        normalizePublicLinkInput(linkUrl)
      } catch (urlError) {
        setError(urlError instanceof Error ? urlError.message : 'Enter one valid public HTTP or HTTPS URL.')
        return
      }
    }

    analysisAbortRef.current?.abort()
    const controller = new AbortController()
    analysisAbortRef.current = controller

    setActiveReport(null)
    setAnalysisStage(inputMode === 'paste' ? 'scanning' : 'reading-link')
    try {
      if (inputMode === 'paste') {
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
        if (controller.signal.aborted) return
        setAnalysisStage('explaining')
      }
      const nextReport = inputMode === 'paste'
        ? await analyzeListingWithExplanation({ text, sourceType }, { signal: controller.signal })
        : await analyzePublicLink(linkUrl, { signal: controller.signal })
      if (controller.signal.aborted) return
      showReport(nextReport)
    } catch (analysisError) {
      if (controller.signal.aborted) return
      setError(analysisError instanceof Error ? analysisError.message : 'We could not complete this check.')
    } finally {
      if (analysisAbortRef.current === controller) {
        analysisAbortRef.current = null
        setAnalysisStage('idle')
      }
    }
  }

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && canAnalyze) {
      event.preventDefault()
      formRef.current?.requestSubmit()
    }
  }

  const pasteFromClipboard = async () => {
    setError('')
    try {
      if (!navigator.clipboard?.readText) {
        setError('Clipboard paste is unavailable in this browser. Paste directly into the text box.')
        return
      }
      const clip = await navigator.clipboard.readText()
      if (!clip.trim()) {
        setNotice('Your clipboard is empty. Copy an OJT listing first, then paste.')
        return
      }
      setText(clip)
      setPreviousText(null)
      setNotice('Pasted from clipboard. Review and click Analyze post.')
      document.getElementById('listing')?.focus()
    } catch {
      setError('Clipboard access was blocked. Paste directly into the text box with Ctrl+V or Cmd+V.')
    }
  }

  const loadSample = (preset: SamplePreset) => {
    const sample = getFixtureById(preset.fixtureId)
    if (!sample) return
    const sampleText = preset.textOverride ?? sample.text
    const isAlreadySample = samplePresets.some((item) => {
      const fixture = getFixtureById(item.fixtureId)
      const presetText = item.textOverride ?? fixture?.text ?? ''
      return text.trim() === presetText.trim()
    })
    if (text.trim() && !isAlreadySample) {
      setPreviousText(text)
    } else if (!text.trim()) {
      setPreviousText(null)
    }
    setInputMode('paste')
    setText(sampleText)
    setSourceType(pasteSourceType(sample.sourceType))
    setActiveReport(null)
    setError('')
    setIsSampleMenuOpen(false)
    setNotice(`Loaded a ${preset.tierLabel.toLowerCase()} sample (${preset.title.toLowerCase()}).`)
  }

  const handleEditActiveReport = () => {
    if (!activeReport) return
    setInputMode('paste')
    setText(activeReport.originalText)
    setPreviousText(null)
    setSourceType(pasteSourceType(activeReport.sourceType))
    setError('')
    setNotice('Loaded listing text into the editor. Add a recruiter follow-up or update details, then click Analyze post.')
    window.requestAnimationFrame(() => {
      const textarea = document.getElementById('listing') as HTMLTextAreaElement | null
      textarea?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      textarea?.focus({ preventScroll: true })
      textarea?.setSelectionRange(activeReport.originalText.length, activeReport.originalText.length)
    })
  }

  const restorePreviousText = () => {
    if (previousText === null) return
    setText(previousText)
    setPreviousText(null)
    setNotice('Restored your previous listing text.')
  }

  const resetInput = () => {
    setText('')
    setPreviousText(null)
    setLinkUrl('')
    setActiveReport(null)
    setError('')
    setNotice('')
  }

  const clearInput = () => {
    const hasInput = inputMode === 'paste' ? Boolean(text) : Boolean(linkUrl)
    if (hasInput || activeReport) {
      setIsClearDialogOpen(true)
      return
    }
    resetInput()
  }

  const jumpToResult = () => {
    if (!activeReport) return
    document.getElementById('analysis-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    document.getElementById(`report-${activeReport.id}`)?.focus({ preventScroll: true })
  }

  const characterCount = text.length
  const canAnalyze = (inputMode === 'paste' ? text.trim().length >= 40 : Boolean(linkUrl.trim()) && !detectedSocial) && !isAnalyzing
  const loadingCopy = analysisStage === 'idle' ? null : analysisStageCopy[analysisStage]
  const isCurrentReportSaved = activeReport ? savedReports.some((report) => report.id === activeReport.id) : false
  const handleSave = async () => {
    if (!activeReport || isSaving) return
    if (isSupabaseConfigured && !user) {
      navigate('/auth/sign-in')
      return
    }
    setIsSaving(true)
    setError('')
    try {
      const result = await saveReport(activeReport)
      if (result.error) setError(result.error)
      else setNotice(isSupabaseConfigured ? 'Report saved privately to your account.' : 'Report saved to this browser session.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <h1>Check an OJT or internship listing.</h1>
          <p className="page-intro">Paste a job post or public link to inspect warning signs, missing details, and safer next steps before applying.</p>
        </div>
      </section>

      {notice && (
        <div className="notice notice-success" role="status" aria-live="polite">
          <Icon icon="ph:check-bold" width={16} height={16} aria-hidden="true" />
          <span className="notice-text">{notice}</span>
          {previousText !== null && (
            <button className="button button-secondary button-compact notice-action" type="button" onClick={restorePreviousText}>
              Undo sample
            </button>
          )}
        </div>
      )}

      <section className="analyzer-layout">
        <form ref={formRef} className="panel analyzer-panel" onSubmit={handleAnalyze} aria-busy={isAnalyzing}>
          <div className="panel-heading">
            <h2>{inputMode === 'paste' ? 'Paste the listing' : 'Analyze a public link'}</h2>
            <div className="input-mode-toggle" role="group" aria-label="Choose listing input method">
              <button className={inputMode === 'paste' ? 'is-active' : ''} type="button" aria-pressed={inputMode === 'paste'} onClick={() => switchMode('paste')} disabled={isAnalyzing}>Paste text</button>
              <button className={inputMode === 'link' ? 'is-active' : ''} type="button" aria-pressed={inputMode === 'link'} onClick={() => switchMode('link')} disabled={isAnalyzing}><Icon icon="ph:link-simple" width={15} height={15} aria-hidden="true" />Public link</button>
            </div>
          </div>

          {inputMode === 'paste' ? <>
            <div className="field-label-row">
              <label className="field-label" htmlFor="listing">Listing or recruiter message</label>
              <div className="field-inline-actions">
                <button className="inline-action-btn" type="button" onClick={() => void pasteFromClipboard()} disabled={isAnalyzing}>Paste</button>
                <div className="sample-picker" ref={samplePickerRef}>
                  <button
                    className={`inline-action-btn${isSampleMenuOpen ? ' is-open' : ''}`}
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={isSampleMenuOpen}
                    aria-controls="sample-picker-menu"
                    onClick={() => setIsSampleMenuOpen((open) => !open)}
                    disabled={isAnalyzing}
                  >
                    <Icon icon="ph:file-text" width={14} height={14} aria-hidden="true" />
                    <span>Try a sample</span>
                    <Icon icon={isSampleMenuOpen ? 'ph:caret-up' : 'ph:caret-down'} width={12} height={12} aria-hidden="true" />
                  </button>
                  {isSampleMenuOpen && (
                    <div id="sample-picker-menu" className="sample-menu" role="menu" aria-label="Choose a sample listing">
                      {samplePresets.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          role="menuitem"
                          className="sample-menu-item"
                          onClick={() => loadSample(preset)}
                        >
                          <span className="sample-menu-header">
                            <strong>{preset.title}</strong>
                            <span className={`risk-pill risk-pill-${preset.tier}`}>{preset.tierLabel}</span>
                          </span>
                          <small>{preset.subtitle}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <textarea
              id="listing"
              value={text}
              onChange={(event) => { setText(event.target.value); if (previousText !== null) setPreviousText(null) }}
              onKeyDown={handleTextareaKeyDown}
              placeholder="Paste the OJT listing, recruiter message, or forwarded post here."
              aria-describedby="listing-help listing-count"
              aria-invalid={Boolean(error && inputMode === 'paste')}
              disabled={isAnalyzing}
            />
            <div className="field-meta">
              <span id="listing-help">Minimum 40 characters · Ctrl/Cmd+Enter to check</span>
              <span id="listing-count" className="tabular-nums">{characterCount} characters</span>
            </div>
            {text.length > 0 && text.trim().length < 40 && <p className="field-warning"><Icon icon="ph:warning-circle" width={15} height={15} aria-hidden="true" />Paste {40 - text.trim().length} more characters to continue.</p>}
            {text.trim().length > MAX_AI_LISTING_LENGTH && <p className="field-warning"><Icon icon="ph:warning-circle" width={15} height={15} aria-hidden="true" />Long listing (over 12,000 characters): built-in rules will check the full text without AI wording support.</p>}
            <div className="source-field-row">
              <label className="field-label" htmlFor="source">Where did you find it? <span className="field-optional">(optional)</span></label>
              <select id="source" value={sourceType} onChange={(event) => setSourceType(event.target.value as SourceType)} disabled={isAnalyzing}>
                {sourceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
          </> : <>
            <label className="field-label" htmlFor="public-link">Public listing URL</label>
            <input id="public-link" type="text" value={linkUrl} onChange={(event) => { setLinkUrl(event.target.value); if (error) setError('') }} placeholder="https://example.com/internship" autoComplete="url" inputMode="url" aria-describedby="public-link-help" aria-invalid={Boolean(error && inputMode === 'link')} disabled={isAnalyzing} />
            <p className="field-help" id="public-link-help">Works with public web pages. Posts behind a login (like Facebook or LinkedIn) should be copied and checked in Paste text mode.</p>
            {detectedSocial && (
              <div className="social-link-banner" role="status">
                <div className="social-link-banner-text">
                  <strong className="social-link-banner-title">{detectedSocial.name} links require a login</strong>
                  <span>{detectedSocial.name} blocks direct link reading. Copy the post text and use <span className="social-link-target"><strong>Paste text</strong> instead.</span></span>
                </div>
                <button
                  className="button button-secondary button-compact"
                  type="button"
                  onClick={() => switchToPaste(detectedSocial.sourceType, detectedSocial.name)}
                >
                  Switch to Paste text
                </button>
              </div>
            )}
          </>}

          {error && (
            <div className="inline-error-row">
              <p className="inline-error" role="alert"><Icon icon="ph:warning-circle" width={16} height={16} aria-hidden="true" />{error}</p>
              {inputMode === 'link' && (
                <button
                  className="button button-secondary button-compact"
                  type="button"
                  onClick={() => switchToPaste(detectedSocial?.sourceType ?? 'facebook', detectedSocial?.name)}
                >
                  Switch to Paste text
                </button>
              )}
            </div>
          )}

          <div className="button-row">
            <button className="button button-primary" type="submit" disabled={!canAnalyze}>{isAnalyzing ? <Icon icon="ph:circle-notch" width={16} height={16} className="spin" aria-hidden="true" /> : <Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" />}{isAnalyzing ? 'Checking...' : inputMode === 'paste' ? 'Analyze post' : 'Analyze link'}</button>
            <button className="button button-secondary" type="button" onClick={clearInput} disabled={isAnalyzing || (!(inputMode === 'paste' ? text : linkUrl) && !activeReport)}><Icon icon="ph:arrow-counter-clockwise" width={16} height={16} aria-hidden="true" />Clear</button>
          </div>
          {loadingCopy && <div className="analysis-progress" role="status" aria-live="polite">
            <div className="analysis-progress-heading"><span className="analysis-progress-icon"><Icon icon="ph:circle-notch" width={16} height={16} className="spin" aria-hidden="true" /></span><span><strong>{loadingCopy.label}</strong><small>{loadingCopy.detail}</small></span></div>
            <div className="analysis-progress-track" aria-hidden="true"><span className={analysisStage === 'explaining' ? 'is-explaining' : ''} /></div>
          </div>}
          <p className="privacy-note"><Icon icon="ph:lock-simple" width={15} height={15} aria-hidden="true" /><span><strong>Private by default:</strong> Hunch flags warning signals, not definite scams, and never saves pasted text unless you choose Save.</span></p>
        </form>

        <aside className="panel checks-panel" aria-label="What Hunch checks">
          <h2>What Hunch checks</h2>
          <p className="muted-copy checks-intro">Deterministic rules scan your listing for common student OJT red flags and highlight the exact phrases found.</p>
          <ul className="signal-list">{['Upfront payment or training fees', 'Personal or mismatched recruiter emails', 'Vague company or role details', 'Urgency pressure and chat-only hiring', 'Early requests for IDs or bank details'].map((item) => <li key={item}><Icon icon="ph:check-bold" width={15} height={15} aria-hidden="true" />{item}</li>)}</ul>
          <div className="checks-footer">
            {activeReport ? (
              <div className="checks-ready-row">
                <span><strong>Result ready below</strong><small>Score, highlighted phrases, and verification steps.</small></span>
                <button className="button button-secondary button-compact" type="button" onClick={jumpToResult}>Jump to result</button>
              </div>
            ) : (
              <p className="muted-copy">Your annotated report, risk score, and before-applying checklist will appear below after checking.</p>
            )}
          </div>
        </aside>
      </section>

      {activeReport && <AnalysisReportView key={activeReport.id} id="analysis-result" report={activeReport} onToggleChecklist={(checklistId) => toggleChecklistItem(activeReport.id, checklistId)} onEditAndRecheck={handleEditActiveReport} onSave={() => void handleSave()} isSaved={isCurrentReportSaved} isSaving={isSaving} />}
      <ConfirmDialog open={isClearDialogOpen} title="Clear this listing?" description="This will remove the current listing and its unsaved analysis from this session." confirmLabel="Clear listing" danger onCancel={() => setIsClearDialogOpen(false)} onConfirm={() => { setIsClearDialogOpen(false); resetInput() }} />
    </div>
  )
}
