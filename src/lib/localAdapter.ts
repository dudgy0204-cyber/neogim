import type { BackendAdapter } from './adapter.ts'
import { AdapterError, GuardError } from './adapter.ts'
import type {
  Handover,
  HandoverBundle,
  HandoverItem,
  NewHandoverInput,
  Receipt,
} from '../types.ts'
import { computeGuard } from './guard.ts'
import { computeAckSignature, issueReceipt } from './receipt.ts'
import { buildDemoSeed, type SandboxData } from './seed.ts'

export const SANDBOX_STORAGE_KEY = 'neogim.sandbox.v1'

function sortItems(items: HandoverItem[]): HandoverItem[] {
  return [...items].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
}

function sortHandovers(handovers: Handover[]): Handover[] {
  return [...handovers].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/**
 * LocalAdapter — the browser "Sandbox" workspace.
 *
 * Same interface as AmplifyAdapter, backed by localStorage and seeded with fictional demo data.
 * It lets every flow (author → sign → close guard → receipt → history) run without an AWS account,
 * and it keeps working even if the cloud backend is paused.
 */
export class LocalAdapter implements BackendAdapter {
  readonly mode = 'sandbox' as const
  private data: SandboxData | null = null
  private loading: Promise<SandboxData> | null = null

  private save(data: SandboxData): void {
    this.data = data
    try {
      localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(data))
    } catch {
      // Storage can be unavailable (private mode, quota). Keep working in memory for this session.
    }
  }

  private async init(): Promise<SandboxData> {
    try {
      const raw = localStorage.getItem(SANDBOX_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as SandboxData
        if (
          parsed &&
          parsed.version === 1 &&
          Array.isArray(parsed.handovers) &&
          Array.isArray(parsed.items) &&
          Array.isArray(parsed.receipts)
        ) {
          return parsed
        }
      }
    } catch {
      // fall through to a fresh seed
    }
    const seeded = await buildDemoSeed(new Date())
    this.save(seeded)
    return seeded
  }

  private async load(): Promise<SandboxData> {
    if (this.data) return this.data
    if (!this.loading) this.loading = this.init()
    this.data = await this.loading
    this.loading = null
    return this.data
  }

  private bundleOf(data: SandboxData, handover: Handover): HandoverBundle {
    return {
      handover,
      items: sortItems(data.items.filter((i) => i.handoverId === handover.id)),
      receipt: data.receipts.find((r) => r.handoverId === handover.id) ?? null,
    }
  }

  async listBundles(): Promise<HandoverBundle[]> {
    const data = await this.load()
    return sortHandovers(data.handovers).map((h) => this.bundleOf(data, h))
  }

  async getBundle(id: string): Promise<HandoverBundle | null> {
    const data = await this.load()
    const handover = data.handovers.find((h) => h.id === id)
    return handover ? this.bundleOf(data, handover) : null
  }

  async createHandover(input: NewHandoverInput): Promise<HandoverBundle> {
    const data = await this.load()
    if (input.items.length === 0) throw new AdapterError('Add at least one checklist item.')

    const nowIso = new Date().toISOString()
    const handover: Handover = {
      id: crypto.randomUUID(),
      teamId: input.teamId,
      siteName: input.siteName.trim(),
      teamName: input.teamName.trim(),
      shiftDate: input.shiftDate,
      outgoingShift: input.outgoingShift.trim(),
      incomingShift: input.incomingShift.trim(),
      outgoingLead: input.outgoingLead.trim(),
      incomingLead: input.incomingLead.trim(),
      status: 'open',
      closedAt: null,
      closedBy: null,
      createdAt: nowIso,
      isDemo: input.isDemo,
    }

    const newItems: HandoverItem[] = input.items.map((item, index) => ({
      id: crypto.randomUUID(),
      handoverId: handover.id,
      position: index,
      category: item.category,
      isCritical: item.isCritical,
      title: item.title.trim(),
      detail: item.detail.trim(),
      location: item.location.trim(),
      acknowledgedAt: null,
      acknowledgedBy: null,
      acknowledgedByUserId: null,
      ackSignature: null,
    }))

    const next: SandboxData = {
      ...data,
      handovers: [handover, ...data.handovers],
      items: [...data.items, ...newItems],
    }
    this.save(next)
    return { handover, items: newItems, receipt: null }
  }

  async acknowledgeItem(itemId: string, signer: string): Promise<HandoverItem> {
    const data = await this.load()
    const name = signer.trim()
    if (!name) throw new AdapterError('Enter who is signing this acknowledgement.')

    const item = data.items.find((i) => i.id === itemId)
    if (!item) throw new AdapterError('Item not found.')
    const handover = data.handovers.find((h) => h.id === item.handoverId)
    if (!handover) throw new AdapterError('Handover not found.')
    if (handover.status !== 'open') {
      throw new AdapterError('This handover is closed. Acknowledgements are locked.')
    }
    if (item.acknowledgedAt !== null) {
      throw new AdapterError('This item is already acknowledged. Signatures cannot be changed.')
    }

    const acknowledgedAt = new Date().toISOString()
    const signature = await computeAckSignature(item, name, acknowledgedAt)
    const updated: HandoverItem = {
      ...item,
      acknowledgedAt,
      acknowledgedBy: name,
      acknowledgedByUserId: 'sandbox:local',
      ackSignature: signature,
    }
    const next: SandboxData = {
      ...data,
      items: data.items.map((i) => (i.id === itemId ? updated : i)),
    }
    this.save(next)
    return updated
  }

  async closeHandover(handoverId: string, closedBy: string): Promise<Receipt> {
    const data = await this.load()
    const handover = data.handovers.find((h) => h.id === handoverId)
    if (!handover) throw new AdapterError('Handover not found.')
    const existing = data.receipts.find((r) => r.handoverId === handoverId)
    if (handover.status === 'closed' && existing) return existing

    const items = sortItems(data.items.filter((i) => i.handoverId === handoverId))
    const guard = computeGuard(handover, items)
    if (guard.blocked) throw new GuardError(guard.blockedReason ?? 'Close blocked.')

    const issuedAt = new Date().toISOString()
    const issuer = closedBy.trim() || handover.outgoingLead
    const receipt = await issueReceipt(handover, items, issuer, issuedAt)
    const closed: Handover = {
      ...handover,
      status: 'closed',
      closedAt: issuedAt,
      closedBy: issuer,
    }
    const next: SandboxData = {
      ...data,
      handovers: data.handovers.map((h) => (h.id === handoverId ? closed : h)),
      receipts: [...data.receipts, receipt],
    }
    this.save(next)
    return receipt
  }

  async reset(): Promise<void> {
    const seeded = await buildDemoSeed(new Date())
    this.save(seeded)
  }
}

export const localAdapter = new LocalAdapter()
