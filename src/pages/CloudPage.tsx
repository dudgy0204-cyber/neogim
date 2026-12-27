import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useWorkspace } from '../lib/workspace.tsx'
import { useToast } from '../components/Toast.tsx'
import { cloudAuth, describeError } from '../lib/amplifyAdapter.ts'
import { cx } from '../lib/format.ts'
import { ErrorBanner, LoadingBlock } from '../components/ui.tsx'
import { AlertIcon, CheckIcon, CloudIcon, CopyIcon } from '../components/Icons.tsx'

export function CloudPage() {
  const {
    mode,
    amplifyAvailable,
    setMode,
    cloudUser,
    cloudTeam,
    cloudChecked,
    refreshCloud,
    resetSandbox,
  } = useWorkspace()
  const { notify } = useToast()
  const navigate = useNavigate()

  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  const [teamMode, setTeamMode] = useState<'create' | 'join'>('create')
  const [teamName, setTeamName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [teamBusy, setTeamBusy] = useState(false)
  const [teamError, setTeamError] = useState<string | null>(null)

  const [resetting, setResetting] = useState(false)

  async function onAuthSubmit(e: FormEvent) {
    e.preventDefault()
    setAuthError(null)
    if (!email.trim() || !password) {
      setAuthError('Email and password are required.')
      return
    }
    if (authTab === 'signup') {
      if (!name.trim()) {
        setAuthError('Add your display name.')
        return
      }
      if (password.length < 8) {
        setAuthError('Use at least 8 characters for the password.')
        return
      }
    }
    setAuthBusy(true)
    try {
      if (authTab === 'signup') {
        await cloudAuth.signUp(email.trim(), password, name.trim())
        notify('Account created and signed in.', 'success')
      } else {
        await cloudAuth.signIn(email.trim(), password)
        notify('Signed in.', 'success')
      }
      await refreshCloud()
      setPassword('')
    } catch (err) {
      setAuthError(describeError(err))
    } finally {
      setAuthBusy(false)
    }
  }

  async function onCreateTeam(e: FormEvent) {
    e.preventDefault()
    setTeamError(null)
    if (!teamName.trim() || !displayName.trim()) {
      setTeamError('Team name and your display name are required.')
      return
    }
    setTeamBusy(true)
    try {
      await cloudAuth.createTeam(teamName.trim(), displayName.trim())
      await refreshCloud()
      notify('Team created. Share the join code with your shift team.', 'success')
      setTeamName('')
    } catch (err) {
      setTeamError(describeError(err))
    } finally {
      setTeamBusy(false)
    }
  }

  async function onJoinTeam(e: FormEvent) {
    e.preventDefault()
    setTeamError(null)
    const code = joinCode.trim().toUpperCase()
    if (code.length !== 6 || !displayName.trim()) {
      setTeamError('Enter the 6-character join code and your display name.')
      return
    }
    setTeamBusy(true)
    try {
      await cloudAuth.joinTeam(code, displayName.trim())
      await refreshCloud()
      notify('Joined the team.', 'success')
      setJoinCode('')
    } catch (err) {
      setTeamError(describeError(err))
    } finally {
      setTeamBusy(false)
    }
  }

  async function onSignOut() {
    try {
      await cloudAuth.signOut()
    } catch {
      // sign-out errors are non-fatal for the local UI state
    }
    await refreshCloud()
    setMode('sandbox')
    notify('Signed out. Back to the Sandbox workspace.', 'info')
  }

  async function copyCode() {
    if (!cloudTeam) return
    try {
      await navigator.clipboard.writeText(cloudTeam.joinCode)
      notify('Join code copied.', 'success')
    } catch {
      notify('Copy failed — select the code manually.', 'warning')
    }
  }

  async function onReset() {
    setResetting(true)
    try {
      await resetSandbox()
      notify('Demo data restored.', 'info')
    } catch (err) {
      notify(describeError(err), 'error')
    } finally {
      setResetting(false)
    }
  }

  return (
    <div className="page page-mid">
      <header className="page-head">
        <p className="eyebrow">Workspace</p>
        <h1>Cloud workspace</h1>
        <p className="page-sub">
          Neogim runs first in your browser (Sandbox). Sign in to sync your shift team through the
          AWS Amplify Gen 3 backend — PostgreSQL 17, Better Auth, and team row-level security.
        </p>
      </header>

      <section className="workspace-switch" aria-label="Active workspace">
        <div className={cx('workspace-card', mode === 'sandbox' && 'is-active')}>
          <div className="workspace-card-head">
            <span className="workspace-tag">Sandbox</span>
            {mode === 'sandbox' && <span className="workspace-active">Active</span>}
          </div>
          <p>Fictional demo data stored in this browser only. Works with no account and no network.</p>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setMode('sandbox')
              navigate('/')
            }}
          >
            Use Sandbox
          </button>
        </div>
        <div className={cx('workspace-card', mode === 'amplify' && 'is-active')}>
          <div className="workspace-card-head">
            <span className="workspace-tag">
              <CloudIcon size={15} /> Cloud · Team
            </span>
            {mode === 'amplify' && <span className="workspace-active">Active</span>}
          </div>
          <p>Real handovers for your shift team, stored in the Amplify backend behind row-level security.</p>
          {amplifyAvailable && cloudUser && cloudTeam ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setMode('amplify')
                navigate('/')
              }}
            >
              {mode === 'amplify' ? 'Go to dashboard' : 'Use Cloud workspace'}
            </button>
          ) : (
            <span className="workspace-note">
              {amplifyAvailable ? 'Sign in and connect a team below.' : 'Not configured in this build.'}
            </span>
          )}
        </div>
      </section>

      {!amplifyAvailable ? (
        <section className="panel">
          <h2 className="panel-title">Amplify backend is not configured in this build</h2>
          <p className="panel-text">
            This build runs the Sandbox workspace only. The Cloud adapter is already included; it
            activates as soon as the app is built with the backend URL and publishable key that
            Amplify injects for a connected backend branch.
          </p>
          <ol className="steps">
            <li>
              Run <code>aws amplifygen3 local init --type fullstack</code>, then copy{' '}
              <code>db/schema.sql</code> to <code>migrations/0001_neogim.sql</code>.
            </li>
            <li>
              Deploy a branch: <code>aws amplifygen3 deploy</code> (preview) or{' '}
              <code>aws amplifygen3 deploy --env production</code>.
            </li>
            <li>
              Amplify sets <code>AMPLIFY_BACKEND_URL</code> and{' '}
              <code>AMPLIFY_BACKEND_PUBLISHABLE_KEY</code> at build time;{' '}
              <code>vite.config.ts</code> inlines them (or set <code>VITE_*</code> values in{' '}
              <code>.env.local</code> for local development).
            </li>
          </ol>
          <p className="panel-text">
            Details: <code>docs/deploy-checklist.md</code> and <code>README.md</code>.
          </p>
        </section>
      ) : !cloudChecked ? (
        <LoadingBlock label="Checking your cloud session…" />
      ) : !cloudUser ? (
        <section className="panel auth-panel">
          <div className="auth-tabs" role="tablist" aria-label="Account">
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'signin'}
              className={cx('auth-tab', authTab === 'signin' && 'is-active')}
              onClick={() => {
                setAuthTab('signin')
                setAuthError(null)
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'signup'}
              className={cx('auth-tab', authTab === 'signup' && 'is-active')}
              onClick={() => {
                setAuthTab('signup')
                setAuthError(null)
              }}
            >
              Create account
            </button>
          </div>
          <h2 className="panel-title">{authTab === 'signin' ? 'Sign in to your team' : 'Create your account'}</h2>
          <p className="panel-text">
            Accounts use Better Auth on the Amplify backend (email + password). Anyone with a valid
            email can sign up; rows are still isolated per team by row-level security.
          </p>
          {authError && <ErrorBanner message={authError} />}
          <form className="auth-form" onSubmit={onAuthSubmit} noValidate>
            {authTab === 'signup' && (
              <label className="field">
                <span className="field-label">Your name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  autoComplete="name"
                  placeholder="e.g. S. Han"
                />
              </label>
            )}
            <label className="field">
              <span className="field-label">Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={authTab === 'signup' ? 'new-password' : 'current-password'}
                minLength={8}
                required
              />
              {authTab === 'signup' && <span className="field-hint">At least 8 characters.</span>}
            </label>
            <button type="submit" className="btn btn-primary" disabled={authBusy}>
              {authBusy ? 'Working…' : authTab === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          </form>
        </section>
      ) : !cloudTeam ? (
        <section className="panel">
          <div className="signed-in-row">
            <span>
              Signed in as <strong>{cloudUser.email}</strong>
            </span>
            <button type="button" className="link-btn" onClick={onSignOut}>
              Sign out
            </button>
          </div>
          <h2 className="panel-title">Connect your shift team</h2>
          <p className="panel-text">
            Create a team for your shift leads, or join one with the 6-character code your team lead
            shared.
          </p>
          <div className="team-tabs" role="tablist" aria-label="Team setup">
            <button
              type="button"
              role="tab"
              aria-selected={teamMode === 'create'}
              className={cx('auth-tab', teamMode === 'create' && 'is-active')}
              onClick={() => {
                setTeamMode('create')
                setTeamError(null)
              }}
            >
              Create a team
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={teamMode === 'join'}
              className={cx('auth-tab', teamMode === 'join' && 'is-active')}
              onClick={() => {
                setTeamMode('join')
                setTeamError(null)
              }}
            >
              Join with a code
            </button>
          </div>
          {teamError && <ErrorBanner message={teamError} />}
          {teamMode === 'create' ? (
            <form className="auth-form" onSubmit={onCreateTeam} noValidate>
              <label className="field">
                <span className="field-label">Team name</span>
                <input
                  type="text"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. Vela Wing · Security & Guest Ops"
                />
              </label>
              <label className="field">
                <span className="field-label">Your display name (shown on signatures)</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. S. Han"
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={teamBusy}>
                {teamBusy ? 'Creating…' : 'Create team'}
              </button>
            </form>
          ) : (
            <form className="auth-form" onSubmit={onJoinTeam} noValidate>
              <label className="field">
                <span className="field-label">Join code</span>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  placeholder="ABC123"
                  className="code-input"
                  autoCapitalize="characters"
                />
              </label>
              <label className="field">
                <span className="field-label">Your display name (shown on signatures)</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. J. Park"
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={teamBusy}>
                {teamBusy ? 'Joining…' : 'Join team'}
              </button>
            </form>
          )}
        </section>
      ) : (
        <section className="panel team-panel">
          <div className="signed-in-row">
            <span>
              Signed in as <strong>{cloudUser.email}</strong>
            </span>
            <button type="button" className="link-btn" onClick={onSignOut}>
              Sign out
            </button>
          </div>
          <h2 className="panel-title">
            <CheckIcon size={18} /> {cloudTeam.name}
          </h2>
          <dl className="team-facts">
            <div>
              <dt>Your display name</dt>
              <dd>{cloudTeam.displayName}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>{cloudTeam.role === 'lead' ? 'Team lead' : 'Member'}</dd>
            </div>
            <div>
              <dt>Join code (share with teammates)</dt>
              <dd className="join-code-row">
                <code className="join-code">{cloudTeam.joinCode}</code>
                <button type="button" className="btn btn-outline btn-sm" onClick={copyCode}>
                  <CopyIcon size={14} /> Copy
                </button>
              </dd>
            </div>
          </dl>
          <div className="gate-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setMode('amplify')
                navigate('/')
              }}
            >
              {mode === 'amplify' ? 'Go to dashboard' : 'Use Cloud workspace'}
            </button>
            <Link to="/new" className="btn btn-outline">
              New handover
            </Link>
          </div>
        </section>
      )}

      <section className="panel sandbox-panel">
        <h2 className="panel-title">Sandbox data</h2>
        <p className="panel-text">
          The Sandbox stores everything on this device under <code>neogim.sandbox.v1</code> and is
          preloaded with a fictional 24/7 resort property. Reset it at any time to restore the
          original demo handovers.
        </p>
        <div className="gate-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={onReset} disabled={resetting}>
            {resetting ? 'Restoring…' : 'Reset demo data'}
          </button>
          <span className="muted">
            <AlertIcon size={13} /> Never enter real guest or company data in the Sandbox.
          </span>
        </div>
      </section>
    </div>
  )
}
