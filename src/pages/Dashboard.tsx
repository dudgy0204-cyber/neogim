import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { HandoverBundle } from '../types.ts'
import { useWorkspace } from '../lib/workspace.tsx'
import { useToast } from '../components/Toast.tsx'
import { computeGuard } from '../lib/guard.ts'
import { describeError } from '../lib/amplifyAdapter.ts'
import { HandoverCard } from '../components/HandoverCard.tsx'
import { EmptyState, ErrorBanner, LoadingBlock } from '../components/ui.tsx'
import { AlertIcon, ArrowRightIcon, CheckIcon, LockIcon, PlusIcon, ReceiptIcon } from '../components/Icons.tsx'
import { formatDateTime, formatShiftDate } from '../lib/format.ts'

export function Dashboard() {
  const { adapter, version, resetSandbox, mode } = useWorkspace()
  const { notify } = useToast()
  const [bundles, setBundles] = useState<HandoverBundle[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    let cancelled = false
    setError(null)
    adapter
      .listBundles()
      .then((data) => {
        if (!cancelled) setBundles(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setBundles([])
          setError(describeError(err))
        }
      })
    return () => {
      cancelled = true
    }
  }, [adapter, version, reloadKey])

  const stats = useMemo(() => {
    const list = bundles ?? []
    const open = list.filter((b) => b.handover.status === 'open')
    const closed = list.filter((b) => b.handover.status === 'closed')
    const pendingCritical = open.reduce((sum, b) => sum + computeGuard(b.handover, b.items).criticalPending, 0)
    const signed = list.reduce((sum, b) => sum + b.items.filter((i) => i.acknowledgedAt !== null).length, 0)
    return { open, closed, pendingCritical, signed }
  }, [bundles])

  const hasDemo = useMemo(
    () => (bundles ?? []).some((b) => b.handover.isDemo),
    [bundles],
  )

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
    <div className="page">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Shift handover receipts · {mode === 'amplify' ? 'Cloud workspace' : 'Sandbox demo'}</p>
          <h1>
            A handover is not a message.
            <br />
            <em>It’s a receipt.</em>
          </h1>
          <p className="hero-sub">
            Neogim turns the end of a shift into a signed checklist. Every critical item must be
            acknowledged by the incoming shift before a shift can close — so nothing said at 6 a.m.
            disappears by noon.
          </p>
          <div className="hero-actions">
            <Link to="/new" className="btn btn-primary">
              <PlusIcon size={18} /> New handover
            </Link>
            <a href="#open-handovers" className="btn btn-ghost">
              Review open handovers <ArrowRightIcon size={16} />
            </a>
          </div>
        </div>

        <div className="hero-slip" aria-hidden="true">
          <div className="slip-top">
            <ReceiptIcon size={16} /> HANDOVER RECEIPT
          </div>
          <div className="slip-route">
            Night A <span>→</span> Day B
          </div>
          <div className="slip-row">
            <span>Critical items</span>
            <strong>4 / 4 signed</strong>
          </div>
          <div className="slip-row">
            <span>Signed by</span>
            <strong>S. Han</strong>
          </div>
          <div className="slip-lines">
            <i />
            <i />
            <i />
          </div>
          <div className="slip-hash">NG-20261227·4F9A2C</div>
          <div className="slip-stamp">SIGNED</div>
        </div>
      </section>

      {hasDemo && (
        <div className="notice notice-demo">
          <span className="notice-tag">DEMO DATA</span>
          <p>
            Northlight Resort &amp; Convention, its people, and every incident below are fictional —
            no real guest or company information is used.
          </p>
          <button type="button" className="btn btn-outline btn-sm" onClick={onReset} disabled={resetting}>
            {resetting ? 'Restoring…' : 'Reset demo data'}
          </button>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <section className="stat-grid" aria-label="Handover summary">
        <div className="stat-card">
          <span className="stat-label">Open handovers</span>
          <strong className="stat-value">{stats.open.length}</strong>
          <span className="stat-note">awaiting the incoming shift</span>
        </div>
        <div className={`stat-card ${stats.pendingCritical > 0 ? 'stat-alert' : ''}`}>
          <span className="stat-label">Critical items awaiting signature</span>
          <strong className="stat-value">{stats.pendingCritical}</strong>
          <span className="stat-note">
            {stats.pendingCritical > 0 ? 'blocks closing those shifts' : 'nothing blocking a close'}
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Signed acknowledgements</span>
          <strong className="stat-value">{stats.signed}</strong>
          <span className="stat-note">hashed with SHA-256</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Receipts issued</span>
          <strong className="stat-value">{stats.closed.length}</strong>
          <span className="stat-note">closed shifts on record</span>
        </div>
      </section>

      {bundles === null ? (
        <LoadingBlock label="Loading handovers…" />
      ) : (
        <>
          <section id="open-handovers" className="section" aria-labelledby="open-heading">
            <div className="section-head">
              <div>
                <h2 id="open-heading">Needs acknowledgment</h2>
                <p className="section-sub">
                  A shift can only close when every <strong>critical</strong> item has a signature.
                  Normal items are informational and never block closing.
                </p>
              </div>
            </div>
            {stats.open.length === 0 ? (
              <EmptyState
                title="No open handovers"
                body="When your shift ends, write the checklist the next shift has to sign."
                action={
                  <Link to="/new" className="btn btn-primary">
                    <PlusIcon size={16} /> New handover
                  </Link>
                }
              />
            ) : (
              <div className="card-grid">
                {stats.open.map((b) => (
                  <HandoverCard key={b.handover.id} bundle={b} />
                ))}
              </div>
            )}
          </section>

          <section className="section" aria-labelledby="receipts-heading">
            <div className="section-head">
              <div>
                <h2 id="receipts-heading">Recent receipts</h2>
                <p className="section-sub">Closed handovers with a verifiable SHA-256 receipt.</p>
              </div>
              <Link to="/history" className="btn btn-ghost btn-sm">
                Full history <ArrowRightIcon size={14} />
              </Link>
            </div>
            {stats.closed.length === 0 ? (
              <EmptyState
                title="No receipts yet"
                body="Close a handover after its critical items are signed and its receipt will appear here."
              />
            ) : (
              <ul className="receipt-list">
                {stats.closed.slice(0, 4).map(({ handover, receipt, items }) => {
                  const guard = computeGuard(handover, items)
                  return (
                    <li key={handover.id} className="receipt-row">
                      <span className="receipt-row-icon" aria-hidden="true">
                        <CheckIcon size={16} />
                      </span>
                      <div className="receipt-row-main">
                        <p className="receipt-row-title">
                          {handover.outgoingShift} → {handover.incomingShift}{' '}
                          <span className="receipt-row-site">· {handover.teamName}</span>
                        </p>
                        <p className="receipt-row-meta">
                          {formatShiftDate(handover.shiftDate)} · {guard.criticalAcked}/{guard.criticalTotal} critical signed
                          {handover.closedAt ? ` · closed ${formatDateTime(handover.closedAt)}` : ''}
                        </p>
                      </div>
                      {receipt && <code className="receipt-number">{receipt.receiptNumber}</code>}
                      <Link
                        to={receipt ? `/receipt/${handover.id}` : `/handover/${handover.id}`}
                        className="btn btn-outline btn-sm"
                      >
                        View receipt
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {stats.open.length > 0 && stats.pendingCritical > 0 && (
            <div className="callout">
              <LockIcon size={18} />
              <p>
                <strong>Why closing is blocked:</strong> {stats.pendingCritical} critical{' '}
                {stats.pendingCritical === 1 ? 'item is' : 'items are'} still unsigned. Open a
                handover, switch to the incoming shift, and acknowledge each critical item to issue
                its receipt.
              </p>
              <span className="callout-icon" aria-hidden="true">
                <AlertIcon size={16} />
              </span>
            </div>
          )}
        </>
      )}
    </div>
  )
}
