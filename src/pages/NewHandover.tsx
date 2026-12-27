import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Category } from '../types.ts'
import { useWorkspace } from '../lib/workspace.tsx'
import { useToast } from '../components/Toast.tsx'
import {
  CATEGORIES,
  DEMO_SITE,
  DEMO_TEAM,
  SHIFT_PRESETS,
  STARTER_TEMPLATES,
  categoryMeta,
} from '../lib/constants.ts'
import { todayISO } from '../lib/format.ts'
import { describeError } from '../lib/amplifyAdapter.ts'
import {
  AlertIcon,
  ArrowLeftIcon,
  CategoryIcon,
  PlusIcon,
  TrashIcon,
} from '../components/Icons.tsx'
import { ErrorBanner } from '../components/ui.tsx'

interface DraftItem {
  key: string
  category: Category
  isCritical: boolean
  title: string
  detail: string
  location: string
}

function blankItem(category: Category = 'security'): DraftItem {
  return { key: crypto.randomUUID(), category, isCritical: false, title: '', detail: '', location: '' }
}

export function NewHandover() {
  const { adapter, mode, cloudTeam, amplifyAvailable } = useWorkspace()
  const { notify } = useToast()
  const navigate = useNavigate()

  const [siteName, setSiteName] = useState(mode === 'amplify' ? '' : DEMO_SITE)
  const [teamName, setTeamName] = useState(mode === 'amplify' ? (cloudTeam?.name ?? '') : DEMO_TEAM)
  const [shiftDate, setShiftDate] = useState(todayISO())
  const [outgoingShift, setOutgoingShift] = useState('Night A')
  const [incomingShift, setIncomingShift] = useState('Day B')
  const [outgoingLead, setOutgoingLead] = useState('')
  const [incomingLead, setIncomingLead] = useState('')
  const [items, setItems] = useState<DraftItem[]>([blankItem()])

  const [errors, setErrors] = useState<string[]>([])
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const errorRef = useRef<HTMLDivElement>(null)

  const criticalCount = useMemo(() => items.filter((i) => i.title.trim() && i.isCritical).length, [items])

  function updateItem(key: string, patch: Partial<DraftItem>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  }

  function addItem(template?: (typeof STARTER_TEMPLATES)[number]) {
    if (template) {
      setItems((prev) => [
        ...prev,
        {
          key: crypto.randomUUID(),
          category: template.category,
          isCritical: template.isCritical,
          title: template.title,
          detail: template.detail,
          location: template.location,
        },
      ])
    } else {
      setItems((prev) => [...prev, blankItem()])
    }
  }

  function removeItem(key: string) {
    setItems((prev) => prev.filter((i) => i.key !== key))
  }

  function validate(): string[] {
    const problems: string[] = []
    if (!siteName.trim()) problems.push('Site name is required.')
    if (!teamName.trim()) problems.push('Team name is required.')
    if (!shiftDate) problems.push('Shift date is required.')
    if (!outgoingShift.trim()) problems.push('Outgoing shift is required.')
    if (!incomingShift.trim()) problems.push('Incoming shift is required.')
    if (!outgoingLead.trim()) problems.push('Outgoing shift lead is required.')
    if (items.length === 0) problems.push('Add at least one checklist item.')
    const untitled = items.filter((i) => !i.title.trim()).length
    if (items.length > 0 && untitled > 0) {
      problems.push(
        untitled === 1
          ? '1 checklist item has no title.'
          : `${untitled} checklist items have no title.`,
      )
    }
    return problems
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitError(null)
    const problems = validate()
    setErrors(problems)
    if (problems.length > 0) {
      window.requestAnimationFrame(() => errorRef.current?.focus())
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    if (mode === 'amplify' && !cloudTeam) {
      setSubmitError('No cloud team is connected. Open Cloud setup first.')
      return
    }

    setSubmitting(true)
    try {
      const bundle = await adapter.createHandover({
        teamId: mode === 'amplify' ? (cloudTeam?.id ?? null) : null,
        siteName,
        teamName,
        shiftDate,
        outgoingShift,
        incomingShift,
        outgoingLead,
        incomingLead,
        isDemo: false,
        items: items.map((i) => ({
          category: i.category,
          isCritical: i.isCritical,
          title: i.title,
          detail: i.detail,
          location: i.location,
        })),
      })
      notify('Handover published — waiting for the incoming shift to sign.', 'success')
      navigate(`/handover/${bundle.handover.id}`)
    } catch (err) {
      setSubmitError(describeError(err))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page page-mid">
      <Link to="/" className="back-link">
        <ArrowLeftIcon size={16} /> Dashboard
      </Link>
      <header className="page-head">
        <p className="eyebrow">Outgoing shift</p>
        <h1>New handover</h1>
        <p className="page-sub">
          Write the checklist the next shift must sign before this shift can close. Mark anything
          that must not slip through as <strong>critical</strong>.
        </p>
      </header>

      {errors.length > 0 && (
        <div className="banner banner-error" role="alert" tabIndex={-1} ref={errorRef}>
          <AlertIcon size={20} />
          <div className="banner-body">
            <strong>Please fix {errors.length === 1 ? 'one thing' : `${errors.length} things`} before publishing</strong>
            <ul>
              {errors.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {submitError && <ErrorBanner message={submitError} />}

      <form className="new-layout" onSubmit={onSubmit} noValidate>
        <div className="new-main">
          <section className="panel">
            <h2 className="panel-title">Shift details</h2>
            <div className="field-grid">
              <label className="field field-wide">
                <span className="field-label">Site / property</span>
                <input
                  type="text"
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  placeholder="e.g. Northlight Resort"
                  maxLength={120}
                  required
                />
              </label>
              <label className="field field-wide">
                <span className="field-label">Team</span>
                <input
                  type="text"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g. Vela Wing · Security & Guest Ops"
                  maxLength={120}
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Shift date</span>
                <input
                  type="date"
                  value={shiftDate}
                  onChange={(e) => setShiftDate(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Outgoing shift</span>
                <input
                  type="text"
                  list="shift-presets"
                  value={outgoingShift}
                  onChange={(e) => setOutgoingShift(e.target.value)}
                  maxLength={40}
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Incoming shift</span>
                <input
                  type="text"
                  list="shift-presets"
                  value={incomingShift}
                  onChange={(e) => setIncomingShift(e.target.value)}
                  maxLength={40}
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Outgoing shift lead</span>
                <input
                  type="text"
                  value={outgoingLead}
                  onChange={(e) => setOutgoingLead(e.target.value)}
                  placeholder="Who is handing over"
                  maxLength={60}
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Incoming shift lead (optional)</span>
                <input
                  type="text"
                  value={incomingLead}
                  onChange={(e) => setIncomingLead(e.target.value)}
                  placeholder="Who is expected to sign"
                  maxLength={60}
                />
              </label>
            </div>
            <datalist id="shift-presets">
              {SHIFT_PRESETS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </section>

          <section className="panel">
            <div className="panel-head-row">
              <h2 className="panel-title">Checklist</h2>
              <span className="panel-hint">
                {items.length} {items.length === 1 ? 'item' : 'items'} · {criticalCount} critical
              </span>
            </div>

            <div className="template-row">
              <span className="template-label">Quick add:</span>
              {STARTER_TEMPLATES.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  className="chip chip-btn"
                  onClick={() => addItem(t)}
                >
                  <PlusIcon size={13} /> {t.label}
                </button>
              ))}
            </div>

            <div className="draft-list">
              {items.map((item, index) => (
                <article key={item.key} className={`draft-item ${item.isCritical ? 'is-critical' : ''}`}>
                  <div className="draft-item-head">
                    <span className="item-num">{index + 1}</span>
                    <div className="cat-pills" role="group" aria-label={`Category for item ${index + 1}`}>
                      {CATEGORIES.map((c) => (
                        <button
                          key={c.key}
                          type="button"
                          className={`cat-pill ${item.category === c.key ? 'is-active' : ''}`}
                          aria-pressed={item.category === c.key}
                          onClick={() => updateItem(item.key, { category: c.key })}
                          title={c.hint}
                        >
                          <CategoryIcon category={c.key} size={14} />
                          {c.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeItem(item.key)}
                      aria-label={`Remove item ${index + 1}`}
                    >
                      <TrashIcon size={17} />
                    </button>
                  </div>

                  <label className="field">
                    <span className="field-label">Title</span>
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) => updateItem(item.key, { title: e.target.value })}
                      placeholder={`What happened (${categoryMeta(item.category).label})`}
                      maxLength={160}
                    />
                  </label>
                  <div className="field-grid field-grid-2">
                    <label className="field">
                      <span className="field-label">Detail / instruction for the next shift</span>
                      <textarea
                        rows={2}
                        value={item.detail}
                        onChange={(e) => updateItem(item.key, { detail: e.target.value })}
                        placeholder="What must the next shift do, and until when?"
                        maxLength={2000}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Location (optional)</span>
                      <input
                        type="text"
                        value={item.location}
                        onChange={(e) => updateItem(item.key, { location: e.target.value })}
                        placeholder="e.g. East Loading Dock"
                        maxLength={120}
                      />
                    </label>
                  </div>

                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={item.isCritical}
                      onChange={(e) => updateItem(item.key, { isCritical: e.target.checked })}
                    />
                    <span className="switch-track" aria-hidden="true" />
                    <span className="switch-text">
                      <strong>Critical — requires a signature</strong>
                      <span>Blocks closing the shift until the incoming shift acknowledges it.</span>
                    </span>
                  </label>
                </article>
              ))}
            </div>

            <button type="button" className="btn btn-outline add-item-btn" onClick={() => addItem()}>
              <PlusIcon size={16} /> Add checklist item
            </button>
          </section>
        </div>

        <aside className="new-side">
          <div className="panel side-sticky">
            <h2 className="panel-title">Publish summary</h2>
            <ul className="summary-list">
              <li>
                <span>Shift route</span>
                <strong>
                  {outgoingShift || '—'} → {incomingShift || '—'}
                </strong>
              </li>
              <li>
                <span>Checklist items</span>
                <strong>{items.length}</strong>
              </li>
              <li>
                <span>Critical (blocks close)</span>
                <strong>{criticalCount}</strong>
              </li>
              <li>
                <span>Workspace</span>
                <strong>{mode === 'amplify' ? `Cloud · ${cloudTeam?.name ?? 'no team'}` : 'Sandbox (this browser)'}</strong>
              </li>
            </ul>
            <div className="rule-note">
              <strong>Close-blocking rule</strong>
              <p>
                A shift cannot close while any critical item is unsigned. Normal items stay on the
                record as information only.
              </p>
            </div>
            {mode === 'amplify' && !amplifyAvailable && (
              <p className="muted">Amplify backend is not configured in this build.</p>
            )}
            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Publishing…' : 'Publish for acknowledgment'}
            </button>
            <Link to="/" className="btn btn-ghost btn-block">
              Cancel
            </Link>
          </div>
        </aside>
      </form>
    </div>
  )
}
