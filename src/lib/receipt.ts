import type { Handover, HandoverItem, Receipt, ReceiptSignature } from '../types.ts'

/**
 * Deterministic hashing for acknowledgements and receipts.
 *
 * Every acknowledgement stores contact [handoverId, itemId, category, criticality, title, signer, time].
 * Every receipt stores contact [handover fields, issuedAt, ordered item lines with signature or UNSIGNED].
 * Both are hashed with SHA-256 (Web Crypto) so a receipt can be re-verified offline from the stored rows.
 */

const encoder = new TextEncoder()

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function clean(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

export function ackCanonical(
  item: Pick<HandoverItem, 'handoverId' | 'id' | 'category' | 'isCritical' | 'title'>,
  signer: string,
  acknowledgedAt: string,
): string {
  return [
    'neogim-ack-v1',
    item.handoverId,
    item.id,
    item.category,
    item.isCritical ? 'critical' : 'normal',
    clean(item.title),
    clean(signer),
    acknowledgedAt,
  ].join('|')
}

export async function computeAckSignature(
  item: Pick<HandoverItem, 'handoverId' | 'id' | 'category' | 'isCritical' | 'title'>,
  signer: string,
  acknowledgedAt: string,
): Promise<string> {
  return sha256Hex(ackCanonical(item, signer, acknowledgedAt))
}

function sortItems(items: HandoverItem[]): HandoverItem[] {
  return [...items].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
}

export type ReceiptHeader = Pick<
  Handover,
  | 'id'
  | 'siteName'
  | 'teamName'
  | 'shiftDate'
  | 'outgoingShift'
  | 'incomingShift'
  | 'outgoingLead'
  | 'incomingLead'
>

export function receiptCanonical(
  handover: ReceiptHeader,
  items: HandoverItem[],
  issuedAt: string,
): string {
  const lines = sortItems(items).map((i) =>
    [
      i.position,
      i.id,
      i.category,
      i.isCritical ? 'critical' : 'normal',
      clean(i.title),
      i.ackSignature ?? 'UNSIGNED',
    ].join(':'),
  )
  return [
    'neogim-receipt-v1',
    handover.id,
    clean(handover.siteName),
    clean(handover.teamName),
    handover.shiftDate,
    clean(handover.outgoingShift),
    clean(handover.incomingShift),
    clean(handover.outgoingLead),
    clean(handover.incomingLead),
    issuedAt,
    ...lines,
  ].join('\n')
}

export async function computeReceiptRoot(
  handover: ReceiptHeader,
  items: HandoverItem[],
  issuedAt: string,
): Promise<string> {
  return sha256Hex(receiptCanonical(handover, items, issuedAt))
}

export function receiptNumberFor(issuedAt: string, rootHash: string): string {
  const d = new Date(issuedAt)
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(
    d.getUTCDate(),
  ).padStart(2, '0')}`
  return `NG-${ymd}-${rootHash.slice(0, 6).toUpperCase()}`
}

export function buildChain(items: HandoverItem[]): ReceiptSignature[] {
  return sortItems(items)
    .filter((i) => i.acknowledgedAt !== null && i.acknowledgedBy !== null && i.ackSignature !== null)
    .map((i) => ({
      itemId: i.id,
      position: i.position,
      category: i.category,
      isCritical: i.isCritical,
      title: i.title,
      acknowledgedBy: i.acknowledgedBy as string,
      acknowledgedAt: i.acknowledgedAt as string,
      ackSignature: i.ackSignature as string,
    }))
}

/** Builds a receipt for an already-guarded handover. `issuedAt` is an ISO timestamp. */
export async function issueReceipt(
  handover: Handover,
  items: HandoverItem[],
  issuedBy: string,
  issuedAt: string = new Date().toISOString(),
  id: string = crypto.randomUUID(),
): Promise<Receipt> {
  const rootHash = await computeReceiptRoot(handover, items, issuedAt)
  return {
    id,
    handoverId: handover.id,
    receiptNumber: receiptNumberFor(issuedAt, rootHash),
    issuedAt,
    issuedBy,
    rootHash,
    itemCount: items.length,
    criticalCount: items.filter((i) => i.isCritical).length,
    signedCount: items.filter((i) => i.ackSignature !== null).length,
    chain: buildChain(items),
  }
}

export interface ReceiptItemCheck {
  itemId: string
  title: string
  acknowledged: boolean
  ok: boolean
  reason: string | null
}

export interface ReceiptVerification {
  ok: boolean
  rootOk: boolean
  expectedRoot: string
  storedRoot: string
  checks: ReceiptItemCheck[]
  problems: string[]
}

/** Recomputes every acknowledgement signature and the root hash from the stored rows. */
export async function verifyReceipt(
  handover: Handover,
  items: HandoverItem[],
  receipt: Receipt,
): Promise<ReceiptVerification> {
  const problems: string[] = []
  const checks: ReceiptItemCheck[] = []
  const chainById = new Map(receipt.chain.map((c) => [c.itemId, c]))

  for (const item of sortItems(items)) {
    if (item.acknowledgedAt === null || item.acknowledgedBy === null || item.ackSignature === null) {
      checks.push({
        itemId: item.id,
        title: item.title,
        acknowledged: false,
        ok: true,
        reason: null,
      })
      if (item.isCritical) problems.push(`Critical item "${item.title}" has no acknowledgement`)
      continue
    }
    const expected = await computeAckSignature(item, item.acknowledgedBy, item.acknowledgedAt)
    const ok = expected === item.ackSignature
    const inChain = chainById.has(item.id)
    checks.push({
      itemId: item.id,
      title: item.title,
      acknowledged: true,
      ok: ok && inChain,
      reason: !ok
        ? 'Signature does not match this item, signer, or time'
        : !inChain
          ? 'Acknowledgement is missing from the receipt chain'
          : null,
    })
    if (!ok) problems.push(`Signature mismatch on "${item.title}"`)
    if (!inChain) problems.push(`"${item.title}" is not in the receipt chain`)
  }

  const expectedRoot = await computeReceiptRoot(handover, items, receipt.issuedAt)
  const rootOk = expectedRoot === receipt.rootHash
  if (!rootOk) problems.push('Receipt root hash does not match the stored handover and items')

  return {
    ok: rootOk && problems.length === 0,
    rootOk,
    expectedRoot,
    storedRoot: receipt.rootHash,
    checks,
    problems,
  }
}

export function shortHash(hash: string, head = 8, tail = 4): string {
  if (hash.length <= head + tail + 1) return hash
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`
}

export function groupHash(hash: string, size = 4): string {
  return hash.replace(new RegExp(`(.{${size}})`, 'g'), '$1 ').trim()
}

/** Markdown export of a receipt (for clipboard / reports). */
export function receiptMarkdown(handover: Handover, items: HandoverItem[], receipt: Receipt): string {
  const lines: string[] = []
  lines.push(`# Handover Receipt ${receipt.receiptNumber}`)
  lines.push('')
  lines.push(`- **Site:** ${handover.siteName}`)
  lines.push(`- **Team:** ${handover.teamName}`)
  lines.push(`- **Shift date:** ${handover.shiftDate}`)
  lines.push(`- **Shift change:** ${handover.outgoingShift} → ${handover.incomingShift}`)
  lines.push(`- **Outgoing lead:** ${handover.outgoingLead}`)
  lines.push(`- **Incoming lead:** ${handover.incomingLead || '—'}`)
  lines.push(`- **Issued at:** ${receipt.issuedAt}`)
  lines.push(`- **Issued by:** ${receipt.issuedBy}`)
  lines.push(`- **Items:** ${receipt.itemCount} total · ${receipt.criticalCount} critical · ${receipt.signedCount} signed`)
  lines.push(`- **Root hash (SHA-256):** \`${receipt.rootHash}\``)
  lines.push('')
  lines.push('## Items')
  for (const item of sortItems(items)) {
    const mark = item.isCritical ? '**CRITICAL**' : 'normal'
    lines.push('')
    lines.push(`### ${item.position}. [${item.category}] ${item.title} (${mark})`)
    if (item.location) lines.push(`- Location: ${item.location}`)
    if (item.detail) lines.push(`- Detail: ${item.detail}`)
    if (item.acknowledgedAt && item.acknowledgedBy && item.ackSignature) {
      lines.push(`- Acknowledged by **${item.acknowledgedBy}** at \`${item.acknowledgedAt}\``)
      lines.push(`- Signature: \`${item.ackSignature}\``)
    } else {
      lines.push('- Not acknowledged (informational item)')
    }
  }
  lines.push('')
  lines.push('_Verify: recompute SHA-256 of the canonical strings defined in `src/lib/receipt.ts`._')
  return lines.join('\n')
}
