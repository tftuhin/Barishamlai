/**
 * Receivables maths — pure. Bill status, FIFO payment allocation, credits, dues aging.
 */

export type BillStatus = 'OPEN' | 'PARTIAL' | 'PAID' | 'VOID'

export function billStatus(amountPaisa: bigint, paidPaisa: bigint, voided = false): BillStatus {
  if (voided) return 'VOID'
  if (paidPaisa >= amountPaisa) return 'PAID'
  return paidPaisa > 0n ? 'PARTIAL' : 'OPEN'
}

export interface OpenBill {
  id: string
  type: string
  kind: 'REGULAR' | 'OPENING' | 'ADHOC'
  year: number
  month: number
  dueDate: Date
  amountPaisa: bigint
  paidPaisa: bigint
}

export const outstanding = (b: Pick<OpenBill, 'amountPaisa' | 'paidPaisa'>) =>
  b.amountPaisa > b.paidPaisa ? b.amountPaisa - b.paidPaisa : 0n

// Within one month, settle the association's own running costs before the owner's rent.
const TYPE_PRIORITY: Record<string, number> = {
  SERVICE_CHARGE: 0, WATER: 1, GAS: 2, GARBAGE: 3, COMMUNITY_SECURITY: 4, ELECTRICITY: 5, RENT: 6,
}

/** Oldest debt first: opening arrears, then by period, due date, and type priority. */
export function fifoOrder<T extends OpenBill>(bills: T[]): T[] {
  return [...bills].sort((a, b) =>
    (a.kind === 'OPENING' ? 0 : 1) - (b.kind === 'OPENING' ? 0 : 1) ||
    a.year - b.year || a.month - b.month ||
    a.dueDate.getTime() - b.dueDate.getTime() ||
    (TYPE_PRIORITY[a.type] ?? 9) - (TYPE_PRIORITY[b.type] ?? 9) ||
    a.id.localeCompare(b.id))
}

export interface AllocationPlan {
  allocations: { billId: string; amountPaisa: bigint }[]
  creditPaisa: bigint // left over → stays on the payment as the flat's advance
}

/**
 * Splits money across open bills. If `targets` is given, only those bills are paid (in FIFO
 * order among them) — the rest is credit. Never allocates more than a bill's outstanding amount.
 */
export function planAllocation(amountPaisa: bigint, bills: OpenBill[], targets?: string[]): AllocationPlan {
  if (amountPaisa <= 0n) throw new Error('Amount must be positive')
  let left = amountPaisa
  const pool = targets ? bills.filter((b) => targets.includes(b.id)) : bills
  const allocations: AllocationPlan['allocations'] = []
  for (const b of fifoOrder(pool)) {
    if (left === 0n) break
    const due = outstanding(b)
    if (due === 0n) continue
    const take = due < left ? due : left
    allocations.push({ billId: b.id, amountPaisa: take })
    left -= take
  }
  return { allocations, creditPaisa: left }
}

export type AgingBucket = 'current' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90p'
export const AGING_BUCKETS: { key: AgingBucket; label: string }[] = [
  { key: 'current', label: 'Not yet due' },
  { key: 'd1_30', label: '1–30 days' },
  { key: 'd31_60', label: '31–60 days' },
  { key: 'd61_90', label: '61–90 days' },
  { key: 'd90p', label: '90+ days' },
]

export function agingBucket(dueDate: Date, asOf: Date): AgingBucket {
  const days = Math.floor((asOf.getTime() - dueDate.getTime()) / 86_400_000)
  if (days <= 0) return 'current'
  if (days <= 30) return 'd1_30'
  if (days <= 60) return 'd31_60'
  if (days <= 90) return 'd61_90'
  return 'd90p'
}

export function agingSummary(bills: Pick<OpenBill, 'dueDate' | 'amountPaisa' | 'paidPaisa'>[], asOf: Date) {
  const out: Record<AgingBucket, bigint> = { current: 0n, d1_30: 0n, d31_60: 0n, d61_90: 0n, d90p: 0n }
  for (const b of bills) out[agingBucket(b.dueDate, asOf)] += outstanding(b)
  return out
}

/** Share of what was billed that has been collected, 0–1. Null when nothing was billed. */
export function collectionRate(billedPaisa: bigint, collectedPaisa: bigint): number | null {
  if (billedPaisa <= 0n) return null
  return Math.min(1, Number((collectedPaisa * 10_000n) / billedPaisa) / 10_000)
}
