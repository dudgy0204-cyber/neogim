import test from 'node:test'
import assert from 'node:assert/strict'
import { computeGuard } from '../src/lib/guard.ts'
import {
  computeAckSignature,
  computeReceiptRoot,
  issueReceipt,
  receiptNumberFor,
  verifyReceipt,
} from '../src/lib/receipt.ts'
import { buildDemoSeed } from '../src/lib/seed.ts'
import { toIsoTimestamp } from '../src/lib/format.ts'
import type { Handover, HandoverItem } from '../src/types.ts'

function makeHandover(overrides: Partial<Handover> = {}): Handover {
  return {
    id: 'ho-test',
    teamId: null,
    siteName: 'Test Site',
    teamName: 'Test Team',
    shiftDate: '2026-12-27',
    outgoingShift: 'Night A',
    incomingShift: 'Day B',
    outgoingLead: 'O. Lead',
    incomingLead: 'I. Lead',
    status: 'open',
    closedAt: null,
    closedBy: null,
    createdAt: '2026-12-27T06:00:00.000Z',
    isDemo: true,
    ...overrides,
  }
}

function makeItem(id: string, overrides: Partial<HandoverItem> = {}): HandoverItem {
  return {
    id,
    handoverId: 'ho-test',
    position: 0,
    category: 'security',
    isCritical: true,
    title: `Item ${id}`,
    detail: '',
    location: '',
    acknowledgedAt: null,
    acknowledgedBy: null,
    acknowledgedByUserId: null,
    ackSignature: null,
    ...overrides,
  }
}

test('guard blocks closing while a critical item is unsigned', () => {
  const handover = makeHandover()
  const items = [
    makeItem('1'),
    makeItem('2', { acknowledgedAt: '2026-12-27T06:05:00.000Z', acknowledgedBy: 'I. Lead', ackSignature: 'a'.repeat(64) }),
    makeItem('3', { isCritical: false }),
  ]
  const guard = computeGuard(handover, items)
  assert.equal(guard.criticalTotal, 2)
  assert.equal(guard.criticalAcked, 1)
  assert.equal(guard.criticalPending, 1)
  assert.equal(guard.blocked, true)
  assert.equal(guard.canClose, false)
  assert.match(guard.blockedReason ?? '', /1 critical item/)
})

test('guard allows closing when every critical item is signed, even with unsigned normal items', () => {
  const handover = makeHandover()
  const items = [
    makeItem('1', { acknowledgedAt: '2026-12-27T06:05:00.000Z', acknowledgedBy: 'I. Lead', ackSignature: 'b'.repeat(64) }),
    makeItem('2', { isCritical: false }),
    makeItem('3', { isCritical: false }),
  ]
  const guard = computeGuard(handover, items)
  assert.equal(guard.criticalPending, 0)
  assert.equal(guard.blocked, false)
  assert.equal(guard.canClose, true)
  assert.equal(guard.blockedReason, null)
})

test('closed handovers are neither blocked nor closable again', () => {
  const handover = makeHandover({ status: 'closed', closedAt: '2026-12-27T06:22:00.000Z', closedBy: 'O. Lead' })
  const guard = computeGuard(handover, [makeItem('1')])
  assert.equal(guard.blocked, false)
  assert.equal(guard.canClose, false)
})

test('acknowledgement signature is deterministic and binds signer, time, and title', async () => {
  const item = makeItem('1')
  const at = '2026-12-27T06:05:00.000Z'
  const sig1 = await computeAckSignature(item, 'S. Han', at)
  const sig2 = await computeAckSignature(item, 'S. Han', at)
  const sig3 = await computeAckSignature(item, 'J. Park', at)
  const sig4 = await computeAckSignature({ ...item, title: 'Changed title' }, 'S. Han', at)
  assert.match(sig1, /^[0-9a-f]{64}$/)
  assert.equal(sig1, sig2)
  assert.notEqual(sig1, sig3)
  assert.notEqual(sig1, sig4)
})

test('receipt verifies, and tampering with a signed item breaks verification', async () => {
  const handover = makeHandover()
  const at = '2026-12-27T06:05:00.000Z'
  const signedAt = '2026-12-27T06:20:00.000Z'
  const rawItems = [makeItem('1'), makeItem('2', { isCritical: false })]
  const items: HandoverItem[] = []
  for (const raw of rawItems) {
    items.push({
      ...raw,
      acknowledgedAt: at,
      acknowledgedBy: 'S. Han',
      acknowledgedByUserId: 'user-1',
      ackSignature: await computeAckSignature(raw, 'S. Han', at),
    })
  }
  const receipt = await issueReceipt(handover, items, 'J. Park', signedAt)
  assert.match(receipt.receiptNumber, /^NG-\d{8}-[0-9A-F]{6}$/)
  assert.equal(receipt.receiptNumber, receiptNumberFor(signedAt, receipt.rootHash))
  assert.equal(receipt.criticalCount, 1)
  assert.equal(receipt.signedCount, 2)

  const good = await verifyReceipt(handover, items, receipt)
  assert.equal(good.ok, true)
  assert.equal(good.rootOk, true)

  const tamperedTitle = items.map((i) => (i.id === '1' ? { ...i, title: 'Something friendlier' } : i))
  const badTitle = await verifyReceipt(handover, tamperedTitle, receipt)
  assert.equal(badTitle.ok, false)

  const tamperedSig = items.map((i) => (i.id === '1' ? { ...i, acknowledgedBy: 'Someone Else' } : i))
  const badSig = await verifyReceipt(handover, tamperedSig, receipt)
  assert.equal(badSig.ok, false)
})

test('demo seed is fictional, flagged is_demo, and every closed handover has a valid receipt', async () => {
  const now = new Date('2026-12-27T09:00:00.000Z')
  const seed = await buildDemoSeed(now)
  assert.equal(seed.handovers.length, 5)
  assert.equal(seed.handovers.every((h) => h.isDemo), true)

  const open = seed.handovers.filter((h) => h.status === 'open')
  const closed = seed.handovers.filter((h) => h.status === 'closed')
  assert.equal(open.length, 2)
  assert.equal(closed.length, 3)
  assert.equal(seed.receipts.length, 3)

  const hero = seed.handovers.find((h) => h.id === 'demo-ho-a')
  assert.ok(hero)
  const heroItems = seed.items.filter((i) => i.handoverId === 'demo-ho-a')
  const heroGuard = computeGuard(hero, heroItems)
  assert.equal(heroGuard.criticalTotal, 4)
  assert.equal(heroGuard.criticalPending, 4)
  assert.equal(heroGuard.blocked, true)

  for (const handover of closed) {
    const items = seed.items.filter((i) => i.handoverId === handover.id)
    const receipt = seed.receipts.find((r) => r.handoverId === handover.id)
    assert.ok(receipt, `receipt for ${handover.id}`)
    const verification = await verifyReceipt(handover, items, receipt)
    assert.equal(verification.ok, true, `verification for ${handover.id}`)
    assert.equal(computeGuard(handover, items).blocked, false)
  }
})

test('receipt root hash changes when the issue time changes', async () => {
  const handover = makeHandover()
  const items = [makeItem('1', { acknowledgedAt: '2026-12-27T06:05:00.000Z', acknowledgedBy: 'S. Han', ackSignature: 'c'.repeat(64) })]
  const a = await computeReceiptRoot(handover, items, '2026-12-27T06:20:00.000Z')
  const b = await computeReceiptRoot(handover, items, '2026-12-27T06:21:00.000Z')
  assert.notEqual(a, b)
})

test('a receipt signed over Date#toISOString() still verifies after the database returns +00:00 timestamps', async () => {
  // Live Amplify Gen 3 preview: PostgreSQL returned "2026-12-27T10:25:40.374+00:00" while the
  // signature had been computed over "2026-12-27T10:25:40.374Z", so the cloud receipt failed
  // verification until the adapter normalised timestamps back to the ISO "Z" form.
  const signedAt = '2026-12-27T10:25:40.374Z'
  const issuedAt = '2026-12-27T10:25:47.937Z'
  const handover = makeHandover({ id: 'a0b0ec4e-1305-44b7-a198-8d612d27d672', isDemo: false })
  const base = makeItem('7', { handoverId: handover.id, title: 'Fire panel fault on B2' })
  const sig = await computeAckSignature(base, 'Sam Han', signedAt)
  const signedItem: HandoverItem = { ...base, acknowledgedAt: signedAt, acknowledgedBy: 'Sam Han', ackSignature: sig }
  const receipt = await issueReceipt(handover, [signedItem], 'Sam Han', issuedAt)
  assert.equal(toIsoTimestamp('2026-12-27T10:25:40.374+00:00'), signedAt)
  assert.equal(toIsoTimestamp('2026-12-27T10:25:47.937+00:00'), issuedAt)
  // what the Data API returns for the same rows
  const dbItem: HandoverItem = { ...signedItem, acknowledgedAt: toIsoTimestamp('2026-12-27T10:25:40.374+00:00') }
  const dbReceipt = { ...receipt, issuedAt: toIsoTimestamp('2026-12-27T10:25:47.937+00:00') as string }
  assert.equal((await verifyReceipt(handover, [dbItem], dbReceipt)).ok, true)
  // and the raw Postgres string, unnormalised, is exactly what used to break it
  assert.equal((await verifyReceipt(handover, [{ ...signedItem, acknowledgedAt: '2026-12-27T10:25:40.374+00:00' }], receipt)).ok, false)
})
