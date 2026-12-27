import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Category, HandoverBundle } from '../types.ts'
import { useWorkspace } from '../lib/workspace.tsx'
import { describeError } from '../lib/amplifyAdapter.ts'
import { computeGuard } from '../lib/guard.ts'
import { CATEGORIES, CATEGORY_ORDER, categoryMeta } from '../lib/constants.ts'
import { cx, dayKey, formatDate, formatShiftDate, formatTime, todayISO } from '../lib/format.ts'
import { EmptyState, ErrorBanner, LoadingBlock, StatusChip } from '../components/ui.tsx'
import {
  ArrowRightIcon,
  ArrowSwapIcon,
  CategoryIcon,
  PlusIcon,
  ReceiptIcon,
} from '../components/Icons.tsx'

type StatusFilter = 'all' | 'open' | 'closed'

export function History() {
  const { adapter, version } = useWorkspace()
  const [bundles, setBundles] = useState<HandoverBundle[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [category, setCategory] = useState<'all' | Category>('all')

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

  const filtered = useMemo(() => {
    const list = bundles ?? []
    const q = query.trim().toLowerCase()
    return list.filter(({ handover, items }) => {
      if (status !== 'all' && handover.status !== status) return false
      if (category !== 'all' && !items.some((i) => i.category === category)) return false
      if (!q) return true
      const haystack = [
        handover.siteName,
        handover.teamName,
        handover.outgoingShift,
        handover.incomingShift,
        handover.outgoingLead,
        handover.incomingLead,
        ...items.map((i) => `${i.title} ${i.detail} ${i.location}`),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [bundles, query, status, category])

  const groups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; items: HandoverBundle[] }>()
    const now = new Date()
    const today = todayISO(now)
    const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    const yesterday = todayISO(yesterdayDate)
    for (const bundle of filtered) {
      const key = dayKey(bundle.handover.createdAt)
      const label = key === today ? 'Today' : key === yesterday ? 'Yesterday' : formatDate(bundle.handover.createdAt)
      if (!map.has(key)) map.set(key, { key, label, items: [] })
      map.get(key)?.items.push(bundle)
    }
    return Array.from(map.values())
  }, [filtered])

  const total = bundles?.length ?? 0
  const activeFilters = query.trim() !== '' || status !== 'all' || category !== 'all'

  function clearFilters() {
    setQuery('')
    setStatus('all')
    setCategory('all')
  }

  return (
    <div className="page page-mid">
      <header className="page-head page-head-row">
        <div>
          <p className="eyebrow">Shift timeline</p>
          <h1>Handover history</h1>
          <p className="page-sub">
            Every handover, signature, and receipt in one timeline. Filter by status, category, or
            search the checklist text.
          </p>
        </div>
        <Link to="/new" className="btn btn-primary">
          <PlusIcon size={16} /> New handover
        </Link>
      </header>

      {error && <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <div className="filter-bar">
        <label className="search-field">
          <span className="sr-only">Search handovers</span>
          <input
            type="search"
            placeholder="Search items, people, locations…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="filter-chips" role="group" aria-label="Filter by status">
          {(['all', 'open', 'closed'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={cx('chip chip-btn', status === s && 'is-active')}
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
            >
              {s === 'all' ? 'All statuses' : s === 'open' ? 'Open' : 'Closed'}
            </button>
          ))}
        </div>
        <div className="filter-chips" role="group" aria-label="Filter by category">
          <button
            type="button"
            className={cx('chip chip-btn', category === 'all' && 'is-active')}
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
          >
            All categories
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              className={cx('chip chip-btn', `category-${c.key}`, category === c.key && 'is-active')}
              aria-pressed={category === c.key}
              onClick={() => setCategory(c.key)}
            >
              <CategoryIcon category={c.key} size={13} /> {c.label}
            </button>
          ))}
        </div>
      </div>

      {bundles === null ? (
        <LoadingBlock label="Loading history…" />
      ) : (
        <>
          <p className="result-count" aria-live="polite">
            Showing <strong>{filtered.length}</strong> of {total} handovers
            {activeFilters && (
              <button type="button" className="link-btn" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </p>

          {filtered.length === 0 ? (
            <EmptyState
              title="No handovers match"
              body={
                total === 0
                  ? 'No handovers yet. Create the first one when a shift ends.'
                  : 'Try a different search, status, or category.'
              }
              action={
                activeFilters ? (
                  <button type="button" className="btn btn-outline" onClick={clearFilters}>
                    Clear filters
                  </button>
                ) : (
                  <Link to="/new" className="btn btn-primary">
                    <PlusIcon size={16} /> New handover
                  </Link>
                )
              }
            />
          ) : (
            <div className="timeline-groups">
              {groups.map((group) => (
                <section key={group.key} className="timeline-group" aria-label={group.label}>
                  <h2 className="timeline-day">{group.label}</h2>
                  <ol className="timeline">
                    {group.items.map((bundle) => {
                      const { handover, items, receipt } = bundle
                      const guard = computeGuard(handover, items)
                      const cats = CATEGORY_ORDER.filter((c) => items.some((i) => i.category === c))
                      return (
                        <li
                          key={handover.id}
                          className={cx('timeline-item', handover.status === 'closed' ? 'st-closed' : 'st-open')}
                        >
                          <span className="timeline-dot" aria-hidden="true" />
                          <article className="timeline-card">
                            <div className="timeline-card-top">
                              <span className="timeline-time">{formatTime(handover.createdAt)}</span>
                              <StatusChip status={handover.status} />
                              {handover.isDemo && <span className="badge badge-demo">Demo</span>}
                            </div>
                            <h3 className="shift-route">
                              <span>{handover.outgoingShift}</span>
                              <ArrowSwapIcon size={18} />
                              <span>{handover.incomingShift}</span>
                            </h3>
                            <p className="handover-card-site">
                              {handover.siteName} · {handover.teamName}
                            </p>
                            <p className="handover-card-meta">
                              {formatShiftDate(handover.shiftDate)} · {handover.outgoingLead}
                              {handover.incomingLead ? ` → ${handover.incomingLead}` : ''}
                            </p>
                            <div className="timeline-tags">
                              {cats.map((c) => (
                                <span key={c} className={cx('cat-count', `category-${c}`)}>
                                  <CategoryIcon category={c} size={13} />
                                  {categoryMeta(c).label} {items.filter((i) => i.category === c).length}
                                </span>
                              ))}
                              <span className="timeline-count">
                                {guard.criticalAcked}/{guard.criticalTotal} critical signed · {items.length} items
                              </span>
                            </div>
                            <div className="timeline-actions">
                              <Link to={`/handover/${handover.id}`} className="btn btn-outline btn-sm">
                                {handover.status === 'open' ? 'Open & sign' : 'Open handover'}
                                <ArrowRightIcon size={15} />
                              </Link>
                              {receipt && (
                                <Link to={`/receipt/${handover.id}`} className="btn btn-seal btn-sm">
                                  <ReceiptIcon size={15} /> Receipt {receipt.receiptNumber}
                                </Link>
                              )}
                            </div>
                          </article>
                        </li>
                      )
                    })}
                  </ol>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
