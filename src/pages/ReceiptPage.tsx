import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { HandoverBundle } from '../types.ts'
import { useWorkspace } from '../lib/workspace.tsx'
import { useToast } from '../components/Toast.tsx'
import { describeError } from '../lib/amplifyAdapter.ts'
import {
  groupHash,
  receiptMarkdown,
  shortHash,
  verifyReceipt,
  type ReceiptVerification,
} from '../lib/receipt.ts'
import { categoryMeta } from '../lib/constants.ts'
import { cx, formatDateTime, formatShiftDate } from '../lib/format.ts'
import { CriticalBadge, ErrorBanner, LoadingBlock, NormalBadge } from '../components/ui.tsx'
import {
  AlertIcon,
  ArrowLeftIcon,
  CloudIcon,
  CopyIcon,
  PinIcon,
  PrinterIcon,
  ReceiptIcon,
  VerifyIcon,
} from '../components/Icons.tsx'

export function ReceiptPage() {
  const { id } = useParams<{ id: string }>()
  const { adapter, version, mode } = useWorkspace()
  const { notify } = useToast()
  const [bundle, setBundle] = useState<HandoverBundle | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [verification, setVerification] = useState<ReceiptVerification | null>(null)
  const [verifying, setVerifying] = useState(false)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    setLoading(true)
    setError(null)
    adapter
      .getBundle(id)
      .then((data) => {
        if (cancelled) return
        setBundle(data)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        setError(describeError(err))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [adapter, id, version, reloadKey])

  useEffect(() => {
    if (!bundle || !bundle.receipt) {
      setVerification(null)
      return
    }
    let cancelled = false
    setVerifying(true)
    verifyReceipt(bundle.handover, bundle.items, bundle.receipt)
      .then((result) => {
        if (!cancelled) {
          setVerification(result)
          setVerifying(false)
        }
      })
      .catch(() => {
        if (!cancelled) setVerifying(false)
      })
    return () => {
      cancelled = true
    }
  }, [bundle])

  const sortedItems = useMemo(
    () =>
      bundle
        ? [...bundle.items].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        : [],
    [bundle],
  )

  async function copyMarkdown() {
    if (!bundle || !bundle.receipt) return
    const md = receiptMarkdown(bundle.handover, bundle.items, bundle.receipt)
    try {
      await navigator.clipboard.writeText(md)
      notify('Receipt copied as Markdown.', 'success')
    } catch {
      notify('Clipboard is unavailable in this browser. Use Print / Save PDF instead.', 'warning')
    }
  }

  if (loading) {
    return (
      <div className="page page-mid">
        <LoadingBlock label="Loading receipt…" />
      </div>
    )
  }
  if (error) {
    return (
      <div className="page page-mid">
        <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      </div>
    )
  }
  if (!bundle) {
    return (
      <div className="page page-mid">
        <div className="panel gate-panel">
          <h1>Receipt not found</h1>
          <p>This handover does not exist in the current workspace.</p>
          <Link to="/" className="btn btn-primary">
            Back to dashboard
          </Link>
        </div>
      </div>
    )
  }

  const { handover, receipt, items } = bundle
  if (!receipt) {
    return (
      <div className="page page-mid">
        <div className="panel gate-panel">
          <ReceiptIcon size={28} />
          <h1>No receipt yet</h1>
          <p>
            A receipt is issued only after every critical item is acknowledged and the shift is
            closed. This handover is still open.
          </p>
          <Link to={`/handover/${handover.id}`} className="btn btn-primary">
            Open the handover
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page page-mid">
      <div className="receipt-toolbar no-print">
        <Link to={`/handover/${handover.id}`} className="back-link">
          <ArrowLeftIcon size={16} /> Back to handover
        </Link>
        <span className="muted">Receipt · {formatShiftDate(handover.shiftDate)}</span>
      </div>

      <div className="receipt-layout">
        <article className="receipt-doc" aria-labelledby="receipt-heading">
          <header className="receipt-doc-head">
            <div>
              <p className="receipt-kicker">
                <ReceiptIcon size={15} /> Neogim · Handover Receipt
              </p>
              <h1 id="receipt-heading">{receipt.receiptNumber}</h1>
            </div>
            <div className="receipt-stamp" aria-label="Shift closed">
              <span>CLOSED</span>
              <small>· SIGNED ·</small>
            </div>
          </header>

          <dl className="receipt-meta">
            <div>
              <dt>Site</dt>
              <dd>{handover.siteName}</dd>
            </div>
            <div>
              <dt>Team</dt>
              <dd>{handover.teamName}</dd>
            </div>
            <div>
              <dt>Shift date</dt>
              <dd>{formatShiftDate(handover.shiftDate)}</dd>
            </div>
            <div>
              <dt>Shift change</dt>
              <dd>
                {handover.outgoingShift} → {handover.incomingShift}
              </dd>
            </div>
            <div>
              <dt>Outgoing lead</dt>
              <dd>{handover.outgoingLead}</dd>
            </div>
            <div>
              <dt>Incoming lead</dt>
              <dd>{handover.incomingLead || '—'}</dd>
            </div>
            <div>
              <dt>Issued at</dt>
              <dd>{formatDateTime(receipt.issuedAt)}</dd>
            </div>
            <div>
              <dt>Issued by</dt>
              <dd>{receipt.issuedBy}</dd>
            </div>
          </dl>

          <div className="receipt-counts">
            <span>
              <strong>{receipt.itemCount}</strong> items
            </span>
            <span>
              <strong>{receipt.criticalCount}</strong> critical
            </span>
            <span>
              <strong>{receipt.signedCount}</strong> signed
            </span>
          </div>

          <div className="receipt-root">
            <span className="receipt-root-label">Root hash · SHA-256</span>
            <code>{groupHash(receipt.rootHash)}</code>
          </div>

          <h2 className="receipt-sec-title">Signed checklist</h2>
          <ol className="receipt-items">
            {sortedItems.map((item) => (
              <li
                key={item.id}
                className={cx('receipt-item', item.isCritical && 'is-critical')}
              >
                <div className="receipt-item-top">
                  <span className="item-num">{item.position + 1}</span>
                  {item.isCritical ? <CriticalBadge /> : <NormalBadge />}
                  <span className="receipt-item-cat">
                    {categoryMeta(item.category).label} · {categoryMeta(item.category).ko}
                  </span>
                </div>
                <p className="receipt-item-title">{item.title}</p>
                {item.detail && <p className="receipt-item-detail">{item.detail}</p>}
                {item.location && (
                  <p className="receipt-item-loc">
                    <PinIcon size={13} /> {item.location}
                  </p>
                )}
                {item.acknowledgedAt && item.acknowledgedBy && item.ackSignature ? (
                  <p className="receipt-item-ack">
                    Acknowledged by <strong>{item.acknowledgedBy}</strong> ·{' '}
                    {formatDateTime(item.acknowledgedAt)} ·{' '}
                    <code title={item.ackSignature}>{shortHash(item.ackSignature)}</code>
                  </p>
                ) : (
                  <p className="receipt-item-ack muted">
                    Not acknowledged — informational item (never blocks closing)
                  </p>
                )}
              </li>
            ))}
          </ol>

          <p className="receipt-foot">
            Offline verification: recompute SHA-256 over the canonical strings{' '}
            <code>neogim-ack-v1</code> and <code>neogim-receipt-v1</code> (defined in{' '}
            <code>src/lib/receipt.ts</code>). Changing any item, signer, or timestamp breaks the
            root hash above. Items: {items.length}.
          </p>
        </article>

        <aside className="receipt-side no-print" aria-label="Receipt actions">
          <div
            className={cx(
              'verify-card',
              verifying ? 'is-checking' : verification?.ok ? 'is-ok' : verification ? 'is-bad' : '',
            )}
            role="status"
            aria-live="polite"
          >
            {verifying ? (
              <LoadingBlock label="Verifying signatures…" />
            ) : verification ? (
              <>
                <div className="verify-head">
                  {verification.ok ? <VerifyIcon size={22} /> : <AlertIcon size={22} />}
                  <strong>{verification.ok ? 'Chain verified' : 'Verification failed'}</strong>
                </div>
                <p>
                  {verification.ok
                    ? 'Every acknowledgement signature and the root hash match the stored rows.'
                    : verification.problems.join(' · ')}
                </p>
                <dl className="verify-details">
                  <div>
                    <dt>Signed items checked</dt>
                    <dd>
                      {verification.checks.filter((c) => c.acknowledged).length} /{' '}
                      {verification.checks.length}
                    </dd>
                  </div>
                  <div>
                    <dt>Root hash</dt>
                    <dd>
                      <code>{verification.rootOk ? 'match' : 'mismatch'}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Expected root</dt>
                    <dd>
                      <code title={verification.expectedRoot}>
                        {shortHash(verification.expectedRoot)}
                      </code>
                    </dd>
                  </div>
                  <div>
                    <dt>Stored root</dt>
                    <dd>
                      <code title={verification.storedRoot}>
                        {shortHash(verification.storedRoot)}
                      </code>
                    </dd>
                  </div>
                </dl>
              </>
            ) : null}
          </div>

          <div className="side-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={() => window.print()}>
              <PrinterIcon size={16} /> Print / Save PDF
            </button>
            <button type="button" className="btn btn-outline btn-block" onClick={copyMarkdown}>
              <CopyIcon size={16} /> Copy Markdown
            </button>
            <Link to={`/handover/${handover.id}`} className="btn btn-ghost btn-block">
              <ArrowLeftIcon size={16} /> Back to handover
            </Link>
          </div>

          <div className="storage-note">
            <CloudIcon size={16} />
            <span>
              {mode === 'amplify'
                ? 'Stored in the Amplify Gen 3 PostgreSQL 17 backend with team row-level security.'
                : 'Stored in this browser’s Sandbox (localStorage). Switch to the Cloud workspace to sync a team.'}
            </span>
          </div>
        </aside>
      </div>
    </div>
  )
}
