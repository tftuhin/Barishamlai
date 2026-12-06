/**
 * Integration test of the v2 money path against the local dev database.
 * Skipped unless DATABASE_URL points at localhost. Creates and removes its own building.
 *   . .devdb/env.sh && tsx --test tests/services.test.ts
 */
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/lib/prisma'
import { tx } from '../src/server/core'
import { issueBills, periodWorkspace, saveUsage, setModuleTotal, voidBill, amendBill, autoIssuableCodes, addCharge } from '../src/server/billing'
import { createModule, getModules, updateModule } from '../src/server/modules'
import { recordPayment, reversePayment } from '../src/server/payments'
import { createExpense, voidExpense } from '../src/server/expenses'
import { fundBalances, payoutRent, transferFunds } from '../src/server/funds'
import { closePeriod, reopenPeriod } from '../src/server/close'
import { collectionsByType, creditsByType, dashboard, periodReport, receivables, unitStatement } from '../src/server/reports'
import { buildingFunds } from '../src/server/funds'
import { billYear, markMonthDue, markMonthPaid } from '../src/server/billgrid'
import { activityLog } from '../src/server/activity'
import { combinedReceipt } from '../src/server/receipts'
import { receiptPdf } from '../src/server/receiptPdf'
import { addMonths, currentPeriod } from '../src/server/domain/periods'

const LOCAL = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? '')
const B = `test-bld-${Date.now()}`
let admin = '', lift = '', units: Record<string, string> = {}
const cur = currentPeriod()
const prev = addMonths(cur, -1)

async function invariants() {
  // 1. bill.paidPaisa == Σ active allocations
  const bad = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int n FROM "Bill" b WHERE b."buildingId"=$1 AND b."paidPaisa" <>
    COALESCE((SELECT sum("amountPaisa") FROM "PaymentAllocation" a WHERE a."billId"=b.id AND a."voidedAt" IS NULL),0)`, B)
  assert.equal(bad[0].n, 0, 'paidPaisa drifted from allocations')
  // 2. Σ COLLECTION/REVERSAL of allocations == Σ active allocations
  const [l] = await prisma.$queryRawUnsafe<{ s: string }[]>(`SELECT COALESCE(sum("amountPaisa"),0)::text s FROM "LedgerEntry" WHERE "buildingId"=$1 AND "sourceType"='PaymentAllocation'`, B)
  const [a] = await prisma.$queryRawUnsafe<{ s: string }[]>(`SELECT COALESCE(sum(a."amountPaisa"),0)::text s FROM "PaymentAllocation" a JOIN "Payment" p ON p.id=a."paymentId" WHERE p."buildingId"=$1 AND a."voidedAt" IS NULL`, B)
  assert.equal(l.s, a.s, 'ledger collections != allocations')
  // 3. Σ expense entries == −Σ live expenses
  const [e] = await prisma.$queryRawUnsafe<{ s: string }[]>(`SELECT COALESCE(sum("amountPaisa"),0)::text s FROM "LedgerEntry" WHERE "buildingId"=$1 AND "sourceType"='Expense'`, B)
  const [x] = await prisma.$queryRawUnsafe<{ s: string }[]>(`SELECT COALESCE(-sum("amountPaisa"),0)::text s FROM "Expense" WHERE "buildingId"=$1 AND "voidedAt" IS NULL`, B)
  assert.equal(e.s, x.s, 'ledger expenses != expenses')
}

describe('v2 money path (dev DB)', { skip: !LOCAL && 'DATABASE_URL is not local' }, () => {
  before(async () => {
    await prisma.building.create({ data: { id: B, name: 'Test Tower' } })
    await prisma.buildingConfig.create({
      data: {
        id: B, onboardingComplete: true, featureRent: true, featureServiceCharge: true, featureWater: true, featureGas: true,
        featureGarbage: false, featureCommunitySecurity: false, serviceChargeOccupiedPaisa: 300000n, serviceChargeVacantPaisa: 100000n, gasRatePaisaPerUnit: 2000n,
      },
    })
    admin = (await prisma.user.create({ data: { name: 'Admin', email: `${B}@t.local`, password: 'x', role: 'ADMIN', buildingId: B } })).id
    for (const [num, occ, rent] of [['1A', 'TENANT_OCCUPIED', 2000000n], ['1B', 'OWNER_OCCUPIED', 0n], ['2A', 'VACANT', 0n]] as const) {
      units[num] = (await prisma.unit.create({ data: { buildingId: B, number: num, floor: Number(num[0]), occupancy: occ, monthlyRentPaisa: rent } })).id
    }
    await getModules(B)
    await prisma.chargeModule.updateMany({ where: { buildingId: B, code: 'SERVICE_CHARGE' }, data: { occupiedPaisa: 300000n, vacantPaisa: 100000n } })
    await prisma.chargeModule.updateMany({ where: { buildingId: B, code: 'GAS' }, data: { unitPricePaisa: 2000n } })
    await prisma.chargeModule.updateMany({ where: { buildingId: B, code: 'WATER' }, data: { enabled: true } })
  })

  after(async () => {
    for (const t of ['LedgerEntry', 'AuditLog', 'MeterReading', 'BillingPeriod', 'Expense', 'ChargeEntry']) await prisma.$executeRawUnsafe(`DELETE FROM "${t}" WHERE "buildingId"=$1`, B)
    await prisma.$executeRawUnsafe(`DELETE FROM "PaymentAllocation" WHERE "paymentId" IN (SELECT id FROM "Payment" WHERE "buildingId"=$1)`, B)
    for (const t of ['Payment', 'Bill', 'Unit', 'User', 'ChargeModule']) await prisma.$executeRawUnsafe(`DELETE FROM "${t}" WHERE "buildingId"=$1`, B)
    await prisma.buildingConfig.delete({ where: { id: B } })
    await prisma.building.delete({ where: { id: B } })
    await prisma.$disconnect()
  })

  test('fixed types are auto-issuable; variable types wait for their monthly figures', async () => {
    const ws = await periodWorkspace(B, prev)
    assert.ok(ws.issues.some((i) => i.type === 'WATER'))
    assert.ok(ws.issues.some((i) => i.type === 'GAS'))
    assert.deepEqual((await autoIssuableCodes(B, prev)).sort(), ['RENT', 'SERVICE_CHARGE'])
    await tx((t) => saveUsage(t, B, prev, 'GAS', [{ unitId: units['1A'], units: 0, amountPaisa: null }, { unitId: units['1B'], units: 0, amountPaisa: null }], admin))
    await tx((t) => setModuleTotal(t, B, prev, 'WATER', 100001n, admin))
    const ws2 = await periodWorkspace(B, prev)
    assert.equal(ws2.issues.length, 0)
    assert.equal(ws2.preview.filter((c) => c.type === 'GAS').length, 0, '0 units used must not be billed')
    const water = ws2.preview.filter((c) => c.type === 'WATER')
    assert.equal(water.reduce((s, c) => s + c.amountPaisa, 0n), 100001n)
  })

  test('issue is idempotent and complete', async () => {
    const r = await tx((t) => issueBills(t, B, prev, ['RENT', 'SERVICE_CHARGE', 'WATER', 'GAS'], admin))
    // rent 1A; SC 1A,1B,2A; water 1A,1B
    assert.equal(r.count, 6)
    await assert.rejects(tx((t) => issueBills(t, B, prev, ['RENT'], admin)), /Nothing left/)
    await assert.rejects(tx((t) => setModuleTotal(t, B, prev, 'WATER', 200000n, admin)), /already issued/)
    await invariants()
  })

  test('metered bills: units × unit price, with the units kept on the bill', async () => {
    await tx((t) => saveUsage(t, B, cur, 'GAS', [{ unitId: units['1A'], units: 12.5, amountPaisa: null }, { unitId: units['1B'], units: 0, amountPaisa: null }], admin))
    const ws = await periodWorkspace(B, cur)
    const gas = ws.preview.filter((c) => c.type === 'GAS')
    assert.equal(gas.length, 1)
    assert.equal(gas[0].amountPaisa, 25000n) // 12.5 m³ × ৳20
  })

  test('custom bill type is its own module: bills, fund and collections', async () => {
    const m = await tx((t) => createModule(t, B, { name: 'Lift maintenance', mode: 'FIXED', enabled: true, occupiedPaisa: 40000n, vacantPaisa: 0n, unitPricePaisa: 0n, unitLabel: null }, admin))
    lift = m.code
    assert.match(lift, /^C_LIFT_MAINTENANCE_/)
    await assert.rejects(tx((t) => createModule(t, B, { name: 'lift maintenance', mode: 'FIXED', enabled: true, occupiedPaisa: 1n, vacantPaisa: 0n, unitPricePaisa: 0n, unitLabel: null }, admin)), /already/)
    assert.ok((await autoIssuableCodes(B, prev)).includes(lift))
    const r = await tx((t) => issueBills(t, B, prev, [lift], admin))
    assert.equal(r.count, 2) // 1A, 1B occupied; vacant 2A not billed
    const p = await tx((t) => recordPayment(t, { buildingId: B, unitId: units['1B'], billType: lift, amountPaisa: 40000n, method: 'CASH', receivedAt: new Date(), actorId: admin }))
    assert.equal(p.allocations.length, 1)
    const bal = await tx((t) => fundBalances(t, B))
    assert.equal(bal[lift], 40000n)
    const col = await collectionsByType(B, cur)
    assert.equal(col.find((c) => c.type === lift)?.amount, 40000)
    await invariants()
  })

  test('a payment pays only its own bill type; extra stays as that type’s advance', async () => {
    // 1A owes: SC 3000 + water 500.01 + rent 20000 + lift 400
    const r = await tx((t) => recordPayment(t, { buildingId: B, unitId: units['1A'], billType: 'SERVICE_CHARGE', amountPaisa: 400000n, method: 'BKASH', receivedAt: new Date(), actorId: admin }))
    assert.deepEqual(r.allocations.map((a) => a.amountPaisa), [300000n])
    assert.equal(r.creditPaisa, 100000n)
    const st = await unitStatement(B, units['1A'])
    assert.equal(st!.due, 2000000 + 50001 + 40000)
    await invariants()

    const w = await tx((t) => recordPayment(t, { buildingId: B, unitId: units['1A'], billType: 'WATER', amountPaisa: 50001n, method: 'CASH', receivedAt: new Date(), actorId: admin }))
    assert.equal(w.creditPaisa, 0n)
    const rent = await tx((t) => recordPayment(t, { buildingId: B, unitId: units['1A'], billType: 'RENT', amountPaisa: 2000000n, method: 'CASH', receivedAt: new Date(), actorId: admin }))
    assert.equal(rent.creditPaisa, 0n)
    const st2 = await unitStatement(B, units['1A'])
    assert.equal(st2!.due, 40000, 'only the lift bill is left')
    assert.equal(st2!.credit, 100000)
    const credits = await creditsByType(B)
    assert.equal(credits.get('SERVICE_CHARGE'), 100000)
    const col = await collectionsByType(B, cur)
    assert.equal(col.find((c) => c.type === 'SERVICE_CHARGE')?.amount, 400000, 'collections count the full receipt on its date')
    await invariants()
  })

  test('an advance settles only newly issued bills of its own type', async () => {
    const g = await tx((t) => issueBills(t, B, cur, ['GAS'], admin))
    assert.equal(g.creditApplied, 0n, 'service-charge advance must not pay gas')
    const r = await tx((t) => issueBills(t, B, cur, ['SERVICE_CHARGE'], admin))
    assert.equal(r.creditApplied, 100000n)
    const st = await unitStatement(B, units['1A'])
    assert.equal(st!.credit, 0)
    assert.equal(st!.due, 40000 + 25000 + 300000 - 100000)
    await invariants()
  })

  test('reversal reopens bills and takes the money back out of the funds', async () => {
    const before = await tx((t) => fundBalances(t, B))
    const pay = await prisma.payment.findFirst({ where: { buildingId: B, method: 'BKASH' } })
    await tx((t) => reversePayment(t, { buildingId: B, paymentId: pay!.id, reason: 'bKash bounced', actorId: admin }))
    const afterB = await tx((t) => fundBalances(t, B))
    // the receipt paid last month's service charge (3000) and, as an advance, this month's (1000)
    assert.equal(afterB.SERVICE_CHARGE, before.SERVICE_CHARGE - 400000n)
    assert.equal(afterB.WATER, before.WATER)
    await assert.rejects(tx((t) => reversePayment(t, { buildingId: B, paymentId: pay!.id, reason: 'again', actorId: admin })), /already reversed/)
    await invariants()
  })

  test('paid bills cannot be voided; unpaid can; amend cannot go below paid', async () => {
    const sc1B = await prisma.bill.findFirst({ where: { unitId: units['1B'], type: 'SERVICE_CHARGE', year: prev.year, month: prev.month } })
    await tx((t) => amendBill(t, B, sc1B!.id, 250000n, 'Committee discount', admin))
    await tx((t) => recordPayment(t, { buildingId: B, unitId: units['1B'], billType: 'SERVICE_CHARGE', amountPaisa: 100000n, method: 'CASH', receivedAt: new Date(), actorId: admin, billIds: [sc1B!.id] }))
    await assert.rejects(tx((t) => voidBill(t, B, sc1B!.id, 'mistake', admin)), /Reverse that payment/)
    await assert.rejects(tx((t) => amendBill(t, B, sc1B!.id, 50000n, 'too low', admin)), /less than what was already paid/)
    const sc2A = await prisma.bill.findFirst({ where: { unitId: units['2A'], type: 'SERVICE_CHARGE', year: prev.year, month: prev.month } })
    await tx((t) => voidBill(t, B, sc2A!.id, 'Flat under renovation', admin))
    await invariants()
  })

  test('expenses, transfers, rent payouts move the right funds', async () => {
    const b0 = await tx((t) => fundBalances(t, B))
    const e = await tx((t) => createExpense(t, { buildingId: B, title: 'Guard', amountPaisa: 150000n, fund: 'SERVICE_CHARGE', category: 'SECURITY', date: new Date(), actorId: admin }))
    await tx((t) => voidExpense(t, B, e.id, 'Entered twice', admin))
    await tx((t) => createExpense(t, { buildingId: B, title: 'Guard', amountPaisa: 150000n, fund: 'SERVICE_CHARGE', category: 'SECURITY', date: new Date(), actorId: admin }))
    await tx((t) => transferFunds(t, { buildingId: B, from: 'SERVICE_CHARGE', to: 'GENERAL', amountPaisa: 10000n, memo: 'Petty cash', actorId: admin }))
    await assert.rejects(tx((t) => transferFunds(t, { buildingId: B, from: 'RENT', to: 'GENERAL', amountPaisa: 1n, memo: 'x', actorId: admin })), /owners/)
    await assert.rejects(tx((t) => payoutRent(t, { buildingId: B, unitId: units['1A'], amountPaisa: 99999999n, date: new Date(), method: 'CASH', actorId: admin })), /held/)
    await tx((t) => payoutRent(t, { buildingId: B, unitId: units['1A'], amountPaisa: 1000000n, date: new Date(), method: 'BANK', actorId: admin }))
    const b1 = await tx((t) => fundBalances(t, B))
    assert.equal(b1.SERVICE_CHARGE, b0.SERVICE_CHARGE - 160000n)
    assert.equal(b1.GENERAL, b0.GENERAL + 10000n)
    assert.equal(b1.RENT, b0.RENT - 1000000n)
    await invariants()
  })

  test('closing locks the month; reopening unlocks it', async () => {
    await tx((t) => closePeriod(t, B, prev, admin))
    const bill = await prisma.bill.findFirst({ where: { buildingId: B, year: prev.year, month: prev.month, status: 'OPEN' } })
    await assert.rejects(tx((t) => voidBill(t, B, bill!.id, 'try', admin)), /closed/)
    const r = await periodReport(B, prev)
    assert.equal(r.status, 'CLOSED')
    const snap = await prisma.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId: B, year: prev.year, month: prev.month } } })
    assert.ok(snap?.snapshot)
    await tx((t) => reopenPeriod(t, B, prev, 'Correct a meter reading', admin))
    await tx((t) => voidBill(t, B, bill!.id, 'now allowed', admin))
  })

  test('dashboard agrees with the ledger', async () => {
    const d = await dashboard(B)
    const bal = await tx((t) => fundBalances(t, B))
    assert.equal(d.cash.rentHeld, Number(bal.RENT))
    assert.equal(d.cash.operating, Number(Object.entries(bal).filter(([k]) => k !== 'RENT').reduce((s, [, v]) => s + v, 0n)))
    const open = await prisma.bill.findMany({ where: { buildingId: B, status: { in: ['OPEN', 'PARTIAL'] } } })
    assert.equal(d.receivables.total, open.reduce((s, b) => s + Number(b.amountPaisa - b.paidPaisa), 0))
  })

  test('a turned-off bill type is hidden everywhere and comes back when turned on', async () => {
    const m = (await getModules(B)).find((x) => x.code === lift)!
    const input = { name: m.name, mode: m.mode, enabled: false, occupiedPaisa: m.occupiedPaisa, vacantPaisa: m.vacantPaisa, unitPricePaisa: m.unitPricePaisa, unitLabel: m.unitLabel }
    const dueBefore = (await unitStatement(B, units['1A']))!.due
    await tx((t) => updateModule(t, B, m.id, input, admin))

    assert.ok(!(await receivables(B)).some((b) => b.type === lift), 'dues')
    assert.ok(!(await buildingFunds(B)).includes(lift), 'funds')
    assert.ok(!(await tx((t) => fundBalances(t, B)))[lift], 'fund balances')
    assert.ok(!(await collectionsByType(B, cur)).some((c) => c.type === lift), 'collections')
    assert.ok(!(await periodReport(B, prev)).billing.some((b) => b.type === lift), 'report')
    assert.ok(!(await dashboard(B)).cash.byFund.some((f) => f.fund === lift), 'dashboard')
    assert.equal((await unitStatement(B, units['1A']))!.due, dueBefore - 40000, 'statement')
    await assert.rejects(tx((t) => recordPayment(t, { buildingId: B, unitId: units['1A'], billType: lift, amountPaisa: 100n, method: 'CASH', receivedAt: new Date(), actorId: admin })), /Choose which bill/)
    await assert.rejects(tx((t) => createExpense(t, { buildingId: B, title: 'Lift', amountPaisa: 100n, fund: lift, category: 'MAINTENANCE', date: new Date(), actorId: admin })))
    assert.ok((await periodReport(B, prev, { all: true })).billing.some((b) => b.type === lift), 'close snapshot keeps everything')

    await tx((t) => updateModule(t, B, m.id, { ...input, enabled: true }, admin))
    assert.ok((await receivables(B)).some((b) => b.type === lift))
    assert.equal((await unitStatement(B, units['1A']))!.due, dueBefore)
    assert.equal((await tx((t) => fundBalances(t, B)))[lift], 40000n)
    await invariants()
  })

  test('bills page: clicking a month pays it in cash today; clicking again reverses it', async () => {
    const cell = async () => (await billYear(B, 'GAS', cur.year)).flats.find((f) => f.id === units['1A'])!.months[cur.month - 1]!
    assert.notEqual((await cell()).state, 'PAID')
    const p = await tx((t) => markMonthPaid(t, { buildingId: B, unitId: units['1A'], type: 'GAS', year: cur.year, month: cur.month, actorId: admin }))
    assert.equal(p.amount, 25000n)
    // counted on today's figure whatever the database's time zone is
    const t0 = Date.now()
    const narrow = await collectionsByType(B, { start: new Date(t0 - 120_000), end: new Date(t0 + 1000) })
    assert.ok((narrow.find((c) => c.type === 'GAS')?.amount ?? 0) >= 25000, 'a receipt made just now is in a 2-minute window')
    assert.equal((await cell()).state, 'PAID')
    await assert.rejects(tx((t) => markMonthPaid(t, { buildingId: B, unitId: units['1A'], type: 'GAS', year: cur.year, month: cur.month, actorId: admin })), /already paid/)
    const d = await tx((t) => markMonthDue(t, { buildingId: B, unitId: units['1A'], type: 'GAS', year: cur.year, month: cur.month, actorId: admin }))
    assert.equal(d.needsConfirm, false)
    assert.notEqual((await cell()).state, 'PAID')
    await assert.rejects(tx((t) => markMonthDue(t, { buildingId: B, unitId: units['1A'], type: 'GAS', year: cur.year, month: cur.month, actorId: admin })), /Nothing has been paid/)
    await invariants()
  })

  test('bills page: Earlier adds up opening balances and earlier years, and merged flats keep their old dues', async () => {
    const last = { year: cur.year - 1, month: 6 }
    const before = (await billYear(B, 'GAS', cur.year)).flats.find((f) => f.id === units['1A'])!
    await tx((t) => addCharge(t, { buildingId: B, unitId: units['1A'], type: 'GAS', amountPaisa: 70000n, note: 'old dues', period: cur, kind: 'OPENING', actorId: admin }))
    await tx((t) => addCharge(t, { buildingId: B, unitId: units['1A'], type: 'GAS', amountPaisa: 30000n, note: 'last year repair', period: last, actorId: admin }))
    const merged = (await prisma.unit.create({ data: { buildingId: B, number: '2B', floor: 2, occupancy: 'TENANT_OCCUPIED' } })).id
    await tx((t) => addCharge(t, { buildingId: B, unitId: merged, type: 'GAS', amountPaisa: 15000n, note: 'before merge', period: last, actorId: admin }))
    await prisma.unit.update({ where: { id: merged }, data: { occupancy: 'MERGED', mergedWithUnitId: units['1A'] } })

    const g = await billYear(B, 'GAS', cur.year)
    const a = g.flats.find((f) => f.id === units['1A'])!
    assert.equal(a.earlier - before.earlier, 100000, 'opening balance + last year')
    assert.equal(a.earlierParts.opening - before.earlierParts.opening, 70000)
    assert.equal(a.earlierParts.opening + a.earlierParts.years.reduce((s, y) => s + y.amount, 0), a.earlier, 'parts add up to Earlier')
    assert.equal(a.yearOwed, before.yearOwed, 'the opening balance is not counted in this year')
    const m = g.flats.find((f) => f.id === merged)
    assert.ok(m && m.merged && m.earlier === 15000, 'a merged flat with old dues stays on the page')
    // the page total equals everything owed on GAS bills
    const owed = (await prisma.bill.findMany({ where: { buildingId: B, type: 'GAS', status: { in: ['OPEN', 'PARTIAL'] }, OR: [{ kind: 'OPENING' }, { year: { lte: cur.year } }] } }))
      .reduce((s, b) => s + Number(b.amountPaisa - b.paidPaisa), 0)
    assert.equal(g.flats.reduce((s, f) => s + f.earlier + f.yearOwed, 0), owed)
    // last year's view: the repair is in its month, not in Earlier
    const ly = (await billYear(B, 'GAS', last.year)).flats.find((f) => f.id === units['1A'])!
    assert.equal(ly.months[last.month - 1]?.owed, 30000)
    assert.equal(ly.earlierParts.years.length, 0)
    await invariants()
  })

  test('cancelled bills can be replaced, re-issuing brings back a cancelled bill that had a reversed payment, and a raised bill uses the advance', async () => {
    const p5 = addMonths(cur, -5)
    const first = await tx((t) => issueBills(t, B, p5, ['SERVICE_CHARGE'], admin))
    assert.ok(first.count >= 3)
    const scBills = () => prisma.bill.findMany({ where: { buildingId: B, type: 'SERVICE_CHARGE', kind: 'REGULAR', year: p5.year, month: p5.month } })
    const a1 = (await scBills()).find((b) => b.unitId === units['1A'])!
    // pay then reverse 1A's bill, so a (voided) payment record still points at it
    const pay = await tx((t) => recordPayment(t, { buildingId: B, unitId: units['1A'], billType: 'SERVICE_CHARGE', amountPaisa: a1.amountPaisa - a1.paidPaisa, method: 'CASH', receivedAt: new Date(), billIds: [a1.id], actorId: admin }))
    await tx((t) => reversePayment(t, { buildingId: B, paymentId: pay.payment.id, reason: 'test reversal', actorId: admin }))
    for (const b of await scBills()) if (b.status !== 'VOID') await tx((t) => voidBill(t, B, b.id, 'wrong month', admin))
    const again = await tx((t) => issueBills(t, B, p5, ['SERVICE_CHARGE'], admin))
    assert.equal(again.count, first.count, 'every flat is billed again, including the one with a reversed payment')
    const back = (await scBills()).find((b) => b.unitId === units['1A'])!
    assert.equal(back.status, 'OPEN')
    assert.equal(back.paidPaisa, 0n)

    // an opening due that was cancelled can be entered again
    const o = await tx((t) => addCharge(t, { buildingId: B, unitId: units['1B'], type: 'SERVICE_CHARGE', amountPaisa: 50000n, note: 'old dues', period: p5, kind: 'OPENING', actorId: admin }))
    await tx((t) => voidBill(t, B, o.id, 'typo', admin))
    const o2 = await tx((t) => addCharge(t, { buildingId: B, unitId: units['1B'], type: 'SERVICE_CHARGE', amountPaisa: 55000n, note: 'old dues (fixed)', period: p5, kind: 'OPENING', actorId: admin }))
    assert.equal(o2.amountPaisa, 55000n)
    assert.equal(o2.status, 'OPEN')

    // raising a bill's amount is settled from the flat's advance at once
    const adhoc = await tx((t) => addCharge(t, { buildingId: B, unitId: units['2A'], type: 'GAS', amountPaisa: 10000n, note: 'meter fix', period: cur, actorId: admin }))
    const owedGas = (await prisma.bill.findMany({ where: { unitId: units['2A'], type: 'GAS', status: { in: ['OPEN', 'PARTIAL'] } } })).reduce((s, b) => s + b.amountPaisa - b.paidPaisa, 0n)
    await tx((t) => recordPayment(t, { buildingId: B, unitId: units['2A'], billType: 'GAS', amountPaisa: owedGas + 30000n, method: 'CASH', receivedAt: new Date(), actorId: admin }))
    const adv = async () => (await creditsByType(B)).get('GAS') ?? 0
    const before = await adv()
    assert.ok(before >= 30000)
    await tx((t) => amendBill(t, B, adhoc.id, 25000n, 'meter fix cost more', admin))
    assert.equal(before - (await adv()), 15000, 'the extra ৳150 came out of the advance')
    assert.equal((await prisma.bill.findUnique({ where: { id: adhoc.id } }))!.status, 'PAID')
    await assert.rejects(tx((t) => amendBill(t, B, adhoc.id, 0n, 'zero', admin)))
    await invariants()
  })

  test('activity log records every kind of transaction and change, in plain words', async () => {
    const all = await activityLog(B, { page: 1 })
    const actions = new Set((await prisma.auditLog.findMany({ where: { buildingId: B }, select: { action: true } })).map((a) => a.action))
    for (const a of ['payment.record', 'payment.reverse', 'credit.apply', 'bills.issue', 'bill.void', 'bill.amend', 'usage.save', 'total.save', 'expense.create', 'expense.void', 'fund.transfer', 'rent.payout', 'period.close', 'period.reopen', 'module.create', 'module.update'])
      assert.ok(actions.has(a), `missing log entry: ${a}`)
    assert.ok(all.entries.every((e) => e.title && !/^[a-z]+ [a-z]+$/.test(e.title)), 'every entry has a readable title')
    const pay = (await activityLog(B, { category: 'payments' })).entries
    assert.ok(pay.length > 0 && pay.every((e) => e.category === 'payments'))
    const rec = pay.find((e) => e.action === 'payment.record')!
    assert.match(rec.title, /payment received/)
    assert.ok(rec.amount && rec.amount > 0 && rec.flat)
    const none = await activityLog(B, { from: '2001-01-01', to: '2001-01-02' })
    assert.equal(none.count, 0)
  })

  test('combined receipt merges a flat’s payments by date, lists current dues, and renders a PDF', async () => {
    const pays = await prisma.payment.findMany({ where: { buildingId: B, unitId: units['1A'], verificationStatus: 'VERIFIED' }, orderBy: { receivedAt: 'asc' } })
    assert.ok(pays.length >= 2, 'test flat has at least two payments')
    // move one payment to an earlier day so the receipt spans two dates
    await prisma.payment.update({ where: { id: pays[0].id }, data: { receivedAt: new Date(Date.now() - 3 * 86_400_000) } })
    const r = await combinedReceipt(B, pays.map((p) => p.id))
    assert.equal(r.payments.length, pays.length)
    assert.equal(r.total, pays.reduce((x, p) => x + Number(p.amountPaisa), 0))
    assert.ok(r.multipleDays && r.days.length >= 2)
    const st = await unitStatement(B, units['1A'])
    assert.equal(r.dueTotal, st!.due, 'dues on the receipt = what the flat owes')
    const pdf = await receiptPdf(r)
    assert.equal(Buffer.from(pdf).subarray(0, 5).toString(), '%PDF-')
    const other = await prisma.payment.findFirst({ where: { buildingId: B, unitId: units['1B'], verificationStatus: 'VERIFIED' } })
    await assert.rejects(combinedReceipt(B, [pays[0].id, other!.id]), /one flat/)
    await assert.rejects(combinedReceipt(B, []), /at least one/)
  })
})
