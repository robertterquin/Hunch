import { Icon } from '@iconify/react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { Suspense, useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAppState } from './stateContext'
import hunchLogo from '../assets/hunch-logo.svg'

const navigation = [
  { label: 'Analyze', to: '/analyze', icon: 'ph:file-magnifying-glass' },
  { label: 'Saved', to: '/saved', icon: 'ph:shield-check' },
  { label: 'Scam Guide', to: '/guide', icon: 'ph:book-open-text' },
  { label: 'Checklist', to: '/checklist', icon: 'ph:check-square' },
  { label: 'Settings', to: '/settings', icon: 'ph:gear-six' },
]

function titleForPath(pathname: string) {
  if (pathname === '/analyze') return 'Analyze — Hunch'
  if (pathname === '/saved') return 'Saved — Hunch'
  if (pathname.startsWith('/saved/')) return 'Saved Report — Hunch'
  if (pathname === '/compare') return 'Compare — Hunch'
  if (pathname === '/guide' || pathname.startsWith('/guide/')) return 'Scam Guide — Hunch'
  if (pathname === '/checklist') return 'Checklist — Hunch'
  if (pathname === '/settings') return 'Settings — Hunch'
  if (pathname.startsWith('/auth/')) return 'Account — Hunch'
  return 'Page Not Found — Hunch'
}

export function AppShell() {
  const { user, isAuthLoading } = useAppState()
  const location = useLocation()
  useEffect(() => {
    document.title = titleForPath(location.pathname)
  }, [location.pathname])
  const displayName = typeof user?.user_metadata?.display_name === 'string' ? user.user_metadata.display_name.trim() : ''
  const firstName = displayName.split(/\s+/)[0]
  const accountInitial = (firstName?.[0] ?? user?.email?.[0] ?? 'U').toUpperCase()
  const accountName = displayName || user?.email?.split('@')[0] || 'Sign in'

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="topbar">
        <Link className="brand" to="/analyze" aria-label="Hunch Analyze">
          <img className="brand-logo" src={hunchLogo} alt="Hunch" />
        </Link>

        <nav className="desktop-nav" aria-label="Primary navigation">
          {navigation.map(({ label, to, icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              <span className="nav-icon"><Icon icon={icon} width="16" height="16" aria-hidden="true" /></span>
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="topbar-actions">
          <Link className="account-link" to={user ? '/settings' : '/auth/sign-in'} aria-label={user ? 'Open account settings' : 'Sign in'}>
            {user && <span className="account-avatar" aria-hidden="true">{accountInitial}</span>}
            <span className="account-name">{isAuthLoading ? 'Checking...' : accountName}</span>
          </Link>
        </div>
      </header>

      <main className="app-main" id="main-content" tabIndex={-1}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            className="route-frame"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Loading this page...</div>}>
              <Outlet />
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navigation.map(({ label, to, icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => `mobile-nav-link${isActive ? ' active' : ''}`}
          >
            <Icon icon={icon} width="18" height="18" aria-hidden="true" />
            <span>{label === 'Scam Guide' ? 'Guide' : label}</span>
          </NavLink>
        ))}
      </nav>
      </div>
    </MotionConfig>
  )
}
