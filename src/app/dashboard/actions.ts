'use server'
/**
 * Server actions for the committee app. Thin: validate input shape, call one service.
 * All money rules live in src/server/*.
 */
import type { ChargeMode, ExpenseCategory, OccupancyType, PaymentMethod, ServiceExpenseCategory } from '@prisma/client'
import { act, dhakaDate, period } from '@/server/action'
import { audit, fail, parseTaka } from '@/server/core'
import { addCharge, amendBill, issueBills, saveUsage, setModuleTotal, voidBill } from '@/server/billing'
import { archiveModule, createModule, updateModule, type ModuleInput } from '@/server/modules'
import { recordPayment, reversePayment } from '@/server/payments'
import { markMonthDue, markMonthPaid } from '@/server/billgrid'
import { createExpense, voidExpense } from '@/server/expenses'
import { adjustFund, payoutRent, setOpeningBalance, transferFunds } from '@/server/funds'
import { closePeriod, reopenPeriod } from '@/server/close'
import { currentPeriod } from '@/server/domain/periods'
import { money } from '@/components/app/format'

const METHODS: PaymentMethod[] = ['CASH', 'BKASH', 'NAGAD', 'BANK_TRANSFER', 'CARD']
const code = (v: unknown, what = 'bill type') => (typeof v === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(v) ? v : fail(`Choose a ${what}`))
const oneOf = <T extends string>(v: unknown, list: readonly T[], what: string): T => (list.includes(v as T) ? (v as T) : fail(`Choose a ${what}`))

// ── Collections ────────────────────────────────────────────────────────────
export async function recordPaymentAction(i: { unitId: string; billType: string; amount: string; method: string; date: string; reference?: string; payerName?: string; notes?: string; billIds?: string[] }) {
  return act(async (t, a) => {
    const r = await recordPayment(t, {
      buildingId: a.buildingId, unitId: i.unitId, billType: code(i.billType), amountPaisa: parseTaka(i.amount), method: oneOf(i.method, METHODS, 'payment method'),
      receivedAt: dhakaDate(i.date), reference: i.reference, payerName: i.payerName, notes: i.notes, billIds: i.billIds?.length ? i.billIds : undefined, actorId: a.userId,
    })
    return { receiptNo: r.payment.receiptNo, paymentId: r.payment.id, credit: r.creditPaisa, bills: r.allocations.length }
  }, (d) => `Receipt #${d.receiptNo} saved${d.credit > 0n ? ` · ${money(Number(d.credit))} kept as advance` : ''}`)
}

export async function reversePaymentAction(paymentId: string, reason: string) {
  return act((t, a) => reversePayment(t, { buildingId: a.buildingId, paymentId, reason, actorId: a.userId }), 'Payment reversed — the bills are open again')
}

// ── Bills page: click a month to mark it paid / due ─────────────────────────
const monthArg = (year: number, month: number) => {
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) fail('Invalid month')
  return { year, month }
}
export async function markMonthPaidAction(unitId: string, type: string, year: number, month: number) {
  return act((t, a) => markMonthPaid(t, { buildingId: a.buildingId, unitId, type: code(type), ...monthArg(year, month), actorId: a.userId }),
    (d) => `Paid · receipt #${d.receiptNo} for ${money(Number(d.amount))} (cash, today)`)
}
export async function markMonthDueAction(unitId: string, type: string, year: number, month: number, confirm = false) {
  return act((t, a) => markMonthDue(t, { buildingId: a.buildingId, unitId, type: code(type), ...monthArg(year, month), actorId: a.userId, confirm }),
    (d) => (d.needsConfirm ? '' : `Marked due · receipt ${d.receipts.map((r) => '#' + r).join(', ')} reversed`))
}

// ── Monthly cycle ──────────────────────────────────────────────────────────
export async function setModuleTotalAction(periodKey: string, type: string, amount: string) {
  return act((t, a) => setModuleTotal(t, a.buildingId, period(periodKey), code(type), amount.trim() ? parseTaka(amount) : null, a.userId), 'Total bill saved')
}

export async function saveUsageAction(periodKey: string, type: string, rows: { unitId: string; units: string; amount: string }[]) {
  return act((t, a) => saveUsage(t, a.buildingId, period(periodKey), code(type), rows.map((r) => {
    const u = r.units.trim()
    if (u && !/^d+(.d{1,3})?$/.test(u)) fail('Units must be a number with up to 3 decimals')
    return { unitId: r.unitId, units: u ? Number(u) : null, amountPaisa: r.amount.trim() ? parseTaka(r.amount, { allowZero: true }) : null }
  }), a.userId), 'Saved')
}

export async function issueBillsAction(periodKey: string, types: string[]) {
  return act((t, a) => issueBills(t, a.buildingId, period(periodKey), types.map((x) => code(x)), a.userId),
    (r) => `${r.count} bills issued (${money(Number(r.totalPaisa))})${r.creditApplied > 0n ? ` · ${money(Number(r.creditApplied))} settled from advances` : ''}`)
}

export async function closePeriodAction(periodKey: string, notes?: string) {
  return act((t, a) => closePeriod(t, a.buildingId, period(periodKey), a.userId, notes), 'Month closed and locked')
}

export async function reopenPeriodAction(periodKey: string, reason: string) {
  return act((t, a) => reopenPeriod(t, a.buildingId, period(periodKey), reason, a.userId), 'Month reopened')
}

// ── Bills ──────────────────────────────────────────────────────────────────
export async function voidBillAction(billId: string, reason: string) {
  return act((t, a) => voidBill(t, a.buildingId, billId, reason, a.userId), 'Bill cancelled')
}

export async function amendBillAction(billId: string, amount: string, reason: string) {
  return act((t, a) => amendBill(t, a.buildingId, billId, parseTaka(amount), reason, a.userId), 'Bill amount updated')
}

export async function addChargeAction(i: { unitId: string; type: string; amount: string; note: string; periodKey?: string; opening?: boolean }) {
  return act((t, a) => addCharge(t, {
    buildingId: a.buildingId, unitId: i.unitId, type: code(i.type), amountPaisa: parseTaka(i.amount),
    note: i.note, period: i.periodKey ? period(i.periodKey) : currentPeriod(), actorId: a.userId, kind: i.opening ? 'OPENING' : 'ADHOC',
  }), i.opening ? 'Opening due added' : 'Charge added')
}

// ── Expenses ───────────────────────────────────────────────────────────────
export interface ExpenseRowInput { title: string; amount: string; fund: string; category: string; date: string; payee?: string; description?: string }

/** Records several expenses at once (one transaction: all are saved, or none). Each is charged to its own fund. */
export async function createExpensesAction(rows: ExpenseRowInput[]) {
  const CATS: ExpenseCategory[] = ['MAINTENANCE', 'CLEANING', 'UTILITIES', 'SECURITY', 'INSURANCE', 'LEGAL', 'OTHER']
  return act(async (t, a) => {
    if (!Array.isArray(rows) || rows.length === 0) fail('Add at least one expense')
    if (rows.length > 100) fail('Record up to 100 expenses at a time')
    let total = 0n
    for (const [n, i] of rows.entries()) {
      try {
        const amountPaisa = parseTaka(i.amount)
        await createExpense(t, {
          buildingId: a.buildingId, title: i.title ?? '', amountPaisa, fund: code(i.fund, 'fund'), category: oneOf(i.category, CATS, 'category'),
          date: dhakaDate(i.date), payee: i.payee, description: i.description, actorId: a.userId,
        })
        total += amountPaisa
      } catch (e) {
        fail(`Row ${n + 1}: ${e instanceof Error ? e.message : 'invalid'}`)
      }
    }
    return { count: rows.length, total }
  }, (d) => `${d.count} expense${d.count === 1 ? '' : 's'} recorded · ${money(Number(d.total))}`)
}

export async function createExpenseAction(i: { title: string; amount: string; fund: string; category: string; serviceCategory?: string; date: string; payee?: string; description?: string }) {
  const CATS: ExpenseCategory[] = ['MAINTENANCE', 'CLEANING', 'UTILITIES', 'SECURITY', 'INSURANCE', 'LEGAL', 'OTHER']
  return act((t, a) => createExpense(t, {
    buildingId: a.buildingId, title: i.title, amountPaisa: parseTaka(i.amount), fund: code(i.fund, 'fund'),
    category: oneOf(i.category, CATS, 'category'), serviceCategory: (i.serviceCategory || null) as ServiceExpenseCategory | null,
    date: dhakaDate(i.date), payee: i.payee, description: i.description, actorId: a.userId,
  }), 'Expense recorded')
}

export async function voidExpenseAction(id: string, reason: string) {
  return act((t, a) => voidExpense(t, a.buildingId, id, reason, a.userId), 'Expense removed')
}

// ── Funds ──────────────────────────────────────────────────────────────────
export async function payoutRentAction(i: { unitId: string; amount: string; date: string; method: string; note?: string }) {
  return act((t, a) => payoutRent(t, { buildingId: a.buildingId, unitId: i.unitId, amountPaisa: parseTaka(i.amount), date: dhakaDate(i.date), method: i.method || 'Cash', note: i.note, actorId: a.userId }), 'Rent payout recorded')
}

export async function transferAction(i: { from: string; to: string; amount: string; memo: string }) {
  return act((t, a) => transferFunds(t, { buildingId: a.buildingId, from: code(i.from, 'fund'), to: code(i.to, 'fund'), amountPaisa: parseTaka(i.amount), memo: i.memo, actorId: a.userId }), 'Transfer recorded')
}

export async function adjustAction(i: { fund: string; amount: string; direction: 'in' | 'out'; reason: string }) {
  return act((t, a) => {
    const v = parseTaka(i.amount)
    return adjustFund(t, { buildingId: a.buildingId, fund: code(i.fund, 'fund'), amountPaisa: i.direction === 'out' ? -v : v, reason: i.reason, actorId: a.userId })
  }, 'Adjustment recorded')
}

export async function setOpeningBalanceAction(i: { fund: string; amount: string; date: string }) {
  return act((t, a) => setOpeningBalance(t, { buildingId: a.buildingId, fund: code(i.fund, 'fund'), amountPaisa: parseTaka(i.amount, { allowZero: true, allowNegative: true }), asOf: dhakaDate(i.date), actorId: a.userId }), 'Opening balance saved')
}

// ── Flats ──────────────────────────────────────────────────────────────────
const OCC: OccupancyType[] = ['TENANT_OCCUPIED', 'OWNER_OCCUPIED', 'VACANT', 'MERGED']

export interface FlatInput {
  number: string; floor: string; area?: string; occupancy: string; rent?: string; serviceCharge?: string; rentManaged?: boolean
  ownerContactName?: string; ownerPhone?: string; ownerEmail?: string; tenantContactName?: string; tenantPhone?: string; tenantEmail?: string
  tenantNid?: string; tenantMoveInDate?: string; mergedWithUnitId?: string
  ownerId?: string; tenantId?: string
}

function flatData(i: FlatInput) {
  const number = i.number.trim().toUpperCase()
  if (!number) fail('Flat number is required')
  const floor = Number(i.floor)
  if (!Number.isInteger(floor) || floor < -5 || floor > 200) fail('Floor must be a whole number')
  const occupancy = oneOf(i.occupancy, OCC, 'occupancy')
  if (occupancy === 'MERGED' && !i.mergedWithUnitId) fail('Choose the flat this one is merged into')
  const s = (v?: string) => v?.trim() || null
  return {
    number, floor, area: i.area?.trim() ? Number(i.area) : null, occupancy,
    monthlyRentPaisa: i.rent?.trim() ? parseTaka(i.rent, { allowZero: true }) : 0n,
    serviceChargePaisa: i.serviceCharge?.trim() ? parseTaka(i.serviceCharge, { allowZero: true }) : null,
    rentManaged: i.rentManaged ?? true,
    ownerContactName: s(i.ownerContactName), ownerPhone: s(i.ownerPhone), ownerEmail: s(i.ownerEmail),
    tenantContactName: occupancy === 'TENANT_OCCUPIED' ? s(i.tenantContactName) : null,
    tenantPhone: occupancy === 'TENANT_OCCUPIED' ? s(i.tenantPhone) : null,
    tenantEmail: occupancy === 'TENANT_OCCUPIED' ? s(i.tenantEmail) : null,
    tenantNid: occupancy === 'TENANT_OCCUPIED' ? s(i.tenantNid) : null,
    tenantMoveInDate: occupancy === 'TENANT_OCCUPIED' && i.tenantMoveInDate ? dhakaDate(i.tenantMoveInDate) : null,
    mergedWithUnitId: occupancy === 'MERGED' ? i.mergedWithUnitId! : null,
    ownerId: i.ownerId || null,
    tenantId: occupancy === 'TENANT_OCCUPIED' ? i.tenantId || null : null,
  }
}

/** Field-by-field differences for the activity log (money as paisa strings, dates as ISO). */
const FLAT_FIELDS: Record<string, string> = {
  number: 'Flat number', floor: 'Floor', area: 'Area', occupancy: 'Occupancy', monthlyRentPaisa: 'Rent', serviceChargePaisa: 'Own service charge', rentManaged: 'Rent collected by committee',
  ownerContactName: 'Owner name', ownerPhone: 'Owner phone', ownerEmail: 'Owner email', tenantContactName: 'Tenant name', tenantPhone: 'Tenant phone', tenantEmail: 'Tenant email',
  tenantNid: 'Tenant NID', tenantMoveInDate: 'Move-in date', mergedWithUnitId: 'Merged into', ownerId: 'Owner account', tenantId: 'Tenant account',
}
function flatChanges(before: Record<string, unknown>, after: Record<string, unknown>) {
  const norm = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null || v === '' ? null : typeof v === 'bigint' ? v.toString() : v)
  return Object.keys(FLAT_FIELDS)
    .filter((k) => k in after && String(norm(before[k])) !== String(norm(after[k])))
    .map((k) => (k === 'tenantNid' ? { field: FLAT_FIELDS[k], key: k, from: before[k] ? 'hidden' : null, to: after[k] ? 'hidden' : null } : { field: FLAT_FIELDS[k], key: k, from: norm(before[k]), to: norm(after[k]) }))
}

export async function saveFlatAction(id: string | null, i: FlatInput) {
  return act(async (t, a) => {
    const data = flatData(i)
    if (data.mergedWithUnitId) {
      if (data.mergedWithUnitId === id) fail('A flat cannot merge into itself')
      const host = await t.unit.findFirst({ where: { id: data.mergedWithUnitId, buildingId: a.buildingId } })
      if (!host) fail('Merge target not found')
      // merged flats are billed through their main flat, so that flat must itself be billable
      if (host!.occupancy === 'MERGED') fail(`Flat ${host!.number} is itself merged into another flat. Merge into that one instead.`)
      if (id && (await t.unit.count({ where: { mergedWithUnitId: id } }))) fail('Other flats are merged into this one. Move them first.')
    }
    for (const [uid, role] of [[data.ownerId, 'OWNER'], [data.tenantId, 'TENANT']] as const) {
      if (!uid) continue
      const u = await t.user.findFirst({ where: { id: uid, buildingId: a.buildingId, role } })
      if (!u) fail(role === 'OWNER' ? 'Owner account not found in this building' : 'Tenant account not found in this building')
    }
    // A tenant account can be linked to one flat only: unlink it elsewhere
    if (data.tenantId) await t.unit.updateMany({ where: { tenantId: data.tenantId, NOT: id ? { id } : undefined }, data: { tenantId: null } })
    const dupe = await t.unit.findFirst({ where: { buildingId: a.buildingId, number: data.number, NOT: id ? { id } : undefined } })
    if (dupe) fail(`Flat ${data.number} already exists`)
    if (id) {
      const u = await t.unit.findFirst({ where: { id, buildingId: a.buildingId } })
      if (!u) fail('Flat not found', 404)
      // A tenant account stays linked only while the flat is tenant-occupied
      const saved = await t.unit.update({ where: { id }, data })
      const changes = flatChanges(u!, data)
      if (changes.length) await audit(t, { buildingId: a.buildingId, actorId: a.userId, action: 'flat.update', entityType: 'Unit', entityId: id, meta: { unitId: id, unit: saved.number, changes } })
      return saved
    }
    const created = await t.unit.create({ data: { ...data, buildingId: a.buildingId } })
    await audit(t, { buildingId: a.buildingId, actorId: a.userId, action: 'flat.create', entityType: 'Unit', entityId: created.id, meta: { unitId: created.id, unit: created.number, occupancy: created.occupancy } })
    return created
  }, id ? 'Flat updated' : 'Flat added')
}

export async function bulkCreateFlatsAction(i: { floors: string; perFloor: string; startFloor?: string; scheme: 'letters' | 'numbers' }) {
  return act(async (t, a) => {
    const floors = Number(i.floors), per = Number(i.perFloor), start = Number(i.startFloor || 1)
    if (!(floors >= 1 && floors <= 60 && per >= 1 && per <= 26)) fail('Use 1–60 floors and 1–26 flats per floor')
    const existing = new Set((await t.unit.findMany({ where: { buildingId: a.buildingId }, select: { number: true } })).map((u) => u.number))
    const rows = []
    for (let f = start; f < start + floors; f++) for (let k = 0; k < per; k++) {
      const number = i.scheme === 'numbers' ? `${f}${String(k + 1).padStart(2, '0')}` : `${f}${String.fromCharCode(65 + k)}`
      if (!existing.has(number)) rows.push({ buildingId: a.buildingId, number, floor: f, occupancy: 'VACANT' as const })
    }
    await t.unit.createMany({ data: rows })
    if (rows.length) await audit(t, { buildingId: a.buildingId, actorId: a.userId, action: 'flat.bulk_create', entityType: 'Building', entityId: a.buildingId, meta: { count: rows.length, from: rows[0].number, to: rows[rows.length - 1].number } })
    return rows.length
  }, (n) => `${n} flats added`)
}

export async function deleteFlatAction(id: string) {
  return act(async (t, a) => {
    const u = await t.unit.findFirst({ where: { id, buildingId: a.buildingId }, include: { _count: { select: { bills: true, payments: true, ledger: true } } } })
    if (!u) fail('Flat not found', 404)
    if (u!._count.bills || u!._count.payments || u!._count.ledger) fail('This flat has billing history, so it can’t be deleted. Mark it vacant instead.', 409)
    await t.unit.updateMany({ where: { mergedWithUnitId: id }, data: { mergedWithUnitId: null, occupancy: 'VACANT' } })
    await t.unit.delete({ where: { id } })
    await audit(t, { buildingId: a.buildingId, actorId: a.userId, action: 'flat.delete', entityType: 'Unit', entityId: id, meta: { unit: u!.number } })
  }, 'Flat deleted')
}

// ── Building settings ──────────────────────────────────────────────────────
export async function saveBuildingAction(i: { name: string; address: string }) {
  return act(async (t, a) => {
    if (!i.name.trim()) fail('Building name is required')
    const before = await t.building.findUnique({ where: { id: a.buildingId }, select: { name: true, address: true } })
    await t.building.update({ where: { id: a.buildingId }, data: { name: i.name.trim(), address: i.address.trim() || null } })
    await audit(t, { buildingId: a.buildingId, actorId: a.userId, action: 'building.update', entityType: 'Building', entityId: a.buildingId, meta: { from: before, to: { name: i.name.trim(), address: i.address.trim() || null } } })
  }, 'Building details saved')
}

export async function saveDueDayAction(dueDay: string) {
  return act(async (t, a) => {
    const d = Number(dueDay)
    if (!(Number.isInteger(d) && d >= 1 && d <= 28)) fail('Due day must be between 1 and 28')
    const before = await t.buildingConfig.findUnique({ where: { id: a.buildingId }, select: { dueDay: true } })
    await t.buildingConfig.upsert({ where: { id: a.buildingId }, update: { dueDay: d }, create: { id: a.buildingId, dueDay: d } })
    await audit(t, { buildingId: a.buildingId, actorId: a.userId, action: 'settings.due_day', entityType: 'Building', entityId: a.buildingId, meta: { from: before?.dueDay ?? null, to: d } })
  }, 'Due date saved')
}

// ── Bill types (charge modules) ────────────────────────────────────────────
export interface ModuleForm { name: string; mode: string; enabled: boolean; occupied: string; vacant: string; unitPrice: string; unitLabel: string }
const MODES: ChargeMode[] = ['RENT', 'FIXED', 'METERED', 'SPLIT']

function moduleInput(i: ModuleForm): ModuleInput {
  const p = (v: string) => (v.trim() ? parseTaka(v, { allowZero: true }) : 0n)
  const mode = oneOf(i.mode, MODES, 'billing method')
  return {
    name: i.name, mode, enabled: !!i.enabled,
    occupiedPaisa: mode === 'FIXED' ? p(i.occupied) : 0n, vacantPaisa: mode === 'FIXED' ? p(i.vacant) : 0n,
    unitPricePaisa: mode === 'METERED' ? p(i.unitPrice) : 0n, unitLabel: mode === 'METERED' ? i.unitLabel : null,
  }
}

export async function createModuleAction(i: ModuleForm) {
  return act((t, a) => createModule(t, a.buildingId, moduleInput(i), a.userId), (m) => `${m.name} added`)
}

export async function updateModuleAction(id: string, i: ModuleForm) {
  return act((t, a) => updateModule(t, a.buildingId, id, moduleInput(i), a.userId), 'Bill type saved')
}

export async function archiveModuleAction(id: string, archived: boolean) {
  return act((t, a) => archiveModule(t, a.buildingId, id, archived, a.userId), archived ? 'Bill type archived' : 'Bill type restored')
}

export async function completeSetupAction() {
  return act(async (t, a) => {
    const units = await t.unit.count({ where: { buildingId: a.buildingId } })
    if (!units) fail('Add your flats first')
    await t.buildingConfig.upsert({ where: { id: a.buildingId }, update: { onboardingComplete: true }, create: { id: a.buildingId, onboardingComplete: true } })
    await audit(t, { buildingId: a.buildingId, actorId: a.userId, action: 'setup.complete', entityType: 'Building', entityId: a.buildingId })
  }, 'Setup complete — you’re ready to run your first month')
}
