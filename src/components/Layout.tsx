import { Link, NavLink, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useWorkspace } from '../lib/workspace.tsx'
import { cx } from '../lib/format.ts'
import {
  CloudIcon,
  HistoryIcon,
  HomeIcon,
  PlusIcon,
  ReceiptIcon,
} from './Icons.tsx'

function navClass({ isActive }: { isActive: boolean }): string {
  return cx('nav-link', isActive && 'is-active')
}

export function Layout({ children }: { children: ReactNode }) {
  const { mode, cloudUser, cloudTeam, cloudChecked, setMode, amplifyAvailable } = useWorkspace()
  const location = useLocation()

  const cloudGated = mode === 'amplify' && location.pathname !== '/cloud'
  const cloudReady = Boolean(cloudUser && cloudTeam)

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand" aria-label="Neogim — home">
            <span className="brand-mark" aria-hidden="true">
              <ReceiptIcon size={20} />
            </span>
            <span className="brand-text">
              <span className="brand-name">Neogim</span>
              <span className="brand-ko">넘김</span>
            </span>
          </Link>

          <nav className="nav-desktop" aria-label="Main">
            <NavLink to="/" end className={navClass}>
              Dashboard
            </NavLink>
            <NavLink to="/history" className={navClass}>
              History
            </NavLink>
            <NavLink to="/cloud" className={navClass}>
              Cloud
              {mode === 'amplify' && <span className="nav-live-dot" title="Cloud workspace active" />}
            </NavLink>
            <Link to="/new" className="btn btn-paper btn-sm nav-cta">
              <PlusIcon size={16} /> New handover
            </Link>
          </nav>

          <span className={cx('mode-pill', mode === 'amplify' ? 'mode-pill-cloud' : 'mode-pill-sandbox')}>
            {mode === 'amplify' ? 'Cloud · Team' : 'Sandbox · Demo'}
          </span>
        </div>
      </header>

      <main id="main" className="main">
        {cloudGated && !cloudReady ? (
          <CloudGate
            checking={!cloudChecked}
            amplifyAvailable={amplifyAvailable}
            onSandbox={() => setMode('sandbox')}
          />
        ) : (
          children
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <p>
            <strong>Neogim (넘김)</strong> — A handover is not a message. It’s a receipt.
          </p>
          <p className="footer-fine">
            Demo data is fictional. No real guest, employee, or company information.{' '}
            <span className="footer-sep">·</span> MIT License{' '}
            <span className="footer-sep">·</span> Built for the AWS Amplify Your Ideas Competition
          </p>
        </div>
      </footer>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        <NavLink to="/" end className={({ isActive }) => cx('bottom-link', isActive && 'is-active')}>
          <HomeIcon size={20} />
          <span>Home</span>
        </NavLink>
        <NavLink to="/history" className={({ isActive }) => cx('bottom-link', isActive && 'is-active')}>
          <HistoryIcon size={20} />
          <span>History</span>
        </NavLink>
        <NavLink to="/new" className={({ isActive }) => cx('bottom-link', isActive && 'is-active')}>
          <span className="bottom-new">
            <PlusIcon size={18} />
          </span>
          <span>New</span>
        </NavLink>
        <NavLink to="/cloud" className={({ isActive }) => cx('bottom-link', isActive && 'is-active')}>
          <CloudIcon size={20} />
          <span>Cloud</span>
        </NavLink>
      </nav>
    </div>
  )
}

function CloudGate({
  checking,
  amplifyAvailable,
  onSandbox,
}: {
  checking: boolean
  amplifyAvailable: boolean
  onSandbox: () => void
}) {
  return (
    <section className="page page-narrow">
      <div className="panel gate-panel">
        <CloudIcon size={28} />
        <h1>Cloud workspace</h1>
        {checking ? (
          <p>Checking your cloud session…</p>
        ) : !amplifyAvailable ? (
          <p>
            The Amplify backend is not configured in this build. Switch back to the Sandbox workspace
            to keep working.
          </p>
        ) : (
          <p>
            You are in the Cloud workspace, but no team is connected yet. Sign in and create or join a
            team to publish handovers that sync through AWS Amplify.
          </p>
        )}
        <div className="gate-actions">
          <Link to="/cloud" className="btn btn-primary">
            Open Cloud setup
          </Link>
          <button type="button" className="btn btn-outline" onClick={onSandbox}>
            Switch to Sandbox
          </button>
        </div>
      </div>
    </section>
  )
}
