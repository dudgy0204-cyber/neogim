import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { HandoverBundle, HandoverItem } from '../types.ts'
import { useWorkspace } from '../lib/workspace.tsx'
import { useToast } from '../components/Toast.tsx'
import { computeGuard } from '../lib/guard.ts'
import { describeError } from '../lib/amplifyAdapter.ts'
import { shortHash } from '../lib/receipt.ts'
import { CATEGORY_ORDER, categoryMeta } from '../lib/constants.ts'
import { cx, formatDateTime, formatShiftDate, timeAgo } from '../lib/format.ts'
import {
  AckedBadge,
  CriticalBadge,
  ErrorBanner,
  HashChip,
  LoadingBlock,
  NormalBadge,
  StatusChip,
} from '../components/ui.tsx'
import {
  ArrowLeftIcon,
  ArrowSwapIcon,
  CategoryIcon,
  CheckIcon,
  LockIcon,
  PinIcon,
  ReceiptIcon,
} from '../components/Icons.tsx'

export function HandoverDetail() {
  const { id } = useParams<{ id: string }>()
  const { adapter, version } = useWorkspace()
  const { notify } = useToast()
  const navigate = useNavigate()

  const [bundle, setBundle] = useState<HandoverBundle | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [signer, setSigner] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)
  const [flashKey, setFlashKey] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  const signerTouched = useRef(false)
  const signerRef = useRef<HTMLInputElement>(null)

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
        if (data && !signerTouched.current) setSigner(data.handover.incomingLead || '')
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

  const guard = useMemo(
    () => (bundle ? computeGuard(bundle.handover, bundle.items) : null),
    [bundle],
  )

  async function onAck(item: HandoverItem) {
    if (!bundle) return
    const name = signer.trim()
    if (!name) {
      notify('Enter the signer’s name before acknowledging.', 'warning')
      signerRef.current?.focus()
      return
    }
    setBusyId(item.id)
    try {
      const updated = await adapter.acknowledgeItem(item.id, name)
      const nextItems = bundle.items.map((i) => (i.id === updated.id ? updated : i))
      setBundle({ ...bundle, items: nextItems })
      const nextGuard = computeGuard(bundle.handover, nextItems)
      const sig = updated.ackSignature ? shortHash(updated.ackSignature) : ''
      if (nextGuard.criticalPending === 0 && guard && guard.criticalPending > 0) {
        notify(`All critical items signed — ready to close. (sig ${sig})`, 'success')
      } else {
        notify(`Acknowledged by ${updated.acknowledgedBy} · signature ${sig}`, 'success')
      }
    } catch (err) {
      notify(describeError(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function onClose() {
    if (!bundle || !guard) return
    if (guard.blocked) {
      setFlashKey((k) => k + 1)
      notify(`Close blocked — ${guard.blockedReason}`, 'warning')
      return
    }
    if (bundle.handover.status === 'closed') return
    setClosing(true)
    try {
      const receipt = await adapter.closeHandover(
        bundle.handover.id,
        signer.trim() || bundle.handover.outgoingLead,
      )
      notify(`Receipt ${receipt.receiptNumber} issued.`, 'success')
      navigate(`/receipt/${bundle.handover.id}`)
    } catch (err) {
      notify(describeError(err), 'error')
    } finally {
      setClosing(false)
    }
  }

  if (loading) {
    return (
      <div className="page page-mid">
        <LoadingBlock label="Loading handover…" />
      </div>
    )
  }
  if (error) {
    return (
      <div className="page page-mid">
        <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} />
        <Link to="/" className="btn btn-outline">
          Back to dashboard
        </Link>
      </div>
    )
  }
  if (!bundle || !guard) {
    return (
      <div className="page page-mid">
        <div className="panel gate-panel">
          <h1>Handover not found</h1>
          <p>This handover may have been removed, or the link is wrong.</p>
          <Link to="/" className="btn btn-primary">
            Back to dashboard
          </Link>
        </div>
      </div>
    )
  }

  const { handover, items, receipt } = bundle
  const isOpen = handover.status === 'open'
  const criticalPct =
    guard.criticalTotal === 0 ? 100 : Math.round((guard.criticalAcked / guard.criticalTotal) * 100)

  const grouped = CATEGORY_ORDER.map((cat) => ({
    cat,
    meta: categoryMeta(cat),
    items: items
      .filter((i) => i.category === cat)
      .sort((a, b) => Number(b.isCritical) - Number(a.isCritical) || a.position - b.position),
  })).filter((g) => g.items.length > 0)

  return (
    <div className="page page-mid detail-page">
      <Link to="/history" className="back-link">
        <ArrowLeftIcon size={16} /> History
      </Link>

      <header className="detail-head">
        <div className="detail-head-top">
          <StatusChip status={handover.status} />
          {handover.isDemo && <span className="badge badge-demo">Demo data</span>}
          <span className="detail-created">created {timeAgo(handover.createdAt)}</span>
        </div>
        <h1 className="shift-route shift-route-lg">
          <span>{handover.outgoingShift}</span>
          <ArrowSwapIcon size={24} />
          <span>{handover.incomingShift}</span>
        </h1>
        <p className="detail-site">
          {handover.siteName} · {handover.teamName}
        </p>
        <dl className="party-grid">
          <div>
            <dt>Shift date</dt>
            <dd>{formatShiftDate(handover.shiftDate)}</dd>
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
            <dt>Created</dt>
            <dd>{formatDateTime(handover.createdAt)}</dd>
          </div>
        </dl>
      </header>

      {handover.status === 'closed' ? (
        <div className="banner banner-closed" role="status">
          <CheckIcon size={22} />
          <div className="banner-body">
            <strong>
              Shift closed{receipt ? ` · Receipt ${receipt.receiptNumber}` : ''}
            </strong>
            <p>
              Closed {handover.closedAt ? formatDateTime(handover.closedAt) : ''} by{' '}
              {handover.closedBy || '—'}. Every critical item was signed before the shift closed.
            </p>
          </div>
          {receipt && (
            <Link to={`/receipt/${handover.id}`} className="btn btn-seal">
              <ReceiptIcon size={16} /> View receipt
            </Link>
          )}
        </div>
      ) : guard.blocked ? (
        <div
          key={flashKey}
          className={cx('banner banner-blocked', flashKey > 0 && 'is-flash')}
          role="status"
          aria-live="polite"
        >
          <LockIcon size={22} />
          <div className="banner-body">
            <strong>
              Close blocked · {guard.criticalPending} critical{' '}
              {guard.criticalPending === 1 ? 'item needs' : 'items need'} a signature
            </strong>
            <p>
              {guard.blockedReason} Normal items are informational and never block closing.
            </p>
          </div>
        </div>
      ) : (
        <div className="banner banner-ready" role="status" aria-live="polite">
          <CheckIcon size={22} />
          <div className="banner-body">
            <strong>All critical items acknowledged — ready to close</strong>
            <p>Close the shift to issue a timestamped, SHA-256 signed receipt.</p>
          </div>
          <button type="button" className="btn btn-seal" onClick={onClose} disabled={closing}>
            <LockIcon size={16} /> {closing ? 'Closing…' : 'Close shift & issue receipt'}
          </button>
        </div>
      )}

      <section className="progress-panel" aria-label="Signature progress">
        <div className="progress-col">
          <div className="progress-head">
            <span>Critical signatures</span>
            <strong>
              {guard.criticalAcked} / {guard.criticalTotal}
            </strong>
          </div>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={Math.max(1, guard.criticalTotal)}
            aria-valuenow={guard.criticalAcked}
            aria-label="Critical items signed"
          >
            <div
              className={cx('progress-fill', guard.criticalPending > 0 && 'progress-fill-amber')}
              style={{ width: `${isOpen ? criticalPct : 100}%` }}
            />
          </div>
        </div>
        <div className="progress-col">
          <div className="progress-head">
            <span>All items signed</span>
            <strong>
              {guard.acked} / {guard.total}
            </strong>
          </div>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={Math.max(1, guard.total)}
            aria-valuenow={guard.acked}
            aria-label="All items signed"
          >
            <div className="progress-fill progress-fill-seal" style={{ width: `${guard.signedPercent}%` }} />
          </div>
        </div>
        {isOpen && (
          <div className="signer-box">
            <label className="field">
              <span className="field-label">Signing as (incoming shift)</span>
              <input
                ref={signerRef}
                type="text"
                value={signer}
                onChange={(e) => {
                  signerTouched.current = true
                  setSigner(e.target.value)
                }}
                placeholder="Your name"
                maxLength={60}
              />
            </label>
            <p className="signer-hint">
              Each signature records this name, the time, and a SHA-256 hash of the item.
            </p>
          </div>
        )}
      </section>

      <div className="item-groups">
        {grouped.map(({ cat, meta, items: catItems }) => (
          <section key={cat} className="item-group" aria-labelledby={`cat-${cat}`}>
            <h2 id={`cat-${cat}`} className={cx('item-group-head', `category-${cat}`)}>
              <span className="item-group-icon">
                <CategoryIcon category={cat} size={17} />
              </span>
              {meta.label}
              <span className="item-group-ko">{meta.ko}</span>
              <span className="item-group-count">{catItems.length}</span>
            </h2>
            <div className="item-list">
              {catItems.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  number={items.findIndex((i) => i.id === item.id) + 1}
                  open={isOpen}
                  busy={busyId === item.id}
                  onAck={onAck}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="action-bar">
        {handover.status === 'closed' ? (
          receipt ? (
            <Link to={`/receipt/${handover.id}`} className="btn btn-seal btn-block">
              <ReceiptIcon size={16} /> View receipt {receipt.receiptNumber}
            </Link>
          ) : null
        ) : (
          <>
            <div className="action-info">
              {guard.blocked ? <LockIcon size={18} /> : <CheckIcon size={18} />}
              <div>
                <strong>{guard.blocked ? 'Close blocked' : 'Ready to close'}</strong>
                <span>
                  {guard.blocked
                    ? `${guard.criticalPending} critical ${
                        guard.criticalPending === 1 ? 'item is' : 'items are'
                      } unsigned. Non-critical items don’t block closing.`
                    : 'Every critical item is signed.'}
                </span>
              </div>
            </div>
            <button
              type="button"
              className={cx('btn', guard.blocked ? 'btn-blocked' : 'btn-seal')}
              aria-disabled={guard.blocked || closing}
              onClick={onClose}
              disabled={closing}
            >
              {guard.blocked ? (
                <>
                  <LockIcon size={16} /> Close blocked · {guard.criticalPending} critical pending
                </>
              ) : closing ? (
                'Closing…'
              ) : (
                <>
                  <LockIcon size={16} /> Close shift & issue receipt
                </>
              )}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function ItemCard({
  item,
  number,
  open,
  busy,
  onAck,
}: {
  item: HandoverItem
  number: number
  open: boolean
  busy: boolean
  onAck: (item: HandoverItem) => void
}) {
  const acked = item.acknowledgedAt !== null
  return (
    <article className={cx('item-card', item.isCritical && 'is-critical', acked && 'is-acked')}>
      <div className="item-card-head">
        <span className="item-num">{number}</span>
        <div className="item-badges">
          {item.isCritical ? <CriticalBadge /> : <NormalBadge />}
          {acked && <AckedBadge />}
        </div>
      </div>
      <h3 className="item-title">{item.title}</h3>
      {item.detail && <p className="item-detail">{item.detail}</p>}
      <div className="item-foot">
        {item.location && (
          <span className="item-loc">
            <PinIcon size={14} /> {item.location}
          </span>
        )}
        {acked && item.acknowledgedBy && item.ackSignature ? (
          <div className="ack-sign">
            <span className="ack-who">
              <CheckIcon size={14} /> Signed by <strong>{item.acknowledgedBy}</strong> ·{' '}
              <time dateTime={item.acknowledgedAt ?? undefined}>{formatDateTime(item.acknowledgedAt as string)}</time>
            </span>
            <HashChip hash={item.ackSignature} />
          </div>
        ) : open ? (
          <button
            type="button"
            className={cx('btn btn-sm', item.isCritical ? 'btn-sign-critical' : 'btn-outline')}
            onClick={() => onAck(item)}
            disabled={busy}
          >
            {busy ? 'Signing…' : item.isCritical ? 'Acknowledge & sign' : 'Acknowledge'}
          </button>
        ) : (
          <span className="muted">Not acknowledged (informational)</span>
        )}
      </div>
    </article>
  )
}
