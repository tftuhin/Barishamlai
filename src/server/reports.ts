/**
 * Read models. Every number on every screen comes from here, computed from the ledger and bills.
 * Amounts are returned as Number paisa (safe to 90 trillion taka) so they can cross to the client.
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { AGING_BUCKETS, agingBucket, collectionRate, outstanding, type AgingBucket } from './domain/receivables'
import { addMonths, comparePeriods, currentPeriod, periodKey, periodLabel, periodRange, type Period } from './domain/periods'
import { isManualMode } from './domain/charges'
import { buildingFunds, isOperating } from './funds'
import { activeModules, fundLabelOf, getModules, hiddenCodes, hiddenTypes, typeLabelOf } from './modules'

const n = (v: bigint | null | undefined) => Number(v ?? 0n)
const before = (p: Period) => ({ OR: [{ periodYear: { lt: p.year } }, { periodYear: p.year, periodMonth: { lt: p.month } }] })
const upTo = (p: Period) => ({ OR: [{ periodYear: { lt: p.year } }, { periodYear: p.year, periodMonth: { lte: p.month } }] })
const OPEN = { status: { in: ['OPEN', 'PARTIAL'] as ('OPEN' | 'PARTIAL')[] } }


// ── Per-flat aggregates in SQL (constant work per flat, however long the history) ──
/** Unapplied payment money (advance) per flat. Allocations never exceed a payment, so Σ per payment = the flat's credit. */
export async function creditsByUnit(buildingId: string, hidden: string[] = []): Promise<Map<string, number>> {
  const rows = await prisma.$queryRaw<{ unitId: string; type: string | null; credit: bigint }[]>`
    SELECT p."unitId", p."billType" AS type, SUM(p."amountPaisa" - COALESCE((
      SELECT SUM(a."amountPaisa") FROM "PaymentAllocation" a WHERE a."paymentId" = p.id AND a."voidedAt" IS NULL
    ), 0))::bigint AS credit
    FROM "Payment" p
    WHERE p."buildingId" = ${buildingId} AND p."verificationStatus" = 'VERIFIED' AND p."unitId" IS NOT NULL
    GROUP BY p."unitId", p."billType"`
  const out = new Map<string, number>()
  for (const r of rows) if (r.credit > 0n && !(r.type && hidden.includes(r.type))) out.set(r.unitId, (out.get(r.unitId) ?? 0) + n(r.credit))
  return out
}

/** Each flat's latest verified payment, preferring real receipts over imported history. */
async function lastPaymentByUnit(buildingId: string, hidden: string[] = []) {
  const rows = await prisma.$queryRaw<{ id: string; unitId: string; receiptNo: number; amountPaisa: bigint; receivedAt: Date }[]>`
    SELECT DISTINCT ON (p."unitId") p.id, p."unitId", p."receiptNo", p."amountPaisa", p."receivedAt"
    FROM "Payment" p
    WHERE p."buildingId" = ${buildingId} AND p."verificationStatus" = 'VERIFIED' AND p."unitId" IS NOT NULL
      AND NOT (COALESCE(p."billType", '') = ANY(${hidden}::text[]))
    ORDER BY p."unitId", (p.method = 'LEGACY_IMPORT'), p."receivedAt" DESC`
  return new Map(rows.map((r) => [r.unitId, { id: r.id, receiptNo: Number(r.receiptNo), amount: n(r.amountPaisa), at: r.receivedAt.toISOString() }]))
}

const groupBy = <T, K>(xs: T[], key: (x: T) => K) => {
  const m = new Map<K, T[]>()
  for (const x of xs) { const k = key(x); const a = m.get(k); if (a) a.push(x); else m.set(k, [x]) }
  return m
}

// ── Funds ──────────────────────────────────────────────────────────────────
export async function fundSummary(buildingId: string, p: Period, all = false) {
  const [codes, modules, open, mov] = await Promise.all([
    all ? prisma.ledgerEntry.groupBy({ by: ['fund'], where: { buildingId } }).then(async (used) => Array.from(new Set([...(await buildingFunds(buildingId)), ...used.map((u) => u.fund)]))) : buildingFunds(buildingId),
    getModules(buildingId),
    prisma.ledgerEntry.groupBy({ by: ['fund'], where: { buildingId, ...before(p) }, _sum: { amountPaisa: true } }),
    prisma.ledgerEntry.findMany({ where: { buildingId, periodYear: p.year, periodMonth: p.month }, select: { fund: true, amountPaisa: true, kind: true } }),
  ])
  return codes.map((fund) => {
    const opening = n(open.find((o) => o.fund === fund)?._sum.amountPaisa)
    const rows = mov.filter((m) => m.fund === fund)
    const inflow = rows.filter((r) => r.amountPaisa > 0n).reduce((s, r) => s + n(r.amountPaisa), 0)
    const outflow = rows.filter((r) => r.amountPaisa < 0n).reduce((s, r) => s - n(r.amountPaisa), 0)
    return { fund, label: fundLabelOf(modules, fund), opening, inflow, outflow, closing: opening + inflow - outflow }
  })
}

// ── Dashboard ──────────────────────────────────────────────────────────────
export async function dashboard(buildingId: string, now = new Date()) {
  const cur = currentPeriod(now)
  const start = addMonths(cur, -11)
  const prev = addMonths(cur, -1)
  const hidden = await hiddenTypes(buildingId)
  const shownPay = { OR: [{ billType: null }, { billType: { notIn: hidden } }] }

  const [balances, openBills, units, modules, periodRows, ledger12, bills12, credits, recent, lastPeriod, codes, monthBills] = await Promise.all([
    prisma.ledgerEntry.groupBy({ by: ['fund'], where: { buildingId }, _sum: { amountPaisa: true } }),
    prisma.bill.findMany({ where: { buildingId, ...OPEN, type: { notIn: hidden } }, select: { id: true, unitId: true, type: true, dueDate: true, amountPaisa: true, paidPaisa: true } }),
    prisma.unit.findMany({ where: { buildingId }, select: { id: true, number: true, floor: true, occupancy: true, tenantContactName: true, ownerContactName: true } }),
    getModules(buildingId),
    prisma.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId, year: cur.year, month: cur.month } } }),
    prisma.ledgerEntry.groupBy({
      by: ['periodYear', 'periodMonth', 'kind', 'fund', 'sourceType'],
      where: { buildingId, fund: { notIn: hidden }, ...upTo(cur), NOT: before(start) },
      _sum: { amountPaisa: true },
    }),
    prisma.bill.groupBy({
      by: ['year', 'month'],
      where: { buildingId, type: { notIn: hidden }, status: { not: 'VOID' }, kind: { not: 'OPENING' }, OR: [{ year: { gt: start.year } }, { year: start.year, month: { gte: start.month } }] },
      _sum: { amountPaisa: true, paidPaisa: true },
    }),
    creditsByUnit(buildingId, hidden),
    prisma.payment.findMany({
      where: { buildingId, method: { not: 'LEGACY_IMPORT' }, ...shownPay }, orderBy: { receivedAt: 'desc' }, take: 6,
      select: { id: true, receiptNo: true, amountPaisa: true, method: true, receivedAt: true, verificationStatus: true, unit: { select: { number: true } } },
    }),
    prisma.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId, year: prev.year, month: prev.month } } }),
    buildingFunds(buildingId),
    prisma.bill.groupBy({ by: ['type', 'kind'], where: { buildingId, year: cur.year, month: cur.month, kind: { not: 'OPENING' }, status: { not: 'VOID' } }, _sum: { amountPaisa: true, paidPaisa: true } }),
  ])

  const fund: Record<string, number> = Object.fromEntries(codes.map((f) => [f, n(balances.find((b) => b.fund === f)?._sum.amountPaisa)]))
  const operatingCash = codes.filter(isOperating).reduce((s, f) => s + fund[f], 0)

  // Receivables & aging
  const aging = Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, 0])) as Record<AgingBucket, number>
  const perUnit = new Map<string, { due: number; oldest: Date }>()
  for (const b of openBills) {
    const o = n(outstanding(b))
    aging[agingBucket(b.dueDate, now)] += o
    const u = perUnit.get(b.unitId) ?? { due: 0, oldest: b.dueDate }
    u.due += o
    if (b.dueDate < u.oldest) u.oldest = b.dueDate
    perUnit.set(b.unitId, u)
  }
  const receivable = Object.values(aging).reduce((a, b) => a + b, 0)
  const overdue = receivable - aging.current
  const unitById = new Map(units.map((u) => [u.id, u]))
  const debtors = [...perUnit.entries()]
    .map(([id, v]) => ({ unitId: id, number: unitById.get(id)?.number ?? '?', name: unitById.get(id)?.tenantContactName ?? unitById.get(id)?.ownerContactName ?? null, due: v.due, oldestDays: Math.max(0, Math.floor((now.getTime() - v.oldest.getTime()) / 86_400_000)) }))
    .sort((a, b) => b.due - a.due)
  let creditTotal = 0
  credits.forEach((c) => { creditTotal += c })

  // 12-month trend
  const trend = Array.from({ length: 12 }, (_, i) => {
    const p = addMonths(start, i)
    const l = ledger12.filter((r) => r.periodYear === p.year && r.periodMonth === p.month)
    const sum = (pred: (r: (typeof l)[number]) => boolean) => l.filter(pred).reduce((s, r) => s + n(r._sum.amountPaisa), 0)
    const b = bills12.find((r) => r.year === p.year && r.month === p.month)
    const billed = n(b?._sum.amountPaisa), settled = n(b?._sum.paidPaisa)
    const isCol = (r: (typeof l)[number]) => r.kind === 'COLLECTION' || (r.kind === 'REVERSAL' && r.sourceType === 'PaymentAllocation')
    const isExp = (r: (typeof l)[number]) => r.kind === 'EXPENSE' || (r.kind === 'REVERSAL' && r.sourceType === 'Expense')
    return {
      key: periodKey(p), label: periodLabel(p, true),
      billed, settled, rate: collectionRate(BigInt(billed), BigInt(settled)),
      operatingIn: sum((r) => r.fund !== 'RENT' && isCol(r)),
      rentIn: sum((r) => r.fund === 'RENT' && isCol(r)),
      spent: -sum(isExp),
    }
  })
  const thisMonth = trend[11], lastMonth = trend[10]

  // Workflow status for the current month
  const enabledMods = activeModules(modules)
  const enabled = enabledMods.map((m) => m.code)
  // only types that are turned on count as issued (the period may list types switched off since)
  const issued = new Set([...(periodRows?.issued ?? []), ...monthBills.filter((b) => b.kind === 'REGULAR').map((b) => b.type)].filter((t) => enabled.includes(t)))
  // this month's bills, paid so far, per type
  const byType = enabledMods.map((m) => {
    const rows = monthBills.filter((b) => b.type === m.code)
    const billed = rows.reduce((s, b) => s + n(b._sum.amountPaisa), 0), paid = rows.reduce((s, b) => s + n(b._sum.paidPaisa), 0)
    return { type: m.code, label: m.name, billed, paid, rate: billed ? paid / billed : null }
  }).filter((x) => x.billed > 0)
  const occupiedCount = units.filter((u) => u.occupancy === 'OWNER_OCCUPIED' || u.occupancy === 'TENANT_OCCUPIED').length

  // Things that need the admin's attention
  const alerts: { level: 'high' | 'medium' | 'low'; text: string; href: string }[] = []
  const unissued = enabledMods.filter((m) => !issued.has(m.code))
  const auto = unissued.filter((m) => !isManualMode(m.mode)), manual = unissued.filter((m) => isManualMode(m.mode))
  if (auto.length) alerts.push({ level: 'high', text: `${periodLabel(cur)}: ${auto.map((m) => m.name).join(', ')} not issued yet`, href: '/dashboard/close' })
  if (manual.length) alerts.push({ level: 'medium', text: `Enter this month’s ${manual.map((m) => m.name.toLowerCase()).join(', ')} to bill ${manual.length > 1 ? 'them' : 'it'}`, href: '/dashboard/close' })
  if (lastPeriod && lastPeriod.status !== 'CLOSED') alerts.push({ level: 'medium', text: `${periodLabel(prev)} is still open — close it to lock the books`, href: `/dashboard/close?p=${periodKey(prev)}` })
  const chronic = debtors.filter((d) => d.oldestDays > 60)
  if (chronic.length) alerts.push({ level: 'high', text: `${chronic.length} flat${chronic.length > 1 ? 's' : ''} with dues older than 60 days`, href: '/dashboard/receivables?age=d61_90' })
  for (const f of codes.filter(isOperating)) if (fund[f] < 0) alerts.push({ level: 'high', text: `${fundLabelOf(modules, f)} fund is overdrawn`, href: `/dashboard/funds?fund=${f}` })
  if (fund.RENT > 0) alerts.push({ level: 'low', text: 'Rent collected and waiting to be paid to owners', href: '/dashboard/funds?fund=RENT' })

  return {
    period: cur, periodLabel: periodLabel(cur),
    cash: { operating: operatingCash, rentHeld: fund.RENT ?? 0, byFund: codes.map((f) => ({ fund: f, label: fundLabelOf(modules, f), balance: fund[f] })) },
    receivables: { total: receivable, overdue, aging: AGING_BUCKETS.map((b) => ({ ...b, amount: aging[b.key] })), flatsWithDues: perUnit.size, debtors: debtors.slice(0, 6), credits: creditTotal },
    month: {
      billed: thisMonth.billed, settled: thisMonth.settled, rate: thisMonth.rate, lastRate: lastMonth.rate,
      collected: thisMonth.operatingIn + thisMonth.rentIn, spent: thisMonth.spent,
      lastCollected: lastMonth.operatingIn + lastMonth.rentIn, lastSpent: lastMonth.spent,
      byType,
    },
    trend,
    workflow: {
      status: periodRows?.status ?? 'OPEN', enabled, enabledNames: enabledMods.map((m) => m.name), issued: [...issued],
      previousClosed: !lastPeriod || lastPeriod.status === 'CLOSED',
    },
    occupancy: {
      total: units.length, occupied: occupiedCount,
      tenant: units.filter((u) => u.occupancy === 'TENANT_OCCUPIED').length,
      owner: units.filter((u) => u.occupancy === 'OWNER_OCCUPIED').length,
      vacant: units.filter((u) => u.occupancy === 'VACANT').length,
    },
    alerts,
    recent: recent.map((r) => ({ ...r, amountPaisa: n(r.amountPaisa) })),
  }
}

// ── Receivables ────────────────────────────────────────────────────────────
export async function receivables(buildingId: string, now = new Date()) {
  const hidden = await hiddenTypes(buildingId)
  const bills = await prisma.bill.findMany({
    where: { buildingId, ...OPEN, type: { notIn: hidden } },
    orderBy: [{ dueDate: 'asc' }],
    select: { id: true, unitId: true, type: true, kind: true, year: true, month: true, dueDate: true, amountPaisa: true, paidPaisa: true, status: true, note: true, unit: { select: { number: true, floor: true, tenantContactName: true, ownerContactName: true } } },
  })
  return bills.map((b) => ({
    id: b.id, unitId: b.unitId, unit: b.unit.number, floor: b.unit.floor, who: b.unit.tenantContactName ?? b.unit.ownerContactName,
    type: b.type, kind: b.kind, period: { year: b.year, month: b.month }, periodLabel: periodLabel({ year: b.year, month: b.month }, true),
    dueDate: b.dueDate, amount: n(b.amountPaisa), paid: n(b.paidPaisa), outstanding: n(outstanding(b)), status: b.status, note: b.note,
    bucket: agingBucket(b.dueDate, now),
  }))
}

// ── Flat statement ─────────────────────────────────────────────────────────
export async function unitStatement(buildingId: string, unitId: string) {
  const unit = await prisma.unit.findFirst({
    where: { id: unitId, buildingId },
    include: { owner: { select: { name: true, email: true, phone: true } }, tenant: { select: { name: true, email: true, phone: true } }, mergedWith: { select: { number: true } }, mergedUnits: { select: { number: true } } },
  })
  if (!unit) return null
  const modules = await getModules(buildingId)
  const hidden = hiddenCodes(modules)
  const [bills, paymentsAll, rent] = await Promise.all([
    prisma.bill.findMany({ where: { unitId, type: { notIn: hidden } }, orderBy: [{ year: 'asc' }, { month: 'asc' }, { createdAt: 'asc' }] }),
    prisma.payment.findMany({ where: { unitId }, orderBy: { receivedAt: 'asc' }, include: { allocations: { include: { bill: { select: { type: true, month: true, year: true } } } } } }),
    prisma.ledgerEntry.aggregate({ where: { unitId, fund: 'RENT' }, _sum: { amountPaisa: true } }),
  ])
  const payments = paymentsAll.filter((p) => !(p.billType && hidden.includes(p.billType)))
  const label = (code: string) => typeLabelOf(modules, code)

  type Line = { at: Date; kind: 'charge' | 'payment' | 'reversal'; text: string; debit: number; credit: number; ref?: string; id: string; status?: string }
  const lines: Line[] = []
  for (const b of bills) {
    if (b.status === 'VOID') continue
    lines.push({
      at: b.kind === 'OPENING' ? b.dueDate : new Date(Date.UTC(b.year, b.month - 1, 1)), kind: 'charge', id: b.id, status: b.status,
      text: `${label(b.type)} — ${b.kind === 'OPENING' ? 'opening balance' : periodLabel({ year: b.year, month: b.month }, true)}${b.kind === 'ADHOC' && b.note ? ` (${b.note})` : ''}`,
      debit: n(b.amountPaisa), credit: 0,
    })
  }
  // A payment counts only for what it paid on bills shown here: imported history without a type may
  // have paid a bill type that is now turned off, and those bills are not on the statement either.
  const shownAmount = (p: (typeof payments)[number]) => n(p.amountPaisa - p.allocations
    .filter((a) => hidden.includes(a.bill.type) && (p.verificationStatus === 'REVERSED' || !a.voidedAt))
    .reduce((s, a) => s + a.amountPaisa, 0n))
  for (const p of payments) {
    if (p.verificationStatus === 'REJECTED') continue
    const amount = shownAmount(p)
    if (amount <= 0) continue
    lines.push({
      at: p.receivedAt, kind: 'payment', id: p.id, ref: `#${p.receiptNo}`,
      text: p.method === 'LEGACY_IMPORT' ? (p.notes?.startsWith('Opening advance') ? 'Advance carried in' : 'Paid (imported history)') : `${p.billType ? `${label(p.billType)} payment` : 'Payment'} — ${p.method.replace('_', ' ').toLowerCase()}`,
      debit: 0, credit: amount,
    })
    if (p.verificationStatus === 'REVERSED' && p.reversedAt) {
      lines.push({ at: p.reversedAt, kind: 'reversal', id: `${p.id}-r`, ref: `#${p.receiptNo}`, text: `Payment reversed — ${p.reversalReason ?? ''}`, debit: amount, credit: 0 })
    }
  }
  lines.sort((a, b) => a.at.getTime() - b.at.getTime() || (a.kind === 'charge' ? -1 : 1))
  let bal = 0
  const withBal = lines.map((l) => ({ ...l, balance: (bal += l.debit - l.credit) }))
  const open = bills.filter((b) => b.status === 'OPEN' || b.status === 'PARTIAL')
  const due = open.reduce((s, b) => s + n(outstanding(b)), 0)
  const credit = payments
    .filter((p) => p.verificationStatus === 'VERIFIED')
    .reduce((s, p) => s + n(p.amountPaisa - p.allocations.filter((a) => !a.voidedAt).reduce((x, a) => x + a.amountPaisa, 0n)), 0)
  // (advance above: unapplied money only, which by definition paid no bill, hidden or not)

  return {
    unit: { ...unit, monthlyRentPaisa: n(unit.monthlyRentPaisa), serviceChargePaisa: unit.serviceChargePaisa == null ? null : n(unit.serviceChargePaisa) },
    lines: withBal.reverse(), due, credit, net: due - credit, rentHeld: hidden.includes('RENT') ? 0 : n(rent._sum.amountPaisa),
    openBills: open.map((b) => ({ id: b.id, type: b.type, kind: b.kind, label: `${label(b.type)} · ${b.kind === 'OPENING' ? 'Opening' : periodLabel({ year: b.year, month: b.month }, true)}`, outstanding: n(outstanding(b)), amount: n(b.amountPaisa), paid: n(b.paidPaisa), dueDate: b.dueDate, year: b.year, month: b.month })),
    payments: payments.filter((p) => p.method !== 'LEGACY_IMPORT').reverse().map((p) => ({ id: p.id, receiptNo: p.receiptNo, billType: p.billType, typeLabel: p.billType ? label(p.billType) : null, amount: n(p.amountPaisa), method: p.method, receivedAt: p.receivedAt, status: p.verificationStatus, reference: p.externalReference })),
  }
}

// ── Period report (also frozen into the period at close) ───────────────────
/** `all` includes turned-off bill types (used for the snapshot frozen at close). */
export async function periodReport(buildingId: string, p: Period, opts: { all?: boolean } = {}) {
  const hidden = opts.all ? [] : await hiddenTypes(buildingId)
  const [funds, bills, expenses, bp, building, modules, collected] = await Promise.all([
    fundSummary(buildingId, p, opts.all),
    prisma.bill.groupBy({ by: ['type'], where: { buildingId, type: { notIn: hidden }, year: p.year, month: p.month, status: { not: 'VOID' }, kind: { not: 'OPENING' } }, _sum: { amountPaisa: true, paidPaisa: true }, _count: true }),
    prisma.expense.findMany({ where: { buildingId, fund: { notIn: hidden }, year: p.year, month: p.month, voidedAt: null }, orderBy: { date: 'asc' }, select: { id: true, title: true, fund: true, category: true, amountPaisa: true, date: true, payee: true } }),
    prisma.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId, year: p.year, month: p.month } } }),
    prisma.building.findUnique({ where: { id: buildingId }, select: { name: true, address: true } }),
    getModules(buildingId),
    collectionsByType(buildingId, p),
  ])
  const billing = bills.map((b) => ({
    type: b.type, label: typeLabelOf(modules, b.type), count: b._count, billed: n(b._sum.amountPaisa), collected: n(b._sum.paidPaisa),
    outstanding: n(b._sum.amountPaisa) - n(b._sum.paidPaisa), rate: collectionRate(b._sum.amountPaisa ?? 0n, b._sum.paidPaisa ?? 0n),
  }))
  const totals = {
    billed: billing.reduce((s, b) => s + b.billed, 0), collected: billing.reduce((s, b) => s + b.collected, 0),
    spent: expenses.reduce((s, e) => s + n(e.amountPaisa), 0),
  }
  return {
    building, period: p, label: periodLabel(p), status: bp?.status ?? 'OPEN', closedAt: bp?.closedAt ?? null,
    funds, billing, totals: { ...totals, outstanding: totals.billed - totals.collected, rate: collectionRate(BigInt(totals.billed), BigInt(totals.collected)) },
    expenses: expenses.map((e) => ({ ...e, amountPaisa: n(e.amountPaisa), fundLabel: fundLabelOf(modules, e.fund) })),
    collections: collected.filter((c) => !hidden.includes(c.type)).map((c) => ({ ...c, label: typeLabelOf(modules, c.type) })),
  }
}

export async function periodsList(buildingId: string) {
  const rows = await prisma.billingPeriod.findMany({ where: { buildingId }, orderBy: [{ year: 'desc' }, { month: 'desc' }], select: { year: true, month: true, status: true, closedAt: true, issued: true } })
  return rows.map((r) => ({ ...r, key: periodKey(r), label: periodLabel(r) }))
}

export { comparePeriods }

// ── Building grid (dashboard floor map) ────────────────────────────────────
/** Per-flat snapshot for the dashboard grid: dues + ageing, advance, this month's bills, last payment. */
export async function buildingGrid(buildingId: string, now = new Date()) {
  const cur = currentPeriod(now)
  const hidden = await hiddenTypes(buildingId)
  const [units, open, month, credits, lastPay] = await Promise.all([
    prisma.unit.findMany({
      where: { buildingId }, orderBy: [{ floor: 'desc' }, { number: 'asc' }],
      select: { id: true, number: true, floor: true, occupancy: true, tenantContactName: true, ownerContactName: true, mergedWith: { select: { number: true } } },
    }),
    prisma.bill.findMany({
      where: { buildingId, ...OPEN, type: { notIn: hidden } }, orderBy: [{ year: 'asc' }, { month: 'asc' }],
      select: { id: true, unitId: true, type: true, kind: true, year: true, month: true, dueDate: true, amountPaisa: true, paidPaisa: true },
    }),
    prisma.bill.findMany({
      where: { buildingId, type: { notIn: hidden }, year: cur.year, month: cur.month, kind: { not: 'OPENING' }, status: { not: 'VOID' } },
      select: { unitId: true, type: true, amountPaisa: true, paidPaisa: true, status: true, dueDate: true },
    }),
    creditsByUnit(buildingId, hidden),
    lastPaymentByUnit(buildingId, hidden),
  ])
  const openBy = groupBy(open, (b) => b.unitId)
  const monthBy = groupBy(month, (b) => b.unitId)
  const DAY = 86400000
  const flats = units.map((u) => {
    const mine = openBy.get(u.id) ?? []
    const overdueDays = mine.reduce((m, b) => Math.max(m, Math.floor((now.getTime() - b.dueDate.getTime()) / DAY)), 0)
    const credit = credits.get(u.id) ?? 0
    return {
      id: u.id, number: u.number, floor: u.floor, occupancy: u.occupancy, mergedWith: u.mergedWith?.number ?? null,
      who: u.tenantContactName ?? u.ownerContactName,
      due: mine.reduce((s, b) => s + n(outstanding(b)), 0), overdueDays, credit,
      bills: mine.map((b) => ({
        id: b.id, unitId: u.id, type: b.type, kind: b.kind, year: b.year, month: b.month, dueDate: b.dueDate.toISOString(), outstanding: n(outstanding(b)),
        periodLabel: b.kind === 'OPENING' ? 'Opening' : periodLabel({ year: b.year, month: b.month }, true),
      })),
      month: (monthBy.get(u.id) ?? []).map((b) => ({ type: b.type, billed: n(b.amountPaisa), paid: n(b.paidPaisa), status: b.status, overdue: b.status !== 'PAID' && b.dueDate < now })),
      last: lastPay.get(u.id) ?? null,
    }
  })
  const types = Array.from(new Set(month.map((b) => b.type)))
  return { period: periodLabel(cur), types, flats }
}
export type BuildingGridData = Awaited<ReturnType<typeof buildingGrid>>

// ── Collections by bill type, by the date the money was received ─────────────
type Range = { start: Date; end: Date }
/**
 * Timestamps are stored as UTC without a zone. A Date passed to raw SQL arrives as timestamptz and
 * Postgres would compare it using the server's TimeZone setting (e.g. Asia/Dhaka), shifting it by
 * hours. Send it as a plain UTC timestamp string so the comparison is always exact.
 */
const utc = (d: Date) => Prisma.sql`${d.toISOString().replace('T', ' ').replace('Z', '')}::timestamp`
const rangeOf = (r: Period | Range): Range => ('start' in r ? r : periodRange(r))

/**
 * Money received per bill type in a date range (by the receipt's date). Payments recorded for a
 * type count in full (including any advance); older payments without a type count by what they paid.
 */
export async function collectionsByType(buildingId: string, r: Period | Range) {
  const { start, end } = rangeOf(r)
  const rows = await prisma.$queryRaw<{ type: string; amount: bigint; receipts: number }[]>`
    SELECT type, SUM(amount)::bigint AS amount, COUNT(DISTINCT pid)::int AS receipts FROM (
      SELECT p."billType" AS type, p."amountPaisa" AS amount, p.id AS pid FROM "Payment" p
      WHERE p."buildingId" = ${buildingId} AND p."billType" IS NOT NULL AND p."verificationStatus" = 'VERIFIED'
        AND p."receivedAt" >= ${utc(start)} AND p."receivedAt" <= ${utc(end)}
      UNION ALL
      SELECT b.type, a."amountPaisa", p.id FROM "PaymentAllocation" a
      JOIN "Payment" p ON p.id = a."paymentId" JOIN "Bill" b ON b.id = a."billId"
      WHERE p."buildingId" = ${buildingId} AND p."billType" IS NULL AND p."verificationStatus" = 'VERIFIED' AND a."voidedAt" IS NULL
        AND p."receivedAt" >= ${utc(start)} AND p."receivedAt" <= ${utc(end)}
    ) x GROUP BY type`
  const hidden = await hiddenTypes(buildingId)
  return rows.filter((x) => !hidden.includes(x.type)).map((x) => ({ type: x.type, amount: n(x.amount), receipts: x.receipts }))
}

/** Receipts for one bill type in a date range, newest first. Reversed ones are listed but not totalled. */
export async function collectionList(buildingId: string, type: string, r: Period | Range) {
  const { start, end } = rangeOf(r)
  const rows = await prisma.$queryRaw<{ id: string; receiptNo: number; receivedAt: Date; method: string; status: string; unitId: string | null; unit: string | null; amount: bigint; applied: bigint; typed: boolean; reference: string | null }[]>`
    SELECT p.id, p."receiptNo", p."receivedAt", p.method::text, p."verificationStatus"::text AS status, p."unitId", u.number AS unit, p."externalReference" AS reference,
      CASE WHEN p."billType" IS NOT NULL THEN p."amountPaisa" ELSE COALESCE((
        SELECT SUM(a."amountPaisa") FROM "PaymentAllocation" a JOIN "Bill" b ON b.id = a."billId"
        WHERE a."paymentId" = p.id AND a."voidedAt" IS NULL AND b.type = ${type}), 0) END AS amount,
      COALESCE((SELECT SUM(a."amountPaisa") FROM "PaymentAllocation" a WHERE a."paymentId" = p.id AND a."voidedAt" IS NULL), 0) AS applied,
      (p."billType" IS NOT NULL) AS typed
    FROM "Payment" p LEFT JOIN "Unit" u ON u.id = p."unitId"
    WHERE p."buildingId" = ${buildingId} AND p."receivedAt" >= ${utc(start)} AND p."receivedAt" <= ${utc(end)}
      AND p."verificationStatus" IN ('VERIFIED', 'REVERSED')
      AND (p."billType" = ${type} OR (p."billType" IS NULL AND EXISTS (
        SELECT 1 FROM "PaymentAllocation" a JOIN "Bill" b ON b.id = a."billId" WHERE a."paymentId" = p.id AND b.type = ${type})))
    ORDER BY p."receivedAt" DESC, p."receiptNo" DESC
    LIMIT 500`
  return rows.map((x) => ({
    id: x.id, receiptNo: Number(x.receiptNo), receivedAt: x.receivedAt.toISOString(), method: x.method, status: x.status, unitId: x.unitId, unit: x.unit,
    reference: x.reference, amount: n(x.amount), advance: x.typed && x.status === 'VERIFIED' ? Math.max(0, n(x.amount) - n(x.applied)) : 0,
  }))
}

/** Unapplied advance per bill type (older untyped advances are listed under "any"). */
export async function creditsByType(buildingId: string) {
  const rows = await prisma.$queryRaw<{ type: string | null; credit: bigint }[]>`
    SELECT p."billType" AS type, SUM(p."amountPaisa" - COALESCE((
      SELECT SUM(a."amountPaisa") FROM "PaymentAllocation" a WHERE a."paymentId" = p.id AND a."voidedAt" IS NULL
    ), 0))::bigint AS credit
    FROM "Payment" p WHERE p."buildingId" = ${buildingId} AND p."verificationStatus" = 'VERIFIED'
    GROUP BY p."billType"`
  const hidden = await hiddenTypes(buildingId)
  return new Map(rows.filter((r) => r.credit > 0n && !(r.type && hidden.includes(r.type))).map((r) => [r.type ?? '*', n(r.credit)]))
}
