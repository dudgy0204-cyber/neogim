import type { Handover, HandoverItem } from '../types.ts'

export interface GuardState {
  total: number
  acked: number
  pending: number
  criticalTotal: number
  criticalAcked: number
  criticalPending: number
  signedPercent: number
  /** True only when the handover is open and every critical item has been acknowledged. */
  canClose: boolean
  blocked: boolean
  blockedReason: string | null
}

/**
 * The close-shift guard. Deterministic and independent from any AI:
 * a shift cannot close while a critical item still lacks the incoming shift's signature.
 * (The Amplify backend repeats this check in a BEFORE UPDATE trigger — see db/schema.sql.)
 */
export function computeGuard(handover: Pick<Handover, 'status'>, items: HandoverItem[]): GuardState {
  const total = items.length
  const acked = items.filter((i) => i.acknowledgedAt !== null).length
  const pending = total - acked
  const critical = items.filter((i) => i.isCritical)
  const criticalTotal = critical.length
  const criticalAcked = critical.filter((i) => i.acknowledgedAt !== null).length
  const criticalPending = criticalTotal - criticalAcked
  const isOpen = handover.status === 'open'
  const canClose = isOpen && criticalPending === 0
  const blocked = isOpen && criticalPending > 0

  let blockedReason: string | null = null
  if (blocked) {
    blockedReason =
      criticalPending === 1
        ? '1 critical item still needs the incoming shift’s signature.'
        : `${criticalPending} critical items still need the incoming shift’s signature.`
  }

  return {
    total,
    acked,
    pending,
    criticalTotal,
    criticalAcked,
    criticalPending,
    signedPercent: total === 0 ? 0 : Math.round((acked / total) * 100),
    canClose,
    blocked,
    blockedReason,
  }
}
