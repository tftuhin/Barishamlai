/**
 * Payments — the only code that changes what a bill has been paid.
 *
 *   recordPayment  cash in for one bill type → Payment, FIFO allocations to that type's bills,
 *                  COLLECTION ledger entries into that type's fund, bill status
 *   applyCredit    use a flat's unapplied advance on its open bills (each advance only pays its own
 *                  type; imported history without a type may pay any)
 *   reversePayment bounced bKash / mistake → void allocations, REVERSAL entries, reopen bills
 */
import type { PaymentMethod } from '@prisma/client'
import { billStatus, planAllocation, type OpenBill } from './domain/receivables'
import { audit, fail, fundOfBill, postLedger, reverseLedger, type Tx } from './core'

export interface RecordPaymentInput {
  buildingId: string
  unitId: string
  /** The bill type (charge module code) this money is for. It pays only that type's bills. */
  billType: string
  amountPaisa: bigint
  method: PaymentMethod
  receivedAt: Date
  actorId: string
  reference?: string | null
  payerName?: string | null
  notes?: string | null
  /** Pay only these bills (FIFO among them). Omit to settle the oldest debts first. */
  billIds?: string[]
}

async function openBills(t: Tx, unitId: string, type?: string | null): Promise<OpenBill[]> {
  return t.bill.findMany({
    where: { unitId, status: { in: ['OPEN', 'PARTIAL'] }, ...(type ? { type } : {}) },
    select: { id: true, type: true, kind: true, year: true, month: true, dueDate: true, amountPaisa: true, paidPaisa: true },
  })
}

/** Writes allocations from one payment and moves the money into the right funds. */
async function allocate(t: Tx, opts: {
  buildingId: string; unitId: string; paymentId: string; receiptNo: number; amountPaisa: bigint; at: Date; actorId: string; billIds?: string[]; billType?: string | null
}) {
  const bills = await openBills(t, opts.unitId, opts.billType)
  if (opts.billIds?.length) {
    const known = new Set(bills.map((b) => b.id))
    const missing = opts.billIds.filter((id) => !known.has(id))
    if (missing.length) fail('One of the selected bills is already paid or no longer exists. Refresh and try again.', 409)
  }
  const plan = planAllocation(opts.amountPaisa, bills, opts.billIds)
  const byId = new Map(bills.map((b) => [b.id, b]))

  for (const a of plan.allocations) {
    const bill = byId.get(a.billId)!
    const paid = bill.paidPaisa + a.amountPaisa
    // Optimistic check: the bill must still have the paid amount we planned against.
    const upd = await t.bill.updateMany({
      where: { id: bill.id, paidPaisa: bill.paidPaisa, status: { in: ['OPEN', 'PARTIAL'] } },
      data: { paidPaisa: paid, status: billStatus(bill.amountPaisa, paid), paidAt: paid >= bill.amountPaisa ? opts.at : null },
    })
    if (upd.count !== 1) fail('This flat’s bills changed while you were saving. Refresh and try again.', 409)
    const alloc = await t.paymentAllocation.create({
      data: { paymentId: opts.paymentId, billId: bill.id, amountPaisa: a.amountPaisa, effectiveAt: opts.at, createdByUserId: opts.actorId },
    })
    await postLedger(t, {
      buildingId: opts.buildingId, fund: fundOfBill(bill.type), kind: 'COLLECTION', amountPaisa: a.amountPaisa, occurredAt: opts.at,
      unitId: opts.unitId, sourceType: 'PaymentAllocation', sourceId: alloc.id, createdById: opts.actorId,
      memo: `Receipt #${opts.receiptNo}`, idempotencyKey: `alloc:${alloc.id}`,
    })
  }
  return plan
}

export async function recordPayment(t: Tx, input: RecordPaymentInput) {
  if (input.amountPaisa <= 0n) fail('Amount must be more than zero')
  if (input.receivedAt.getTime() > Date.now() + 5 * 60_000) fail('The payment date cannot be in the future')
  const unit = await t.unit.findFirst({ where: { id: input.unitId, buildingId: input.buildingId }, select: { id: true, number: true } })
  if (!unit) fail('Flat not found in this building', 404)
  if (input.method === 'LEGACY_IMPORT' || input.method === 'ADJUSTMENT') fail('Choose how the money was paid')
  const mod = await t.chargeModule.findFirst({ where: { buildingId: input.buildingId, code: input.billType, enabled: true, archivedAt: null }, select: { code: true } })
  if (!mod) fail('Choose which bill this payment is for')

  const payment = await t.payment.create({
    data: {
      buildingId: input.buildingId, unitId: input.unitId, billType: input.billType, amountPaisa: input.amountPaisa, method: input.method,
      receivedAt: input.receivedAt, receivedByUserId: input.actorId, verificationStatus: 'VERIFIED', verifiedByUserId: input.actorId,
      externalReference: input.reference?.trim() || null, payerName: input.payerName?.trim() || null, notes: input.notes?.trim() || null,
    },
  })
  const plan = await allocate(t, {
    buildingId: input.buildingId, unitId: input.unitId, paymentId: payment.id, receiptNo: payment.receiptNo,
    amountPaisa: input.amountPaisa, at: input.receivedAt, actorId: input.actorId, billIds: input.billIds, billType: input.billType,
  })
  await audit(t, {
    buildingId: input.buildingId, actorId: input.actorId, action: 'payment.record', entityType: 'Payment', entityId: payment.id,
    meta: { receiptNo: payment.receiptNo, unitId: unit!.id, unit: unit!.number, type: input.billType, amountPaisa: input.amountPaisa, method: input.method, bills: plan.allocations.length, advancePaisa: plan.creditPaisa, receivedAt: input.receivedAt, note: input.notes ?? undefined },
  })
  return { payment, allocations: plan.allocations, creditPaisa: plan.creditPaisa }
}

/** Unapplied money per payment for a flat (oldest first). */
export async function unitCredits(t: Tx, unitId: string) {
  const pays = await t.payment.findMany({
    where: { unitId, verificationStatus: 'VERIFIED' },
    orderBy: [{ receivedAt: 'asc' }, { receiptNo: 'asc' }],
    select: { id: true, receiptNo: true, buildingId: true, billType: true, amountPaisa: true, allocations: { where: { voidedAt: null }, select: { amountPaisa: true } } },
  })
  return pays
    .map((p) => ({ ...p, unappliedPaisa: p.amountPaisa - p.allocations.reduce((s, a) => s + a.amountPaisa, 0n) }))
    .filter((p) => p.unappliedPaisa > 0n)
}

/** Settles a flat's open bills from its advance. Money is recognised in the funds today. */
export async function applyCredit(t: Tx, unitId: string, actorId: string, at = new Date()) {
  let applied = 0n
  for (const p of await unitCredits(t, unitId)) {
    const bills = await openBills(t, unitId, p.billType)
    if (!bills.length) continue
    const plan = await allocate(t, { buildingId: p.buildingId, unitId, paymentId: p.id, receiptNo: p.receiptNo, amountPaisa: p.unappliedPaisa, at, actorId, billType: p.billType })
    const used = p.unappliedPaisa - plan.creditPaisa
    applied += used
    if (used > 0n) await audit(t, { buildingId: p.buildingId, actorId, action: 'credit.apply', entityType: 'Payment', entityId: p.id, meta: { receiptNo: p.receiptNo, unitId, type: p.billType, amountPaisa: used, bills: plan.allocations.length } })
  }
  return applied
}

/** `allowImported`: imported history may be reversed only by callers that checked it pays exactly one month (the Bills page). */
export async function reversePayment(t: Tx, opts: { buildingId: string; paymentId: string; reason: string; actorId: string; allowImported?: boolean }) {
  const reason = opts.reason.trim()
  if (reason.length < 3) fail('Say why this payment is being reversed')
  const p = await t.payment.findFirst({
    where: { id: opts.paymentId, buildingId: opts.buildingId },
    include: { allocations: { where: { voidedAt: null }, include: { bill: true } } },
  })
  if (!p) fail('Payment not found', 404)
  if (p!.verificationStatus === 'REVERSED') fail('This payment was already reversed', 409)
  if (p!.method === 'LEGACY_IMPORT' && !opts.allowImported) fail('Imported history can’t be reversed here. Add an adjustment instead.')
  const now = new Date()

  for (const a of p!.allocations) {
    await t.paymentAllocation.update({ where: { id: a.id }, data: { voidedAt: now, voidReason: reason } })
    // subtract in the database (not from the copy loaded above), then set the status from the result
    const bill = await t.bill.update({ where: { id: a.billId }, data: { paidPaisa: { decrement: a.amountPaisa } }, select: { amountPaisa: true, paidPaisa: true } })
    if (bill.paidPaisa < 0n) fail('This payment’s records don’t add up. Nothing was changed.', 409)
    await t.bill.update({ where: { id: a.billId }, data: { status: billStatus(bill.amountPaisa, bill.paidPaisa), paidAt: bill.paidPaisa >= bill.amountPaisa ? undefined : null } })
    const entry = await t.ledgerEntry.findFirst({ where: { sourceType: 'PaymentAllocation', sourceId: a.id, kind: 'COLLECTION' } })
    if (entry) await reverseLedger(t, entry.id, opts.actorId, `Reversed receipt #${p!.receiptNo}: ${reason}`, now)
  }
  await t.payment.update({ where: { id: p!.id }, data: { verificationStatus: 'REVERSED', reversedAt: now, reversalReason: reason } })
  await audit(t, { buildingId: opts.buildingId, actorId: opts.actorId, action: 'payment.reverse', entityType: 'Payment', entityId: p!.id, reason, meta: { amountPaisa: p!.amountPaisa, receiptNo: p!.receiptNo, unitId: p!.unitId, type: p!.billType, method: p!.method } })
  return p!
}
