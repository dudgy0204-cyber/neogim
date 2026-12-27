import type {
  Handover,
  HandoverBundle,
  HandoverItem,
  NewHandoverInput,
  Receipt,
  SessionUser,
  TeamInfo,
  WorkspaceMode,
} from '../types.ts'

export class GuardError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GuardError'
  }
}

export class AdapterError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdapterError'
  }
}

export interface BackendAdapter {
  readonly mode: WorkspaceMode
  listBundles(): Promise<HandoverBundle[]>
  getBundle(id: string): Promise<HandoverBundle | null>
  createHandover(input: NewHandoverInput): Promise<HandoverBundle>
  acknowledgeItem(itemId: string, signer: string): Promise<HandoverItem>
  closeHandover(handoverId: string, closedBy: string): Promise<Receipt>
  /** Sandbox only: restore the seeded demo data. */
  reset?(): Promise<void>
}

export interface CloudAuthApi {
  getUser(): Promise<SessionUser | null>
  signUp(email: string, password: string, name: string): Promise<SessionUser>
  signIn(email: string, password: string): Promise<SessionUser>
  signOut(): Promise<void>
  getTeam(): Promise<TeamInfo | null>
  createTeam(name: string, displayName: string): Promise<TeamInfo>
  joinTeam(code: string, displayName: string): Promise<TeamInfo>
}

export interface HandoverRow {
  id: string
  team_id: string | null
  site_name: string
  team_name: string
  shift_date: string
  outgoing_shift: string
  incoming_shift: string
  outgoing_lead: string
  incoming_lead: string
  status: 'open' | 'closed'
  closed_at: string | null
  closed_by: string | null
  created_at: string
  is_demo: boolean
}

export interface BundleParts {
  handover: Handover
  items: HandoverItem[]
}
