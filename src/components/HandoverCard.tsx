import { Link } from 'react-router-dom'
import type { HandoverBundle } from '../types.ts'
import { computeGuard } from '../lib/guard.ts'
import { cx, formatShiftDate, timeAgo } from '../lib/format.ts'
import { ArrowRightIcon, LockIcon, CheckIcon, ArrowSwapIcon } from './Icons.tsx'
import { StatusChip } from './ui.tsx'

export function HandoverCard({ bundle }: { bundle: HandoverBundle }) {
  const { handover, items } = bundle
  const guard = computeGuard(handover, items)
  const pct = guard.criticalTotal === 0 ? 100 : Math.round((guard.criticalAcked / guard.criticalTotal) * 100)

  return (
    <article className={cx('handover-card', guard.blocked && 'is-blocked', guard.canClose && 'is-ready')}>
      <div className="handover-card-top">
        <StatusChip status={handover.status} />
        <span className="handover-card-time">{timeAgo(handover.createdAt)}</span>
      </div>

      <h3 className="shift-route">
        <span>{handover.outgoingShift}</span>
        <ArrowSwapIcon size={20} />
        <span>{handover.incomingShift}</span>
      </h3>
      <p className="handover-card-site">
        {handover.siteName} · {handover.teamName}
      </p>
      <p className="handover-card-meta">
        Shift date {formatShiftDate(handover.shiftDate)} · {handover.outgoingLead}
        {handover.incomingLead ? ` → ${handover.incomingLead}` : ''}
        {handover.isDemo ? ' · demo data' : ''}
      </p>

      {handover.status === 'open' && (
        <div className="guard-mini">
          <div className="guard-mini-head">
            <span>
              Critical signed <strong>{guard.criticalAcked} / {guard.criticalTotal}</strong>
            </span>
            <span className="guard-mini-count">{guard.total} items</span>
          </div>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={guard.criticalTotal}
            aria-valuenow={guard.criticalAcked}
            aria-label="Critical items signed"
          >
            <div className={cx('progress-fill', pct < 100 && 'progress-fill-amber')} style={{ width: `${pct}%` }} />
          </div>
          <p className={cx('guard-mini-note', guard.blocked ? 'is-blocked' : 'is-ready')}>
            {guard.blocked ? (
              <>
                <LockIcon size={14} /> Close blocked — {guard.criticalPending} critical pending
              </>
            ) : (
              <>
                <CheckIcon size={14} /> Ready to close
              </>
            )}
          </p>
        </div>
      )}

      {handover.status === 'closed' && bundle.receipt && (
        <div className="receipt-mini">
          <span>Receipt</span>
          <code>{bundle.receipt.receiptNumber}</code>
        </div>
      )}

      <Link to={`/handover/${handover.id}`} className="btn btn-outline btn-block handover-card-cta">
        {handover.status === 'open' ? 'Open & sign' : 'Open handover'}
        <ArrowRightIcon size={16} />
      </Link>
    </article>
  )
}
