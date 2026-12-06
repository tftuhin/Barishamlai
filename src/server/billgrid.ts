/**
 * The Bills page: one bill type, every flat × the 12 months of a year. Each month is a pill that is
 * paid (green), part-paid, due, overdue, or empty (nothing billed). Clicking a pill marks that month
 * paid (a cash receipt dated today for what is still due) or due again (its receipt is reversed).
 */
import { prisma } from '@/lib/prisma'
import { sortUnits } from './domain/charges'
import { periodLabel } from './domain/periods'
import { hiddenTypes } from './modules'
import { recordPayment, reversePayment } from './payments'
import { fail, type Tx } from './core'

const n = (v: bigint | null | undefined) => Number(v ?? 0n)
export type CellState = 'PAID' | 'PARTIAL' | 'DUE' | 'OVERDUE'

export async function billYear(buildingId: string, type: string, year: number, now = new Date()) {
  const hidden = await hiddenTypes(buildingId)
  if (hidden.includes(type)) fail('This bill type is turned off', 404)
  const [unitsRaw, bills, earlier, years] = await Promise.all([
    // Merged flats are billed through their main flat, but bills from before the merge still count,
    // so a merged flat stays on the page while it has any bills of this type in view.
    prisma.unit.findMany({ where: { buildingId }, select: { id: true, number: true, floor: true, occupancy: true, tenantContactName: true, ownerContactName: true } }),
    prisma.bill.findMany({
      where: { buildingId, type, year, kind: { not: 'OPENING' }, status: { not: 'VOID' } },
      select: { unitId: true, month: true, amountPaisa: true, paidPaisa: true, dueDate: true },
    }),
    // Dues from before this year (and opening balances) — shown as one figure per flat
    prisma.bill.findMany({
      where: { buildingId, type, status: { in: ['OPEN', 'PARTIAL'] }, OR: [{ kind: 'OPENING' }, { year: { lt: year } }] },
      select: { unitId: true, kind: true, year: true, amountPaisa: true, paidPaisa: true },
    }),
    prisma.bill.groupBy({ by: ['year'], where: { buildingId, type, status: { not: 'VOID' } } }),
  ])

  const cells = new Map<string, { amount: number; paid: number; due: Date }>()
  for (const b of bills) {
    const k = `${b.unitId}:${b.month}`
    const c = cells.get(k) ?? { amount: 0, paid: 0, due: b.dueDate }
    c.amount += n(b.amountPaisa); c.paid += n(b.paidPaisa)
    if (b.dueDate < c.due) c.due = b.dueDate
    cells.set(k, c)
  }
  // Earlier = still owed on opening balances + bills of earlier years, split so the page can show where it comes from
  const earlierBy = new Map<string, { total: number; opening: number; years: Map<number, number> }>()
  for (const b of earlier) {
    const owed = n(b.amountPaisa - b.paidPaisa)
    if (owed <= 0) continue
    const e = earlierBy.get(b.unitId) ?? { total: 0, opening: 0, years: new Map<number, number>() }
    e.total += owed
    if (b.kind === 'OPENING') e.opening += owed
    else e.years.set(b.year, (e.years.get(b.year) ?? 0) + owed)
    earlierBy.set(b.unitId, e)
  }
  const hasBills = new Set([...bills.map((b) => b.unitId), ...earlierBy.keys()])
  const units = unitsRaw.filter((u) => u.occupancy !== 'MERGED' || hasBills.has(u.id))

  const flats = sortUnits(units).map((u) => {
    const months = Array.from({ length: 12 }, (_, i) => {
      const c = cells.get(`${u.id}:${i + 1}`)
      if (!c) return null
      const owed = c.amount - c.paid
      const state: CellState = owed <= 0 ? 'PAID' : c.paid > 0 ? 'PARTIAL' : c.due < now ? 'OVERDUE' : 'DUE'
      return { amount: c.amount, paid: c.paid, owed: Math.max(0, owed), state, overdue: owed > 0 && c.due < now }
    })
    return {
      id: u.id, number: u.number, who: u.tenantContactName ?? u.ownerContactName, vacant: u.occupancy === 'VACANT',
      merged: u.occupancy === 'MERGED',
      months, earlier: earlierBy.get(u.id)?.total ?? 0,
      earlierParts: {
        opening: earlierBy.get(u.id)?.opening ?? 0,
        years: [...(earlierBy.get(u.id)?.years ?? new Map<number, number>()).entries()].sort((a, b) => b[0] - a[0]).map(([y, amount]) => ({ year: y, amount })),
      },
      yearOwed: months.reduce((s, m) => s + (m?.owed ?? 0), 0),
      yearBilled: months.reduce((s, m) => s + (m?.amount ?? 0), 0),
    }
  })

  const cur = now.getFullYear()
  const yearList = Array.from(new Set([...years.map((y) => y.year), cur, year])).sort((a, b) => b - a)
  const monthTotals = Array.from({ length: 12 }, (_, i) => flats.reduce(
    (s, f) => ({ billed: s.billed + (f.months[i]?.amount ?? 0), paid: s.paid + (f.months[i]?.paid ?? 0) }), { billed: 0, paid: 0 }))
  return { type, year, years: yearList, flats, monthTotals }
}
export type BillYear = Awaited<ReturnType<typeof billYear>>

async function cellBills(t: Tx, buildingId: string, unitId: string, type: string, year: number, month: number) {
  const unit = await t.unit.findFirst({ where: { id: unitId, buildingId }, select: { number: true } })
  if (!unit) fail('Flat not found', 404)
  const bills = await t.bill.findMany({ where: { buildingId, unitId, type, year, month, kind: { not: 'OPENING' }, status: { not: 'VOID' } } })
  if (!bills.length) fail(`No bill for flat ${unit!.number} in ${periodLabel({ year, month })}`, 404)
  return { unit: unit!, bills }
}

/** Marks a month paid: one cash receipt, dated today, for whatever is still due on that month's bills. */
export async function markMonthPaid(t: Tx, i: { buildingId: string; unitId: string; type: string; year: number; month: number; actorId: string }) {
  const { bills } = await cellBills(t, i.buildingId, i.unitId, i.type, i.year, i.month)
  const open = bills.filter((b) => b.status === 'OPEN' || b.status === 'PARTIAL')
  const owed = open.reduce((s, b) => s + (b.amountPaisa - b.paidPaisa), 0n)
  if (owed <= 0n) fail('This month is already paid', 409)
  const r = await recordPayment(t, {
    buildingId: i.buildingId, unitId: i.unitId, billType: i.type, amountPaisa: owed, method: 'CASH', receivedAt: new Date(),
    billIds: open.map((b) => b.id), notes: `Marked paid on the Bills page (${periodLabel({ year: i.year, month: i.month })})`, actorId: i.actorId,
  })
  return { receiptNo: r.payment.receiptNo, amount: owed }
}

/**
 * Marks a month due again by reversing the receipt(s) that paid it. If a receipt also paid other
 * months, nothing changes until the caller confirms (those months become due too).
 */
export async function markMonthDue(t: Tx, i: { buildingId: string; unitId: string; type: string; year: number; month: number; actorId: string; confirm?: boolean }) {
  const { bills } = await cellBills(t, i.buildingId, i.unitId, i.type, i.year, i.month)
  const ids = new Set(bills.map((b) => b.id))
  const allocs = await t.paymentAllocation.findMany({
    where: { billId: { in: [...ids] }, voidedAt: null },
    select: { payment: { select: { id: true, receiptNo: true, method: true, verificationStatus: true, amountPaisa: true, allocations: { where: { voidedAt: null }, select: { billId: true, amountPaisa: true } } } } },
  })
  const payments = [...new Map(allocs.map((a) => [a.payment.id, a.payment])).values()].filter((p) => p.verificationStatus === 'VERIFIED')
  if (!payments.length) fail('Nothing has been paid on this month', 409)
  // Imported history can be undone only where the record paid just this month and nothing else
  // (no other months, no advance carried in) — then reversing it is exactly "this month is due".
  for (const p of payments.filter((x) => x.method === 'LEGACY_IMPORT')) {
    const applied = p.allocations.reduce((s, a) => s + a.amountPaisa, 0n)
    if (p.allocations.some((a) => !ids.has(a.billId)) || applied !== p.amountPaisa)
      fail('This month was paid together with other months in the imported history, so it can’t be undone here. Add an adjustment on the flat instead.', 409)
  }

  const others = await t.paymentAllocation.findMany({
    where: { paymentId: { in: payments.map((p) => p.id) }, voidedAt: null, billId: { notIn: [...ids] } },
    select: { bill: { select: { type: true, kind: true, year: true, month: true } } },
  })
  const otherLabels = Array.from(new Set(others.map((o) => (o.bill.kind === 'OPENING' ? 'Opening balance' : periodLabel({ year: o.bill.year, month: o.bill.month }, true)))))
  if (otherLabels.length && !i.confirm) {
    return { needsConfirm: true as const, receipts: payments.map((p) => p.receiptNo), others: otherLabels }
  }
  for (const p of payments) {
    await reversePayment(t, { buildingId: i.buildingId, paymentId: p.id, reason: `Marked due on the Bills page (${periodLabel({ year: i.year, month: i.month })})`, actorId: i.actorId, allowImported: true })
  }
  return { needsConfirm: false as const, receipts: payments.map((p) => p.receiptNo), others: otherLabels }
}
