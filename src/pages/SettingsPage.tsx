import { Icon } from '@iconify/react'
import { Link } from 'react-router-dom'
import { SupportPage } from '../components/support/SupportPage'
import { useAppState } from '../app/stateContext'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { useState } from 'react'

export function SettingsPage() {
  const { savedReports, deleteAllReports, signOut, user, isSupabaseConfigured } = useAppState()
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const location = isSupabaseConfigured && user ? 'from your private account' : 'from this browser session'
  const clearReports = () => {
    setIsDeleteDialogOpen(true)
  }
  const confirmClearReports = async () => {
    setIsDeleteDialogOpen(false)
    setIsBusy(true)
    const result = await deleteAllReports()
    setIsBusy(false)
    setNotice(result.error
      ? { type: 'error', text: result.error }
      : { type: 'success', text: `All saved reports were removed ${location}.` })
  }
  const handleSignOut = async () => {
    setIsBusy(true)
    const result = await signOut()
    setIsBusy(false)
    setNotice(result.error
      ? { type: 'error', text: result.error }
      : { type: 'success', text: 'You are signed out. Private saved data is no longer active in this session, but an unsaved current report stays available.' })
  }
  return <>
    <SupportPage title="Account and privacy" description="Control what Hunch keeps in this browser session and how you return to your saved checks.">
      <section className="settings-stack">
        <div className="panel settings-row">
          <div className="settings-icon"><Icon icon="ph:gear-six-duotone" width={22} height={22} aria-hidden="true" /></div>
          <div>
            <h2>{user ? 'Signed in' : isSupabaseConfigured ? 'Anonymous session' : 'Local browser session'}</h2>
            <p className="muted-copy">
              {user?.email ?? (isSupabaseConfigured
                ? 'You can analyze without an account. Sign in only when you want to save private reports.'
                : 'Account sign-in is not enabled here. Saved reports stay privately in this browser session.')}
            </p>
          </div>
          {user ? (
            <button className="button button-secondary" type="button" onClick={() => void handleSignOut()} disabled={isBusy}>Sign out</button>
          ) : isSupabaseConfigured ? (
            <Link className="button button-secondary" to="/auth/sign-in">Sign in</Link>
          ) : (
            <span className="privacy-badge">No account needed</span>
          )}
        </div>
        <div className="panel settings-row">
          <div className="settings-icon"><Icon icon="ph:lock-simple-duotone" width={22} height={22} aria-hidden="true" /></div>
          <div>
            <h2>Privacy notice</h2>
            <p className="muted-copy">Submitted text and public-link extracts stay in the active browser flow. Hunch saves report text and source links only when you explicitly save a report.</p>
          </div>
          <span className="privacy-badge">Explicit save only</span>
        </div>
        <div className="panel settings-row settings-danger">
          <div className="settings-icon settings-icon-danger"><Icon icon="ph:trash-duotone" width={22} height={22} aria-hidden="true" /></div>
          <div>
            <h2>Delete saved data</h2>
            <p className="muted-copy">{savedReports.length} saved report{savedReports.length === 1 ? '' : 's'} {isSupabaseConfigured && user ? 'in your account' : 'in this session'}. Deleting saved reports does not delete an unsaved active analysis.</p>
          </div>
          <button className="button button-danger-outline" type="button" onClick={clearReports} disabled={isBusy || savedReports.length === 0}>Delete all</button>
        </div>
        {notice && (
          <div className={`notice ${notice.type === 'success' ? 'notice-success' : 'notice-error'}`} role={notice.type === 'error' ? 'alert' : 'status'} aria-live={notice.type === 'error' ? 'assertive' : 'polite'}>
            <Icon icon={notice.type === 'error' ? 'ph:warning-circle' : 'ph:check-bold'} width={16} height={16} aria-hidden="true" />
            {notice.text}
          </div>
        )}
      </section>
    </SupportPage>
    <ConfirmDialog open={isDeleteDialogOpen} title="Delete all saved reports?" description={`This will permanently remove all saved reports ${location}. This cannot be undone.`} confirmLabel="Delete all" danger onCancel={() => setIsDeleteDialogOpen(false)} onConfirm={() => void confirmClearReports()} />
  </>
}
