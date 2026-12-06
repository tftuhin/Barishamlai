/**
 * Combined money receipts. One receipt can hold several payments from the same flat; payments on
 * different dates are listed under their own date. The flat's dues as of today are included so the
 * resident sees what is still owed.
 */
import { prisma } from '@/lib/prisma'
import { outstanding } from './domain/receivables'
import { periodLabel } from './domain/periods'
import { getModules, hiddenCodes, typeLabelOf } from './modules'
import { fail } from './core'

const n = (v: bigint | null | undefined) => Number(v ?? 0n)
const METHOD: Record<string, string> = { CASH: 'Cash', BKASH: 'bKash', NAGAD: 'Nagad', ROCKET: 'Rocket', BANK_TRANSFER: 'Bank transfer', CHEQUE: 'Cheque', LEGACY_IMPORT: 'Imported record', ADJUSTMENT: 'Adjustment' }
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })

/** A flat's receipts (verified payments) in a date range, for picking what goes on a receipt. */
export async function flatPayments(buildingId: string, unitId: string, from?: Date, to?: Date) {
  const hidden = hiddenCodes(await getModules(buildingId))
  const rows = await prisma.payment.findMany({
    where: {
      buildingId, unitId, verificationStatus: 'VERIFIED',
      OR: [{ billType: null }, { billType: { notIn: hidden } }],
      ...(from || to ? { receivedAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
    },
    orderBy: [{ receivedAt: 'desc' }, { receiptNo: 'desc' }],
    take: 300,
    select: { id: true, receiptNo: true, receivedAt: true, amountPaisa: true, method: true, billType: true, externalReference: true },
  })
  return rows.map((p) => ({ id: p.id, receiptNo: p.receiptNo, at: p.receivedAt.toISOString(), day: dayKey(p.receivedAt), amount: n(p.amountPaisa), method: METHOD[p.method] ?? p.method, type: p.billType, reference: p.externalReference }))
}

/** Everything needed to print one combined receipt. All payments must belong to the same flat. */
export async function combinedReceipt(buildingId: string, paymentIds: string[], now = new Date()) {
  const ids = Array.from(new Set(paymentIds)).slice(0, 200)
  if (!ids.length) fail('Choose at least one payment')
  const payments = await prisma.payment.findMany({
    where: { id: { in: ids }, buildingId, verificationStatus: 'VERIFIED' },
    orderBy: [{ receivedAt: 'asc' }, { receiptNo: 'asc' }],
    include: { allocations: { where: { voidedAt: null }, include: { bill: { select: { type: true, kind: true, year: true, month: true, note: true } } } } },
  })
  if (payments.length !== ids.length) fail('Some of these payments were reversed or are not in this building', 404)
  const unitIds = new Set(payments.map((p) => p.unitId))
  if (unitIds.size !== 1 || !payments[0].unitId) fail('A receipt can only hold payments from one flat')
  const unitId = payments[0].unitId!

  const [unit, building, modules, open] = await Promise.all([
    prisma.unit.findUnique({ where: { id: unitId }, select: { number: true, floor: true, ownerContactName: true, tenantContactName: true, occupancy: true, ownerId: true, tenantId: true } }),
    prisma.building.findUnique({ where: { id: buildingId }, select: { name: true, address: true } }),
    getModules(buildingId),
    prisma.bill.findMany({ where: { unitId, status: { in: ['OPEN', 'PARTIAL'] } }, orderBy: [{ year: 'asc' }, { month: 'asc' }] }),
  ])
  const hidden = hiddenCodes(modules)
  const label = (c: string) => typeLabelOf(modules, c)
  const billLabel = (b: { type: string; kind: string; year: number; month: number; note?: string | null }) =>
    `${label(b.type)} · ${b.kind === 'OPENING' ? 'opening balance' : periodLabel({ year: b.year, month: b.month })}${b.kind === 'ADHOC' && b.note ? ` (${b.note})` : ''}`

  const lines = payments.map((p) => {
    const applied = p.allocations.reduce((s, a) => s + a.amountPaisa, 0n)
    return {
      id: p.id, receiptNo: p.receiptNo, at: p.receivedAt.toISOString(), day: dayKey(p.receivedAt), method: METHOD[p.method] ?? p.method,
      reference: p.externalReference, type: p.billType ? label(p.billType) : null, amount: n(p.amountPaisa),
      paid: p.allocations.map((a) => ({ label: billLabel(a.bill), amount: n(a.amountPaisa) })),
      advance: n(p.amountPaisa - applied),
    }
  })
  const days = Array.from(new Set(lines.map((l) => l.day)))
  const dues = open.filter((b) => !hidden.includes(b.type)).map((b) => ({
    label: billLabel(b), due: b.dueDate.toISOString(), amount: n(b.amountPaisa), paid: n(b.paidPaisa), outstanding: n(outstanding(b)), overdue: b.dueDate < now,
  }))
  const total = lines.reduce((s, l) => s + l.amount, 0)
  const receiptNos = lines.map((l) => l.receiptNo)
  return {
    ref: receiptNos.length === 1 ? `#${receiptNos[0]}` : `#${Math.min(...receiptNos)}–${Math.max(...receiptNos)}`,
    issuedAt: now.toISOString(),
    building: { name: building?.name ?? '', address: building?.address ?? '' },
    flat: { id: unitId, number: unit?.number ?? '', name: unit?.tenantContactName ?? unit?.ownerContactName ?? null, ownerId: unit?.ownerId ?? null, tenantId: unit?.tenantId ?? null },
    payments: lines, multipleDays: days.length > 1, days,
    total, advance: lines.reduce((s, l) => s + l.advance, 0),
    dues, dueTotal: dues.reduce((s, d) => s + d.outstanding, 0),
  }
}
export type CombinedReceipt = Awaited<ReturnType<typeof combinedReceipt>>
