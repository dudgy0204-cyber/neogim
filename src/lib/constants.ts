import type { Category, HandoverStatus } from '../types'

export interface CategoryMeta {
  key: Category
  label: string
  ko: string
  hint: string
}

export const CATEGORIES: CategoryMeta[] = [
  { key: 'security', label: 'Security', ko: '보안', hint: 'Access, CCTV, lost & found, incidents' },
  { key: 'facility', label: 'Facility', ko: '설비', hint: 'Power, HVAC, alarms, equipment' },
  { key: 'guest', label: 'Guest', ko: '고객', hint: 'Guests, visitors, reservations, escalations' },
  { key: 'handover', label: 'Handover', ko: '인계', hint: 'Notes, contacts, supplies for the next shift' },
]

export const CATEGORY_ORDER: Category[] = CATEGORIES.map((c) => c.key)

export function categoryMeta(key: Category): CategoryMeta {
  return CATEGORIES.find((c) => c.key === key) ?? CATEGORIES[3]
}

export const STATUS_LABEL: Record<HandoverStatus, string> = {
  open: 'Awaiting acknowledgment',
  closed: 'Closed · Receipt issued',
}

export const DEMO_SITE = 'Northlight Resort & Convention (fictional)'
export const DEMO_TEAM = 'Vela Wing · Security & Guest Ops'

export const SHIFT_PRESETS = ['Day A', 'Night A', 'Day B', 'Night B']

/** Quick-add templates for the checklist editor. All text is fictional sample content. */
export const STARTER_TEMPLATES: Array<{
  label: string
  category: Category
  isCritical: boolean
  title: string
  detail: string
  location: string
}> = [
  {
    label: 'CCTV outage',
    category: 'security',
    isCritical: true,
    title: 'CCTV camera offline',
    detail: 'Facilities ticket number: ____. Until it is fixed, post a static guard and log hourly checks.',
    location: 'East Loading Dock',
  },
  {
    label: 'Lost & found sealed',
    category: 'security',
    isCritical: true,
    title: 'Lost-and-found item sealed in safe',
    detail: 'Seal number: ____. Do not release without photo ID and a log entry.',
    location: 'Security Office — Safe Room',
  },
  {
    label: 'Restricted access',
    category: 'guest',
    isCritical: true,
    title: 'Restricted access — VIP or private event',
    detail: 'Only staff on the printed list may enter. Pending credentials: ____.',
    location: 'Tower 2 · Floors 11–12',
  },
  {
    label: 'Panel / alarm fault',
    category: 'facility',
    isCritical: true,
    title: 'Fire panel transient fault',
    detail: 'Do not silence the panel. If the fault returns, call the duty engineer and log the exact time.',
    location: 'Vela Wing · Zone 3 lobby',
  },
  {
    label: 'Alarm cleared — monitor',
    category: 'facility',
    isCritical: false,
    title: 'Humidity / pressure alarm cleared',
    detail: 'Alarm reset on its own; maintenance walked the room. Re-check on the next round.',
    location: 'B1 Pool Plant Room',
  },
  {
    label: 'Group check-out',
    category: 'guest',
    isCritical: false,
    title: 'Group check-out — rooms at ____',
    detail: 'Luggage hold in the Ballroom Foyer. Front Desk has the room list.',
    location: 'Lobby · Front Desk',
  },
]
