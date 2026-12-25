import { Icon } from '@iconify/react'
import { Link, useParams } from 'react-router-dom'
import { SupportPage } from '../components/support/SupportPage'
import { useAuthForm } from '../hooks/useAuthForm'

function AuthFormView() {
  const { activeReport, user, isSupabaseConfigured, displayName, setDisplayName, email, setEmail, password, setPassword, confirmPassword, setConfirmPassword, error, message, isSubmitting, authMode, isRecovery, title, submit, submitLabel, showSignedIn } = useAuthForm()
  if (!isSupabaseConfigured) {
    return (
      <SupportPage className="auth-page" eyebrow="Account" title="Local session mode" description="Account sign-in is not configured in this environment. Reports can still be analyzed and saved locally in this browser session.">
        <section className="panel auth-panel">
          <div className="auth-heading">
            <div className="settings-icon"><Icon icon="ph:lock-simple-duotone" width={22} height={22} aria-hidden="true" /></div>
            <div>
              <strong>No account required right now</strong>
              <p className="muted-copy">Saved reports stay in this browser session until you clear them in Settings.</p>
            </div>
          </div>
          <div className="auth-success">
            <h2>Ready to check listings</h2>
            <p>You can save reports, compare listings, and track checklists without signing in.</p>
            <Link className="button button-primary" to={activeReport ? '/analyze' : '/saved'}>
              {activeReport ? 'Return to Analyze' : 'Open Saved'} <Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" />
            </Link>
          </div>
          <Link className="text-link" to="/analyze"><Icon icon="ph:arrow-left" width={14} height={14} aria-hidden="true" />Return to Analyze</Link>
        </section>
      </SupportPage>
    )
  }
  return <SupportPage className="auth-page" eyebrow="Account" title={title} description={activeReport ? 'Your current report will stay available while you sign in. After authentication, it can be saved privately.' : 'Create a private account to save and revisit your reports.'}><section className="panel auth-panel"><div className="auth-heading"><div className="settings-icon"><Icon icon="ph:lock-simple-duotone" width={22} height={22} aria-hidden="true" /></div><div><strong>{activeReport ? 'Your report is preserved' : 'Private reports, when you are ready'}</strong><p className="muted-copy">No report is saved until you choose to continue.</p></div></div>{showSignedIn ? <div className="auth-success"><Icon icon="ph:check-bold" width={22} height={22} aria-hidden="true" /><h2>You are signed in.</h2><p>{user?.email ?? 'Your account'} can now access private reports.</p>{error && <p className="inline-error" role="alert"><Icon icon="ph:warning-circle" width={16} height={16} aria-hidden="true" />{error}</p>}<Link className="button button-primary" to={activeReport ? '/analyze' : '/saved'}>{activeReport ? 'Return to Analyze' : 'Open Saved'} <Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" /></Link></div> : <form className="auth-form" onSubmit={(event) => { event.preventDefault(); void submit() }}>{authMode === 'sign-up' && <><label className="field-label" htmlFor="display-name">Full name</label><input id="display-name" type="text" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Juan dela Cruz" autoComplete="name" maxLength={100} aria-invalid={Boolean(error)} /></>}{!isRecovery && <><label className="field-label" htmlFor="email">Email address</label><input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" aria-invalid={Boolean(error)} /></>}{authMode !== 'reset' || isRecovery ? <><label className="field-label" htmlFor="password">{isRecovery ? 'New password' : 'Password'}</label><input id="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={isRecovery || authMode === 'sign-up' ? 'new-password' : 'current-password'} aria-invalid={Boolean(error)} />{(authMode === 'sign-up' || isRecovery) && <><label className="field-label" htmlFor="confirm-password">Confirm password</label><input id="confirm-password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" aria-invalid={Boolean(error)} /></>}</> : null}{error && <p className="inline-error" role="alert"><Icon icon="ph:warning-circle" width={16} height={16} aria-hidden="true" />{error}</p>}{message && <div className="notice notice-success" role="status"><Icon icon="ph:check-bold" width={16} height={16} aria-hidden="true" />{message}</div>}<button className="button button-primary" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Please wait...' : submitLabel} <Icon icon="ph:arrow-right" width={16} height={16} aria-hidden="true" /></button>{authMode === 'sign-in' && <div className="auth-links"><Link className="text-link" to="/auth/reset">Forgot password?</Link><Link className="text-link" to="/auth/sign-up">Create an account</Link></div>}{authMode === 'sign-up' && <p className="muted-copy">Already have an account? <Link className="text-link" to="/auth/sign-in">Sign in</Link></p>}{authMode === 'reset' && <p className="muted-copy">{isRecovery ? 'Use at least 8 characters for your new password.' : 'We will email a secure link to choose a new password.'}</p>}</form>}<Link className="text-link" to="/analyze"><Icon icon="ph:arrow-left" width={14} height={14} aria-hidden="true" />Return to Analyze</Link></section></SupportPage>
}

export function AuthPage() {
  const { mode = 'sign-in' } = useParams()
  return <AuthFormView key={mode} />
}
