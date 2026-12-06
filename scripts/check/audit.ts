/**
 * Read-only money audit. Recomputes every balance from raw records and checks the rules the app
 * relies on. Usage: npx tsx scripts/check/audit.ts   (uses DATABASE_URL)
 */
import { prisma } from '@/lib/prisma'
import { fundOfBill } from '@/server/core'
import { dashboard, receivables, fundSummary, periodReport, unitStatement } from '@/server/reports'
import { billYear } from '@/server/billgrid'
import { currentPeriod } from '@/server/domain/periods'
import { getModules, hiddenCodes } from '@/server/modules'

const out: Record<string, string[]> = {}
const bad = (check: string, msg: string) => (out[check] ??= []).push(msg)
const tk = (p: bigint | number) => (Number(p) / 100).toFixed(2)

async function main() {
  const [bills, payments, allocs, ledger, expenses, periods, units] = await Promise.all([
    prisma.bill.findMany(),
    prisma.payment.findMany(),
    prisma.paymentAllocation.findMany(),
    prisma.ledgerEntry.findMany(),
    prisma.expense.findMany(),
    prisma.billingPeriod.findMany(),
    prisma.unit.findMany({ select: { id: true, buildingId: true, number: true, occupancy: true } }),
  ])
  const billById = new Map(bills.map((b) => [b.id, b]))
  const payById = new Map(payments.map((p) => [p.id, p]))
  const unitById = new Map(units.map((u) => [u.id, u]))
  const ledgerBySource = new Map<string, typeof ledger>()
  for (const l of ledger) { const k = `${l.sourceType}:${l.sourceId}`; (ledgerBySource.get(k) ?? ledgerBySource.set(k, []).get(k)!).push(l) }

  // 1. Bills: paid = live allocations; status; never overpaid
  const liveBy = new Map<string, bigint>()
  for (const a of allocs) if (!a.voidedAt) liveBy.set(a.billId, (liveBy.get(a.billId) ?? 0n) + a.amountPaisa)
  for (const b of bills) {
    const live = liveBy.get(b.id) ?? 0n
    if (b.status === 'VOID') { if (live) bad('void bill still has payments', `${b.id} ${tk(live)}`); continue }
    if (live !== b.paidPaisa) bad('bill paid ≠ its payments', `${b.type} ${b.year}-${b.month} flat ${unitById.get(b.unitId)?.number}: paid ${tk(b.paidPaisa)}, payments ${tk(live)}`)
    const want = b.paidPaisa >= b.amountPaisa ? 'PAID' : b.paidPaisa > 0n ? 'PARTIAL' : 'OPEN'
    if (b.status !== want) bad('bill status wrong', `${b.id} ${b.status} → ${want}`)
    if (b.paidPaisa > b.amountPaisa) bad('bill overpaid', `${b.id} by ${tk(b.paidPaisa - b.amountPaisa)}`)
    if (b.amountPaisa <= 0n) bad('bill with zero/negative amount', `${b.type} ${b.year}-${b.month} flat ${unitById.get(b.unitId)?.number} ${b.kind}`)
    if (unitById.get(b.unitId)?.buildingId !== b.buildingId) bad('bill flat in another building', b.id)
  }

  // 2. Allocations: belong to the payment's flat/building/type, never exceed the payment, live only on verified payments
  const appliedBy = new Map<string, bigint>()
  for (const a of allocs) {
    const p = payById.get(a.paymentId), b = billById.get(a.billId)
    if (!p || !b) { bad('allocation points nowhere', a.id); continue }
    if (a.amountPaisa <= 0n) bad('allocation ≤ 0', a.id)
    if (!a.voidedAt) {
      appliedBy.set(p.id, (appliedBy.get(p.id) ?? 0n) + a.amountPaisa)
      if (p.verificationStatus !== 'VERIFIED') bad('live allocation on a non-verified payment', `receipt #${p.receiptNo} (${p.verificationStatus})`)
    }
    if (p.unitId !== b.unitId) bad('payment paid another flat’s bill', `receipt #${p.receiptNo}`)
    if (p.buildingId !== b.buildingId) bad('payment paid a bill in another building', `receipt #${p.receiptNo}`)
    if (p.billType && p.billType !== b.type) bad('typed payment paid another type', `receipt #${p.receiptNo} ${p.billType} → ${b.type}`)
    // ledger: one COLLECTION into the bill's fund, reversed iff the allocation is voided
    const ls = ledgerBySource.get(`PaymentAllocation:${a.id}`) ?? []
    const col = ls.filter((l) => l.kind === 'COLLECTION'), rev = ls.filter((l) => l.kind === 'REVERSAL')
    // (demo seed: payments reversed before any ledger posting have no entries at all, netting to zero)
    if (col.length !== 1) { if (!(a.voidedAt && ls.length === 0)) bad('allocation without exactly one ledger collection', `receipt #${p.receiptNo} → ${b.type} ${b.year}-${b.month}: ${col.length}`) }
    else {
      if (col[0].amountPaisa !== a.amountPaisa) bad('ledger collection ≠ allocation', `receipt #${p.receiptNo}`)
      if (col[0].fund !== fundOfBill(b.type)) bad('collection in the wrong fund', `receipt #${p.receiptNo} ${col[0].fund} vs ${b.type}`)
      if (col[0].unitId !== b.unitId) bad('collection tagged to the wrong flat', `receipt #${p.receiptNo}`)
    }
    const net = ls.reduce((s, l) => s + l.amountPaisa, 0n)
    if (a.voidedAt ? net !== 0n : net !== a.amountPaisa) bad('allocation ledger net wrong', `receipt #${p.receiptNo}: net ${tk(net)} (voided ${!!a.voidedAt})`)
    if (rev.length > 1) bad('allocation reversed twice', a.id)
  }
  for (const p of payments) {
    const ap = appliedBy.get(p.id) ?? 0n
    if (ap > p.amountPaisa) bad('payment over-allocated', `receipt #${p.receiptNo}: ${tk(ap)} of ${tk(p.amountPaisa)}`)
    if (p.amountPaisa <= 0n) bad('payment ≤ 0', `receipt #${p.receiptNo}`)
    if (p.verificationStatus === 'REVERSED' && !p.reversedAt) bad('reversed payment without date', `#${p.receiptNo}`)
  }
  const dupReceipt = new Map<string, number>()
  for (const p of payments) { const k = `${p.buildingId}:${p.receiptNo}`; dupReceipt.set(k, (dupReceipt.get(k) ?? 0) + 1) }
  for (const [k, c] of dupReceipt) if (c > 1) bad('duplicate receipt number', `${k} ×${c}`)

  // 3. Expenses: one EXPENSE entry, reversed iff voided
  for (const e of expenses) {
    const ls = ledgerBySource.get(`Expense:${e.id}`) ?? []
    const net = ls.reduce((s, l) => s + l.amountPaisa, 0n)
    if (ls.filter((l) => l.kind === 'EXPENSE').length !== 1) bad('expense without exactly one ledger entry', `${e.title} ${tk(e.amountPaisa)}`)
    if (e.voidedAt ? net !== 0n : net !== -e.amountPaisa) bad('expense ledger net wrong', `${e.title}: ${tk(net)}`)
    if (ls.some((l) => l.fund !== e.fund)) bad('expense posted to another fund', e.title)
    if (e.fund === 'RENT') bad('expense paid from rent', e.title)
    const d = new Date(e.date.getTime() + 6 * 3600_000)
    if (d.getUTCFullYear() !== e.year || d.getUTCMonth() + 1 !== e.month) bad('expense month ≠ its date', `${e.title} ${e.date.toISOString()} vs ${e.year}-${e.month}`)
  }

  // 4. Ledger: sources exist; reversals point at something; rent per flat never negative
  const known = new Set([...allocs.map((a) => `PaymentAllocation:${a.id}`), ...expenses.map((e) => `Expense:${e.id}`)])
  for (const l of ledger) {
    if ((l.sourceType === 'PaymentAllocation' || l.sourceType === 'Expense') && !known.has(`${l.sourceType}:${l.sourceId}`)) bad('ledger entry with a missing source', `${l.kind} ${l.fund} ${tk(l.amountPaisa)}`)
    if (l.kind === 'REVERSAL' && !l.reversesId) bad('reversal without original', l.id)
  }
  const rentBy = new Map<string, bigint>()
  for (const l of ledger) if (l.fund === 'RENT' && l.unitId) rentBy.set(l.unitId, (rentBy.get(l.unitId) ?? 0n) + l.amountPaisa)
  for (const [u, v] of rentBy) if (v < 0n) bad('more rent paid out than held', `flat ${unitById.get(u)?.number}: ${tk(v)}`)

  // 5. Closed months: nothing posted into them after closing; frozen fund figures still match
  for (const bp of periods.filter((x) => x.status === 'CLOSED' && x.closedAt)) {
    const late = ledger.filter((l) => l.buildingId === bp.buildingId && l.periodYear === bp.year && l.periodMonth === bp.month && l.createdAt > bp.closedAt!)
    if (late.length) bad('posted into a closed month', `${bp.year}-${bp.month}: ${late.length} entries`)
    const snap = bp.snapshot as any
    if (snap?.funds) {
      const now = await fundSummary(bp.buildingId, bp, true)
      for (const f of snap.funds) { const c = now.find((x) => x.fund === f.fund); if (c && c.closing !== f.closing) bad('closed month’s fund figures changed', `${bp.year}-${bp.month} ${f.fund}: frozen ${tk(f.closing)}, now ${tk(c.closing)}`) }
    }
  }

  // 6. Screens agree with each other (per building)
  const cur = currentPeriod()
  for (const b of await prisma.building.findMany({ select: { id: true, name: true } })) {
    const mods = await getModules(b.id), hidden = hiddenCodes(mods)
    const d = await dashboard(b.id)
    const rv = await receivables(b.id)
    const rvTotal = rv.reduce((s, x) => s + x.outstanding, 0)
    if (d.receivables.total !== rvTotal) bad('dashboard dues ≠ dues list', `${b.name}: ${tk(d.receivables.total)} vs ${tk(rvTotal)}`)
    // Bills page (all visible types, current year): earlier + this year + later = dues list
    let grid = 0
    for (const m of mods.filter((x) => !hidden.includes(x.code))) {
      const g = await billYear(b.id, m.code, cur.year)
      grid += g.flats.reduce((s, f) => s + f.earlier + f.yearOwed, 0)
    }
    const later = rv.filter((x) => x.kind !== 'OPENING' && x.period.year > cur.year).reduce((s, x) => s + x.outstanding, 0)
    if (grid + later !== rvTotal) bad('Bills page dues ≠ dues list', `${b.name}: ${tk(grid + later)} vs ${tk(rvTotal)}`)
    // fund summary closing = ledger totals
    const fs = await fundSummary(b.id, cur)
    for (const f of fs) {
      const sum = ledger.filter((l) => l.buildingId === b.id && l.fund === f.fund && (l.periodYear < cur.year || (l.periodYear === cur.year && l.periodMonth <= cur.month))).reduce((s, l) => s + l.amountPaisa, 0n)
      if (BigInt(f.closing) !== sum) bad('fund report closing ≠ ledger', `${b.name} ${f.fund}: ${tk(f.closing)} vs ${tk(sum)}`)
    }
    const op = fs.filter((f) => f.fund !== 'RENT').reduce((s, f) => s + f.closing, 0)
    if (op !== d.cash.operating) bad('dashboard cash ≠ fund report', `${b.name}: ${tk(d.cash.operating)} vs ${tk(op)}`)
    // money sitting in turned-off funds (left out of every total)
    const hiddenCash = ledger.filter((l) => l.buildingId === b.id && hidden.includes(l.fund)).reduce((s, l) => s + l.amountPaisa, 0n)
    if (hiddenCash !== 0n) bad('cash in turned-off bill types is left out of totals', `${b.name}: ${tk(hiddenCash)} (${hidden.filter((h) => ledger.some((l) => l.buildingId === b.id && l.fund === h)).join(', ')})`)
    // advances: cash received but not in any fund
    if (d.receivables.credits) bad('advances held outside every fund (not in cash totals)', `${b.name}: ${tk(d.receivables.credits)}`)
    // flat statements: running balance = dues − advance
    for (const u of units.filter((x) => x.buildingId === b.id)) {
      const st = await unitStatement(b.id, u.id)
      if (!st) continue
      const bal = st.lines.length ? st.lines[0].balance : 0
      if (bal !== st.net) bad('flat statement balance ≠ dues − advance', `${b.name} flat ${u.number}: running ${tk(bal)} vs ${tk(st.net)}`)
    }
    // period report: collected per type (bills of the month) vs fund inflow (cash this month)
    const pr = await periodReport(b.id, cur)
    if (pr.totals.outstanding < 0) bad('period report negative outstanding', b.name)
  }

  const keys = Object.keys(out)
  console.log(`Checked ${bills.length} bills, ${payments.length} payments, ${allocs.length} allocations, ${ledger.length} ledger entries, ${expenses.length} expenses, ${periods.length} periods.`)
  if (!keys.length) console.log('No problems found.')
  for (const k of keys) { console.log(`\n✗ ${k} (${out[k].length})`); for (const m of out[k].slice(0, 6)) console.log('   ' + m); if (out[k].length > 6) console.log(`   … ${out[k].length - 6} more`) }
  await prisma.$disconnect()
}
main().catch((e) => { console.error(e); process.exit(1) })
