import type { BackendClient } from '@aws-amplifygen3/backend-client-js'
import type { BackendAdapter, CloudAuthApi, HandoverRow } from './adapter.ts'
import { AdapterError, GuardError } from './adapter.ts'
import type {
  Category,
  Handover,
  HandoverBundle,
  HandoverItem,
  NewHandoverInput,
  Receipt,
  SessionUser,
  TeamInfo,
} from '../types.ts'
import { AMPLIFY_ENV } from './env.ts'
import { toIsoTimestamp } from './format.ts'
import { computeGuard } from './guard.ts'
import { computeAckSignature, issueReceipt } from './receipt.ts'

/**
 * AmplifyAdapter — the "Team workspace" backed by an AWS Amplify Gen 3 backend branch.
 *
 * Backend surface (see db/schema.sql):
 *   - PostgreSQL 17 tables:  teams · team_members · shift_handovers · handover_items · receipts
 *   - Better Auth (email + password) at /auth, Data API at /rest (PostgREST-compatible)
 *   - Row-level security: rows are visible only to members of the same team (private.team_ids()).
 *     Anonymous requests (publishable key only) can read rows flagged is_demo = true and nothing else.
 *
 * The browser only ever holds the publishable key (anon role). Every mutation is checked by RLS,
 * and the close-shift guard is enforced again by a BEFORE UPDATE trigger in Postgres.
 *
 * NOTE: this adapter is type-checked and built as part of the scaffold; it has not been run against
 * a live AWS backend yet (AWS sign-up and deployment are intentionally out of scope for this task).
 */

let clientPromise: Promise<BackendClient> | null = null

async function getClient(): Promise<BackendClient> {
  if (!AMPLIFY_ENV.configured) {
    throw new AdapterError(
      'The Amplify backend is not configured in this build. Set AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY, or keep using the Sandbox workspace.',
    )
  }
  if (!clientPromise) {
    clientPromise = import('@aws-amplifygen3/backend-client-js').then((mod) =>
      mod.createClient(AMPLIFY_ENV.url, AMPLIFY_ENV.publishableKey, {
        db: { timeout: 20000 },
      }),
    )
  }
  return clientPromise
}

export function describeError(error: unknown): string {
  if (!error) return 'Unknown error'
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  const e = error as { message?: string; code?: string; details?: string; hint?: string }
  return e.message ?? e.details ?? e.code ?? JSON.stringify(error)
}

function toHandover(row: HandoverRow): Handover {
  return {
    id: row.id,
    teamId: row.team_id,
    siteName: row.site_name,
    teamName: row.team_name,
    shiftDate: row.shift_date,
    outgoingShift: row.outgoing_shift,
    incomingShift: row.incoming_shift,
    outgoingLead: row.outgoing_lead,
    incomingLead: row.incoming_lead ?? '',
    status: row.status,
    closedAt: toIsoTimestamp(row.closed_at),
    closedBy: row.closed_by,
    createdAt: toIsoTimestamp(row.created_at) ?? row.created_at,
    isDemo: row.is_demo,
  }
}

// The Data API rows are untyped (Database = any in createClient), so keep row mappers tolerant.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

function toItem(row: Row): HandoverItem {
  return {
    id: String(row.id),
    handoverId: row.handover_id,
    position: Number(row.position ?? 0),
    category: row.category as Category,
    isCritical: Boolean(row.is_critical),
    title: row.title ?? '',
    detail: row.detail ?? '',
    location: row.location ?? '',
    acknowledgedAt: toIsoTimestamp(row.acknowledged_at),
    acknowledgedBy: row.acknowledged_by ?? null,
    acknowledgedByUserId: row.acknowledged_by_user ?? null,
    ackSignature: row.ack_signature ?? null,
  }
}

function toReceipt(row: Row): Receipt {
  return {
    id: row.id,
    handoverId: row.handover_id,
    receiptNumber: row.receipt_number,
    issuedAt: toIsoTimestamp(row.issued_at) ?? String(row.issued_at ?? ''),
    issuedBy: row.issued_by,
    rootHash: row.root_hash,
    itemCount: row.item_count,
    criticalCount: row.critical_count,
    signedCount: row.signed_count,
    chain: row.chain ?? [],
  }
}

function check<T>(result: { data: T; error: unknown }, context: string): T {
  if (result.error) throw new AdapterError(`${context}: ${describeError(result.error)}`)
  return result.data
}

export class AmplifyAdapter implements BackendAdapter {
  readonly mode = 'amplify' as const

  async listBundles(): Promise<HandoverBundle[]> {
    const backend = await getClient()
    const handoverRows = check(
      await backend
        .from('shift_handovers')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
      'Could not load handovers',
    ) as Row[]
    const handovers = (handoverRows ?? []).map((r) => toHandover(r as unknown as HandoverRow))
    if (handovers.length === 0) return []

    const ids = handovers.map((h) => h.id)
    const itemRows = check(
      await backend
        .from('handover_items')
        .select('*')
        .in('handover_id', ids)
        .order('position', { ascending: true })
        .limit(1000),
      'Could not load checklist items',
    ) as Row[]
    const receiptRows = check(
      await backend.from('receipts').select('*').in('handover_id', ids).limit(1000),
      'Could not load receipts',
    ) as Row[]

    const items = (itemRows ?? []).map(toItem)
    const receipts = (receiptRows ?? []).map(toReceipt)

    return handovers.map((handover) => ({
      handover,
      items: items
        .filter((i) => i.handoverId === handover.id)
        .sort((a, b) => a.position - b.position),
      receipt: receipts.find((r) => r.handoverId === handover.id) ?? null,
    }))
  }

  async getBundle(id: string): Promise<HandoverBundle | null> {
    const backend = await getClient()
    const handoverRows = check(
      await backend.from('shift_handovers').select('*').eq('id', id).limit(1),
      'Could not load the handover',
    ) as Row[]
    if (!handoverRows || handoverRows.length === 0) return null
    const handover = toHandover(handoverRows[0] as unknown as HandoverRow)

    const itemRows = check(
      await backend
        .from('handover_items')
        .select('*')
        .eq('handover_id', id)
        .order('position', { ascending: true })
        .limit(500),
      'Could not load checklist items',
    ) as Row[]
    const receiptRows = check(
      await backend.from('receipts').select('*').eq('handover_id', id).limit(1),
      'Could not load the receipt',
    ) as Row[]

    return {
      handover,
      items: (itemRows ?? []).map(toItem),
      receipt: receiptRows && receiptRows.length > 0 ? toReceipt(receiptRows[0]) : null,
    }
  }

  async createHandover(input: NewHandoverInput): Promise<HandoverBundle> {
    const backend = await getClient()
    if (!input.teamId) throw new AdapterError('Create or join a team before publishing a handover.')
    if (input.items.length === 0) throw new AdapterError('Add at least one checklist item.')

    const inserted = check(
      await backend
        .from('shift_handovers')
        .insert({
          team_id: input.teamId,
          site_name: input.siteName.trim(),
          team_name: input.teamName.trim(),
          shift_date: input.shiftDate,
          outgoing_shift: input.outgoingShift.trim(),
          incoming_shift: input.incomingShift.trim(),
          outgoing_lead: input.outgoingLead.trim(),
          incoming_lead: input.incomingLead.trim(),
          is_demo: false,
        })
        .select()
        .single(),
      'Could not create the handover',
    ) as Row

    const handover = toHandover(inserted as unknown as HandoverRow)
    const itemPayload = input.items.map((item, index) => ({
      handover_id: handover.id,
      position: index,
      category: item.category,
      is_critical: item.isCritical,
      title: item.title.trim(),
      detail: item.detail.trim(),
      location: item.location.trim(),
    }))
    const insertedItems = check(
      await backend.from('handover_items').insert(itemPayload).select(),
      'Could not save the checklist items',
    ) as Row[]

    return {
      handover,
      items: (insertedItems ?? []).map(toItem).sort((a, b) => a.position - b.position),
      receipt: null,
    }
  }

  async acknowledgeItem(itemId: string, signer: string): Promise<HandoverItem> {
    const backend = await getClient()
    const name = signer.trim()
    if (!name) throw new AdapterError('Enter who is signing this acknowledgement.')

    const itemRows = check(
      await backend.from('handover_items').select('*').eq('id', itemId).limit(1),
      'Could not load the item',
    ) as Row[]
    if (!itemRows || itemRows.length === 0) throw new AdapterError('Item not found.')
    const item = toItem(itemRows[0])
    if (item.acknowledgedAt !== null) {
      throw new AdapterError('This item is already acknowledged. Signatures cannot be changed.')
    }

    const handoverRows = check(
      await backend.from('shift_handovers').select('*').eq('id', item.handoverId).limit(1),
      'Could not load the handover',
    ) as Row[]
    if (!handoverRows || handoverRows.length === 0) throw new AdapterError('Handover not found.')
    if (handoverRows[0].status !== 'open') {
      throw new AdapterError('This handover is closed. Acknowledgements are locked.')
    }

    const user = await cloudAuth.getUser()
    if (!user) throw new AdapterError('Sign in to acknowledge a handover.')

    const acknowledgedAt = new Date().toISOString()
    const ackSignature = await computeAckSignature(item, name, acknowledgedAt)

    const updatedRows = check(
      await backend
        .from('handover_items')
        .update({
          acknowledged_at: acknowledgedAt,
          acknowledged_by: name,
          acknowledged_by_user: user.id,
          ack_signature: ackSignature,
        })
        .eq('id', itemId)
        .select(),
      'Could not record the acknowledgement',
    ) as Row[]

    if (!updatedRows || updatedRows.length === 0) {
      throw new AdapterError('The acknowledgement was not saved. Check your team membership and retry.')
    }
    return toItem(updatedRows[0])
  }

  async closeHandover(handoverId: string, closedBy: string): Promise<Receipt> {
    const backend = await getClient()
    const bundle = await this.getBundle(handoverId)
    if (!bundle) throw new AdapterError('Handover not found.')
    if (bundle.handover.status === 'closed' && bundle.receipt) return bundle.receipt

    const guard = computeGuard(bundle.handover, bundle.items)
    if (guard.blocked) throw new GuardError(guard.blockedReason ?? 'Close blocked.')

    const issuedAt = new Date().toISOString()
    const issuer = closedBy.trim() || bundle.handover.outgoingLead
    const receipt = await issueReceipt(bundle.handover, bundle.items, issuer, issuedAt)

    // 1) Close the handover. The DB trigger guard_close_shift() rejects this update if any
    //    critical item is still unacknowledged, even if the client check above were bypassed.
    check(
      await backend
        .from('shift_handovers')
        .update({ status: 'closed', closed_at: issuedAt, closed_by: issuer })
        .eq('id', handoverId)
        .select(),
      'Could not close the handover',
    )

    // 2) Append the receipt (receipts are append-only: no update/delete grant exists).
    check(
      await backend
        .from('receipts')
        .insert({
          id: receipt.id,
          handover_id: receipt.handoverId,
          receipt_number: receipt.receiptNumber,
          issued_at: receipt.issuedAt,
          issued_by: receipt.issuedBy,
          root_hash: receipt.rootHash,
          item_count: receipt.itemCount,
          critical_count: receipt.criticalCount,
          signed_count: receipt.signedCount,
          chain: receipt.chain,
        })
        .select()
        .single(),
      'Could not store the receipt',
    )

    return receipt
  }
}

class AmplifyCloudAuth implements CloudAuthApi {
  async getUser(): Promise<SessionUser | null> {
    const backend = await getClient()
    const { data, error } = await backend.auth.getSession()
    if (error) return null
    // Amplify Gen 3 SDK shape: data = { session } where session is null when signed out.
    const session = (data as { session?: { user?: SessionUser } | null } | null)?.session
    const user = session?.user
    if (!user) return null
    return { id: user.id, email: user.email, name: user.name ?? '' }
  }

  async signUp(email: string, password: string, name: string): Promise<SessionUser> {
    const backend = await getClient()
    const { error } = await backend.auth.signUp.email({ email, password, name })
    if (error) throw new AdapterError(describeError(error))
    // Sign in explicitly so the session is established even if the backend requires email verification settings changes.
    return this.signIn(email, password)
  }

  async signIn(email: string, password: string): Promise<SessionUser> {
    const backend = await getClient()
    const { error } = await backend.auth.signIn.email({ email, password })
    if (error) throw new AdapterError(describeError(error))
    const user = await this.getUser()
    if (!user) throw new AdapterError('Sign-in succeeded but no session was created. Try again.')
    return user
  }

  async signOut(): Promise<void> {
    const backend = await getClient()
    await backend.auth.signOut()
  }

  async getTeam(): Promise<TeamInfo | null> {
    const backend = await getClient()
    const user = await this.getUser()
    if (!user) return null
    const members = check(
      await backend
        .from('team_members')
        .select('team_id, display_name, role')
        .eq('user_id', user.id)
        .limit(1),
      'Could not load your membership',
    ) as Row[]
    if (!members || members.length === 0) return null
    const member = members[0]
    const teams = check(
      await backend
        .from('teams')
        .select('id, name, join_code')
        .eq('id', member.team_id)
        .limit(1),
      'Could not load your team',
    ) as Row[]
    if (!teams || teams.length === 0) return null
    const team = teams[0]
    return {
      id: team.id,
      name: team.name,
      joinCode: team.join_code,
      displayName: member.display_name,
      role: member.role === 'lead' ? 'lead' : 'member',
    }
  }

  async createTeam(name: string, displayName: string): Promise<TeamInfo> {
    const backend = await getClient()
    const result = check(
      await backend.rpc('create_team', { p_name: name, p_display_name: displayName }),
      'Could not create the team',
    ) as Row | Row[]
    const team = Array.isArray(result) ? result[0] : result
    if (!team) throw new AdapterError('The team was not created.')
    return {
      id: team.id,
      name: team.name,
      joinCode: team.join_code,
      displayName,
      role: 'lead',
    }
  }

  async joinTeam(code: string, displayName: string): Promise<TeamInfo> {
    const backend = await getClient()
    const result = check(
      await backend.rpc('join_team', { p_code: code, p_display_name: displayName }),
      'Could not join the team',
    ) as Row | Row[]
    const team = Array.isArray(result) ? result[0] : result
    if (!team) throw new AdapterError('The team was not found.')
    return {
      id: team.id,
      name: team.name,
      joinCode: team.join_code,
      displayName,
      role: 'member',
    }
  }
}

export const amplifyAdapter = new AmplifyAdapter()
export const cloudAuth = new AmplifyCloudAuth()
