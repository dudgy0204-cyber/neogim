export type Category = 'security' | 'facility' | 'guest' | 'handover'

export type HandoverStatus = 'open' | 'closed'

export interface HandoverItem {
  id: string
  handoverId: string
  position: number
  category: Category
  isCritical: boolean
  title: string
  detail: string
  location: string
  /** ISO-8601 timestamp recorded when the incoming shift signs. `null` = not acknowledged. */
  acknowledgedAt: string | null
  /** Display name typed by the signer (e.g. the incoming shift lead). */
  acknowledgedBy: string | null
  /** Account id of the signer (auth.uid() in the Amplify backend). */
  acknowledgedByUserId: string | null
  /** SHA-256 hex over the canonical acknowledgement string (see lib/receipt.ts). */
  ackSignature: string | null
}

export interface Handover {
  id: string
  teamId: string | null
  siteName: string
  teamName: string
  /** YYYY-MM-DD */
  shiftDate: string
  outgoingShift: string
  incomingShift: string
  outgoingLead: string
  incomingLead: string
  status: HandoverStatus
  closedAt: string | null
  closedBy: string | null
  createdAt: string
  isDemo: boolean
}

export interface ReceiptSignature {
  itemId: string
  position: number
  category: Category
  isCritical: boolean
  title: string
  acknowledgedBy: string
  acknowledgedAt: string
  ackSignature: string
}

export interface Receipt {
  id: string
  handoverId: string
  receiptNumber: string
  issuedAt: string
  issuedBy: string
  rootHash: string
  itemCount: number
  criticalCount: number
  signedCount: number
  chain: ReceiptSignature[]
}

export interface HandoverBundle {
  handover: Handover
  items: HandoverItem[]
  receipt: Receipt | null
}

export interface NewItemInput {
  category: Category
  isCritical: boolean
  title: string
  detail: string
  location: string
}

export interface NewHandoverInput {
  teamId: string | null
  siteName: string
  teamName: string
  shiftDate: string
  outgoingShift: string
  incomingShift: string
  outgoingLead: string
  incomingLead: string
  items: NewItemInput[]
  isDemo: boolean
}

export interface TeamInfo {
  id: string
  name: string
  joinCode: string
  displayName: string
  role: 'lead' | 'member'
}

export interface SessionUser {
  id: string
  email: string
  name: string
}

export type WorkspaceMode = 'sandbox' | 'amplify'
