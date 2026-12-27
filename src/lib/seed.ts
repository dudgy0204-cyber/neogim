import type { Category, Handover, HandoverItem, Receipt } from '../types.ts'
import { computeAckSignature, issueReceipt } from './receipt.ts'
import { DEMO_SITE, DEMO_TEAM } from './constants.ts'

export interface SandboxData {
  version: 1
  handovers: Handover[]
  items: HandoverItem[]
  receipts: Receipt[]
}

interface SeedItem {
  category: Category
  isCritical: boolean
  title: string
  detail: string
  location: string
  /** Minutes after the handover was created when the incoming shift signed it. */
  ackAfterMinutes?: number
  ackBy?: string
}

interface SeedHandover {
  id: string
  dayOffset: number
  hour: number
  minute: number
  shiftDateOffset: number
  outgoingShift: string
  incomingShift: string
  outgoingLead: string
  incomingLead: string
  status: 'open' | 'closed'
  closedAfterMinutes?: number
  items: SeedItem[]
}

const SEED_HANDOVERS: SeedHandover[] = [
  {
    id: 'demo-ho-a',
    dayOffset: 0,
    hour: 0,
    minute: -40,
    shiftDateOffset: 0,
    outgoingShift: 'Night A',
    incomingShift: 'Day B',
    outgoingLead: 'J. Park',
    incomingLead: 'S. Han',
    status: 'open',
    items: [
      {
        category: 'security',
        isCritical: true,
        title: 'CCTV camera 14 (East Loading Dock) offline since 02:10',
        detail:
          'Facilities ticket F-2041 is open. Until the camera is back, post a static guard at the dock door every hour and log each check.',
        location: 'East Loading Dock',
      },
      {
        category: 'security',
        isCritical: true,
        title: 'Lost-and-found: black wallet sealed in locker B-2 (seal A-7731)',
        detail:
          'Handed in at Front Desk at 01:35. Do not release without photo ID and a log entry. The guest has not called yet.',
        location: 'Security Office · Safe Room',
      },
      {
        category: 'guest',
        isCritical: true,
        title: 'VIP delegation arriving 09:00 — restricted access to Tower 2 floors 11–12',
        detail:
          'Rooms 1201–1204. Only staff on the printed list may enter. Two credentials are still pending at the security desk.',
        location: 'Tower 2 · Floors 11–12',
      },
      {
        category: 'facility',
        isCritical: true,
        title: 'Fire panel zone 3 transient fault (04:05, returned 04:20)',
        detail:
          'Do not silence the panel. If the fault returns, call the duty engineer (ext. 411) and log the exact time.',
        location: 'Vela Wing · Zone 3 lobby',
      },
      {
        category: 'facility',
        isCritical: false,
        title: 'Pool plant room humidity alarm cleared at 03:40',
        detail: 'Alarm reset on its own; maintenance walked the room. Check again on the 08:00 round.',
        location: 'B1 Pool Plant Room',
      },
      {
        category: 'guest',
        isCritical: false,
        title: 'Coach C group check-out — 42 rooms at 07:30',
        detail: 'Luggage hold in the Ballroom Foyer. Front Desk has the room list.',
        location: 'Lobby · Front Desk',
      },
      {
        category: 'handover',
        isCritical: false,
        title: 'Key card encoder at Front Desk 2 is out of blank cards',
        detail: 'Spare box is in the Security Office cabinet. Restock before the afternoon shift.',
        location: 'Front Desk 2',
      },
      {
        category: 'handover',
        isCritical: false,
        title: 'Duty manager on call this weekend: M. Reyes (ext. 400)',
        detail: 'For escalations only. The escalation matrix is posted in the control room.',
        location: 'Control Room',
      },
    ],
  },
  {
    id: 'demo-ho-b',
    dayOffset: -1,
    hour: 18,
    minute: 10,
    shiftDateOffset: -1,
    outgoingShift: 'Day B',
    incomingShift: 'Night A',
    outgoingLead: 'L. Cho',
    incomingLead: 'J. Park',
    status: 'open',
    items: [
      {
        category: 'security',
        isCritical: true,
        title: 'Vehicle gate barrier stuck half-open since 17:45',
        detail:
          'Manual release used. Security supervisor notified. Do not leave the North Gate unattended.',
        location: 'North Gate',
      },
      {
        category: 'guest',
        isCritical: true,
        title: 'Noise complaint escalation — room 830 (17:20)',
        detail:
          'Warning issued. If noise resumes after 22:00, call the duty manager before taking any further step.',
        location: 'Tower 1 · Floor 8',
      },
      {
        category: 'facility',
        isCritical: true,
        title: 'Chiller 2 pressure alarm acknowledged by engineering',
        detail: 'Engineering monitors remotely. Log pressure readings at 20:00.',
        location: 'B1 Chiller Plant',
        ackAfterMinutes: 15,
        ackBy: 'J. Park',
      },
      {
        category: 'facility',
        isCritical: false,
        title: 'Guest lift 3 door sensor recalibrated at 16:30',
        detail: 'Vendor signed the service slip; copy is with the Front Desk supervisor.',
        location: 'Tower 1 · Lift Lobby',
        ackAfterMinutes: 16,
        ackBy: 'J. Park',
      },
      {
        category: 'handover',
        isCritical: false,
        title: 'Lost-and-found: blue umbrella at the valet desk',
        detail: 'Tag #LF-0912 attached.',
        location: 'Valet Desk',
      },
    ],
  },
  {
    id: 'demo-ho-c',
    dayOffset: -1,
    hour: 6,
    minute: 4,
    shiftDateOffset: -1,
    outgoingShift: 'Night A',
    incomingShift: 'Day B',
    outgoingLead: 'J. Park',
    incomingLead: 'S. Han',
    status: 'closed',
    closedAfterMinutes: 18,
    items: [
      {
        category: 'security',
        isCritical: true,
        title: 'Loading dock gate sensor triggered twice overnight (01:10, 03:55)',
        detail:
          'Checked both times; no one on camera. Hold the gate closed and watch it on the 06:30 round.',
        location: 'East Loading Dock',
        ackAfterMinutes: 4,
        ackBy: 'S. Han',
      },
      {
        category: 'guest',
        isCritical: true,
        title: 'Early check-out request — room 512 wants a taxi at 06:45',
        detail: 'Front Desk informed. Confirm the taxi at 06:30.',
        location: 'Tower 1 · Front Desk',
        ackAfterMinutes: 5,
        ackBy: 'S. Han',
      },
      {
        category: 'facility',
        isCritical: false,
        title: 'Boiler 1 pressure normal after the overnight test',
        detail: 'Readings logged in the plant app.',
        location: 'B2 Boiler Room',
        ackAfterMinutes: 6,
        ackBy: 'S. Han',
      },
      {
        category: 'guest',
        isCritical: false,
        title: 'Room-service trays waiting for morning pickup on floor 5',
        detail: 'Housekeeping starts at 07:00.',
        location: 'Tower 1 · Floor 5',
        ackAfterMinutes: 7,
        ackBy: 'S. Han',
      },
      {
        category: 'handover',
        isCritical: false,
        title: 'Radios 7 and 12 are on charge in the security office',
        detail: 'Battery light is green.',
        location: 'Security Office',
        ackAfterMinutes: 8,
        ackBy: 'S. Han',
      },
    ],
  },
  {
    id: 'demo-ho-d',
    dayOffset: -2,
    hour: 18,
    minute: 2,
    shiftDateOffset: -2,
    outgoingShift: 'Day B',
    incomingShift: 'Night A',
    outgoingLead: 'L. Cho',
    incomingLead: 'J. Park',
    status: 'closed',
    closedAfterMinutes: 17,
    items: [
      {
        category: 'security',
        isCritical: true,
        title: 'Door 3 (Staff Entrance) card reader failing intermittently',
        detail:
          'Use Door 2 until engineering replaces the reader. Log every failed badge swipe.',
        location: 'Staff Entrance · Door 3',
        ackAfterMinutes: 6,
        ackBy: 'J. Park',
      },
      {
        category: 'guest',
        isCritical: true,
        title: 'VIP arrival 19:30 — escort only, no photos',
        detail: 'Meet at the porte-cochère. The list is with the Front Desk supervisor.',
        location: 'Main Lobby',
        ackAfterMinutes: 7,
        ackBy: 'J. Park',
      },
      {
        category: 'facility',
        isCritical: false,
        title: 'Cooling tower 1 inspection passed',
        detail: 'Report filed by engineering.',
        location: 'Rooftop',
        ackAfterMinutes: 8,
        ackBy: 'J. Park',
      },
      {
        category: 'facility',
        isCritical: false,
        title: 'Parking barrier battery replaced',
        detail: '',
        location: 'Level B2',
        ackAfterMinutes: 9,
        ackBy: 'J. Park',
      },
      {
        category: 'guest',
        isCritical: false,
        title: 'Group dinner — 70 guests in the Ballroom at 19:00',
        detail: 'Informational only; events team is on site.',
        location: 'Ballroom Foyer',
      },
      {
        category: 'handover',
        isCritical: false,
        title: 'Lost-and-found: child’s stuffed rabbit at the lobby sofa',
        detail: 'Tag #LF-0908 attached.',
        location: 'Front Desk',
        ackAfterMinutes: 10,
        ackBy: 'J. Park',
      },
    ],
  },
  {
    id: 'demo-ho-e',
    dayOffset: -4,
    hour: 6,
    minute: 3,
    shiftDateOffset: -4,
    outgoingShift: 'Night A',
    incomingShift: 'Day B',
    outgoingLead: 'J. Park',
    incomingLead: 'S. Han',
    status: 'closed',
    closedAfterMinutes: 18,
    items: [
      {
        category: 'security',
        isCritical: true,
        title: 'Safe door found ajar on the 03:10 night round',
        detail: 'Closed and locked. Seal re-checked. Report to the security manager if it happens again.',
        location: 'Security Office · Safe Room',
        ackAfterMinutes: 4,
        ackBy: 'S. Han',
      },
      {
        category: 'facility',
        isCritical: false,
        title: 'Loading bay light flicker reported to engineering',
        detail: '',
        location: 'Loading Bay',
        ackAfterMinutes: 5,
        ackBy: 'S. Han',
      },
      {
        category: 'guest',
        isCritical: false,
        title: 'Wake-up call list for 06:00 printed and delivered',
        detail: '',
        location: 'Front Desk',
        ackAfterMinutes: 6,
        ackBy: 'S. Han',
      },
      {
        category: 'handover',
        isCritical: false,
        title: 'New duty phone handed over — charger stays in the office',
        detail: '',
        location: 'Security Office',
      },
    ],
  },
]

function shiftDateFrom(now: Date, offsetDays: number): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function atDay(now: Date, offsetDays: number, hour: number, minute: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays, hour, minute, 0, 0)
}

/**
 * Builds the fictional demo dataset used by the local Sandbox workspace.
 * Everything is invented: no real property, guest, employee, or company data.
 * `is_demo = true` on every handover mirrors the `is_demo` column in db/schema.sql.
 */
export async function buildDemoSeed(now: Date = new Date()): Promise<SandboxData> {
  const handovers: Handover[] = []
  const items: HandoverItem[] = []
  const receipts: Receipt[] = []

  for (const def of SEED_HANDOVERS) {
    const createdAt =
      def.dayOffset === 0 && def.hour === 0
        ? new Date(now.getTime() + def.minute * 60_000)
        : atDay(now, def.dayOffset, def.hour, def.minute)

    const handover: Handover = {
      id: def.id,
      teamId: null,
      siteName: DEMO_SITE,
      teamName: DEMO_TEAM,
      shiftDate: shiftDateFrom(now, def.shiftDateOffset),
      outgoingShift: def.outgoingShift,
      incomingShift: def.incomingShift,
      outgoingLead: def.outgoingLead,
      incomingLead: def.incomingLead,
      status: def.status,
      closedAt: null,
      closedBy: null,
      createdAt: createdAt.toISOString(),
      isDemo: true,
    }

    const handoverItems: HandoverItem[] = []
    for (let index = 0; index < def.items.length; index++) {
      const seedItem = def.items[index]
      const itemId = `${def.id}-item-${String(index + 1).padStart(2, '0')}`
      const base: HandoverItem = {
        id: itemId,
        handoverId: handover.id,
        position: index,
        category: seedItem.category,
        isCritical: seedItem.isCritical,
        title: seedItem.title,
        detail: seedItem.detail,
        location: seedItem.location,
        acknowledgedAt: null,
        acknowledgedBy: null,
        acknowledgedByUserId: seedItem.ackBy ? `demo:${seedItem.ackBy}` : null,
        ackSignature: null,
      }
      if (seedItem.ackAfterMinutes !== undefined && seedItem.ackBy) {
        const ackAt = new Date(createdAt.getTime() + seedItem.ackAfterMinutes * 60_000).toISOString()
        base.acknowledgedAt = ackAt
        base.acknowledgedBy = seedItem.ackBy
        base.ackSignature = await computeAckSignature(base, seedItem.ackBy, ackAt)
      }
      handoverItems.push(base)
      items.push(base)
    }

    if (def.status === 'closed' && def.closedAfterMinutes !== undefined) {
      const closedAt = new Date(createdAt.getTime() + def.closedAfterMinutes * 60_000).toISOString()
      handover.status = 'closed'
      handover.closedAt = closedAt
      handover.closedBy = def.outgoingLead
      const receipt = await issueReceipt(
        handover,
        handoverItems,
        def.outgoingLead,
        closedAt,
        `${def.id}-receipt`,
      )
      receipts.push(receipt)
    }

    handovers.push(handover)
  }

  handovers.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return { version: 1, handovers, items, receipts }
}
