import type { ReactNode } from 'react'
import type { Category, HandoverStatus } from '../types.ts'
import { categoryMeta, STATUS_LABEL } from '../lib/constants.ts'
import { cx } from '../lib/format.ts'
import { shortHash } from '../lib/receipt.ts'
import { CategoryIcon, CheckIcon, AlertIcon } from './Icons.tsx'

export function StatusChip({ status }: { status: HandoverStatus }) {
  return (
    <span className={cx('chip-status', status === 'closed' ? 'chip-status-closed' : 'chip-status-open')}>
      <span className="chip-dot" aria-hidden="true" />
      {status === 'open' ? 'Awaiting signature' : 'Closed · Receipt issued'}
    </span>
  )
}

export function statusLongLabel(status: HandoverStatus): string {
  return STATUS_LABEL[status]
}

export function CategoryChip({ category, size = 'md' }: { category: Category; size?: 'sm' | 'md' }) {
  const meta = categoryMeta(category)
  return (
    <span className={cx('category-chip', `category-${category}`, size === 'sm' && 'category-chip-sm')}>
      <CategoryIcon category={category} size={size === 'sm' ? 13 : 15} />
      {meta.label}
      <span className="category-ko">{meta.ko}</span>
    </span>
  )
}

export function CriticalBadge() {
  return (
    <span className="badge badge-critical">
      <AlertIcon size={12} /> Critical
    </span>
  )
}

export function NormalBadge() {
  return <span className="badge badge-normal">Normal</span>
}

export function AckedBadge() {
  return (
    <span className="badge badge-acked">
      <CheckIcon size={12} /> Acknowledged
    </span>
  )
}

export function HashChip({ hash, label = 'sig' }: { hash: string; label?: string }) {
  return (
    <code className="hash-chip" title={hash}>
      {label} {shortHash(hash)}
    </code>
  )
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner banner-error" role="alert">
      <AlertIcon size={20} />
      <div className="banner-body">
        <strong>Something went wrong</strong>
        <p>{message}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  )
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading-block" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      {label}
    </div>
  )
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  )
}
