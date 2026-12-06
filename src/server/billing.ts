/**
 * Billing — the monthly cycle, per charge module. One code path for preview and issue, so what
 * the admin sees is exactly what gets billed. Issuing is idempotent: a flat never gets two bills
 * of the same type for the same month.
 *
 *   FIXED / RENT modules are issued automatically on the 1st (cron) or with one click.
 *   METERED modules need each flat's units (or amount) for the month; SPLIT modules need the
 *   month's total bill. Those are saved as ChargeEntry rows, then issued.
 */
import { prisma } from '@/lib/prisma'
import { computeCharges, isManualMode, isOccupied, sortUnits, type Charge, type ChargeIssue, type ChargeModuleDef, type UsageEntry } from './domain/charges'
import { dueDateFor, type Period } from './domain/periods'
import { billStatus } from './domain/receivables'
import { applyCredit } from './payments'
import { activeModules, getModules } from './modules'
import { assertPeriodOpen, audit, fail, type Tx } from './core'

type Db = Tx | typeof prisma

export async function ensurePeriod(t: Db, buildingId: string, p: Period) {
  return t.billingPeriod.upsert({
    where: { buildingId_year_month: { buildingId, year: p.year, month: p.month } },
    update: {},
    create: { buildingId, year: p.year, month: p.month },
  })
}

const def = (m: { code: string; name: string; mode: ChargeModuleDef['mode']; occupiedPaisa: bigint; vacantPaisa: bigint; unitPricePaisa: bigint; unitLabel: string | null }): ChargeModuleDef =>
  ({ code: m.code, name: m.name, mode: m.mode, occupiedPaisa: m.occupiedPaisa, vacantPaisa: m.vacantPaisa, unitPricePaisa: m.unitPricePaisa, unitLabel: m.unitLabel })

/** Everything the "Run the month" screen needs for one period. */
export async function periodWorkspace(buildingId: string, p: Period, db: Db = prisma) {
  const [config, unitsRaw, period, bills, entries, modules] = await Promise.all([
    db.buildingConfig.findUnique({ where: { id: buildingId } }),
    db.unit.findMany({ where: { buildingId } }),
    ensurePeriod(db, buildingId, p),
    db.bill.findMany({ where: { buildingId, year: p.year, month: p.month, kind: 'REGULAR', status: { not: 'VOID' } } }),
    db.chargeEntry.findMany({ where: { buildingId, year: p.year, month: p.month } }),
    getModules(buildingId, db),
  ])
  if (!config) fail('Finish building setup first', 409)
  const units = sortUnits(unitsRaw)
  const active = activeModules(modules)
  // Issued = recorded on the period (even if it produced no bills, e.g. nobody used gas) or has bills
  const issuedCodes = new Set([...period.issued, ...bills.map((b) => b.type)])
  const pending = active.filter((m) => !issuedCodes.has(m.code))

  const usage: Record<string, Record<string, UsageEntry>> = {}
  const totals: Record<string, bigint | null> = {}
  for (const e of entries) {
    if (e.unitId) (usage[e.code] ??= {})[e.unitId] = { units: e.units, amountPaisa: e.amountPaisa }
    else totals[e.code] = e.amountPaisa
  }

  const preview = computeCharges({ units, modules: pending.map(def), usage, totals })
  const billable = units.filter((u) => u.occupancy !== 'MERGED')

  const moduleState = active.map((m) => {
    const mine = bills.filter((b) => b.type === m.code)
    const prev = preview.charges.filter((c) => c.type === m.code)
    return {
      code: m.code, name: m.name, mode: m.mode, unitLabel: m.unitLabel, unitPrice: Number(m.unitPricePaisa),
      issued: issuedCodes.has(m.code),
      billCount: mine.length, billTotal: mine.reduce((s, b) => s + Number(b.amountPaisa), 0),
      previewCount: prev.length, previewTotal: prev.reduce((s, c) => s + Number(c.amountPaisa), 0),
      issues: preview.issues.filter((i) => i.type === m.code).map((i) => i.message),
      total: m.mode === 'SPLIT' ? (totals[m.code] != null ? Number(totals[m.code]) : null) : null,
      rows: m.mode === 'METERED'
        ? billable.map((u) => {
            const e = usage[m.code]?.[u.id]
            const bill = mine.find((b) => b.unitId === u.id)
            return {
              unitId: u.id, number: u.number, occupied: isOccupied(u.occupancy),
              units: bill?.usageUnits ?? e?.units ?? null,
              amount: bill ? Number(bill.amountPaisa) : e?.amountPaisa != null ? Number(e.amountPaisa) : null,
              billed: !!bill,
            }
          })
        : [],
    }
  })

  return {
    period, config: config!, units, bills, modules: moduleState,
    pendingCodes: pending.map((m) => m.code), issuedCodes: [...issuedCodes],
    preview: preview.charges, issues: preview.issues,
  }
}

async function manualModule(t: Tx, buildingId: string, p: Period, code: string, mode: 'METERED' | 'SPLIT') {
  await assertPeriodOpen(t, buildingId, p, 'change')
  const m = await t.chargeModule.findFirst({ where: { buildingId, code } })
  if (!m || m.archivedAt || !m.enabled) fail('This bill type is turned off. Turn it on in Settings first.', 404)
  if (m!.mode !== mode) fail(mode === 'METERED' ? `${m!.name} is not billed by units` : `${m!.name} is not split from a total bill`)
  const issued = await t.bill.count({ where: { buildingId, type: code, kind: 'REGULAR', year: p.year, month: p.month, status: { not: 'VOID' } } })
  if (issued) fail(`${m!.name} bills for this month are already issued. Cancel them first to change the figures.`, 409)
  // Issued earlier with nothing to bill (e.g. no usage): changing the figures makes it issuable again
  const bp = await ensurePeriod(t, buildingId, p)
  if (bp.issued.includes(code)) await t.billingPeriod.update({ where: { id: bp.id }, data: { issued: { set: bp.issued.filter((x) => x !== code) } } })
  return m!
}

/** Saves this month's units (and optional typed amounts) per flat for a metered module. */
export async function saveUsage(t: Tx, buildingId: string, p: Period, code: string, rows: { unitId: string; units: number | null; amountPaisa: bigint | null }[], actorId: string) {
  const m = await manualModule(t, buildingId, p, code, 'METERED')
  const unitIds = new Set((await t.unit.findMany({ where: { buildingId }, select: { id: true } })).map((u) => u.id))
  for (const r of rows) {
    if (!unitIds.has(r.unitId)) fail('Unknown flat')
    if (r.units != null && (!Number.isFinite(r.units) || r.units < 0)) fail('Units must be 0 or more')
    if (r.amountPaisa != null && r.amountPaisa < 0n) fail('Amounts cannot be negative')
  }
  await t.chargeEntry.deleteMany({ where: { buildingId, code, year: p.year, month: p.month, unitId: { in: rows.map((r) => r.unitId) } } })
  const keep = rows.filter((r) => r.units != null || r.amountPaisa != null)
  if (keep.length) {
    await t.chargeEntry.createMany({
      data: keep.map((r) => ({ buildingId, code, year: p.year, month: p.month, unitId: r.unitId, units: r.units, amountPaisa: r.amountPaisa, enteredById: actorId })),
    })
  }
  await audit(t, { buildingId, actorId, action: 'usage.save', entityType: 'ChargeModule', entityId: m.id, meta: { period: p, type: code, rows: keep.length } })
}

/** Saves the month's total bill for a split module (null clears it). */
export async function setModuleTotal(t: Tx, buildingId: string, p: Period, code: string, totalPaisa: bigint | null, actorId: string) {
  const m = await manualModule(t, buildingId, p, code, 'SPLIT')
  if (totalPaisa != null && totalPaisa <= 0n) fail('The total must be more than zero')
  await t.chargeEntry.deleteMany({ where: { buildingId, code, year: p.year, month: p.month, unitId: null } })
  if (totalPaisa != null) await t.chargeEntry.create({ data: { buildingId, code, year: p.year, month: p.month, unitId: null, amountPaisa: totalPaisa, enteredById: actorId } })
  await audit(t, { buildingId, actorId, action: 'total.save', entityType: 'ChargeModule', entityId: m.id, meta: { period: p, type: code, totalPaisa } })
}

/** Issues the selected modules for the period, then settles them from any advances. */
export async function issueBills(t: Tx, buildingId: string, p: Period, codes: string[], actorId: string, opts: { auto?: boolean } = {}) {
  await assertPeriodOpen(t, buildingId, p, 'bill')
  const ws = await periodWorkspace(buildingId, p, t)
  const wanted = codes.filter((x) => ws.pendingCodes.includes(x))
  if (!wanted.length) fail('Nothing left to issue for this month')
  const blocking = ws.issues.filter((i) => wanted.includes(i.type))
  if (blocking.length) fail(`Fix these first: ${blocking.map((i) => i.message).slice(0, 3).join('; ')}`)
  const charges = ws.preview.filter((c) => wanted.includes(c.type))
  const due = dueDateFor(p, ws.config.dueDay)

  // A flat may still hold a cancelled bill for this month (kept because a reversed payment points at
  // it). Bring it back with the new amount instead of silently skipping the flat.
  const voided = await t.bill.findMany({ where: { buildingId, year: p.year, month: p.month, kind: 'REGULAR', status: 'VOID', type: { in: wanted } }, select: { id: true, unitId: true, type: true } })
  const revive = new Map(voided.map((b) => [`${b.unitId}:${b.type}`, b.id]))
  let revived = 0
  for (const c of charges) {
    const id = revive.get(`${c.unitId}:${c.type}`)
    if (!id) continue
    await t.bill.update({ where: { id }, data: { amountPaisa: c.amountPaisa, paidPaisa: 0n, status: 'OPEN', paidAt: null, voidedAt: null, voidReason: null, dueDate: due, issuedById: actorId, usageUnits: c.usageUnits ?? null, note: c.basis } })
    revived++
  }
  const fresh = charges.filter((c) => !revive.has(`${c.unitId}:${c.type}`))
  const created = await t.bill.createMany({
    skipDuplicates: true,
    data: fresh.map((c: Charge) => ({
      buildingId, unitId: c.unitId, type: c.type, kind: 'REGULAR' as const, month: p.month, year: p.year, amountPaisa: c.amountPaisa,
      dueDate: due, issuedById: actorId, usageUnits: c.usageUnits ?? null, note: c.basis,
    })),
  })
  if (created.count !== fresh.length) fail('Some flats already have a bill of this type for this month. Refresh and try again.', 409)
  const res = { count: created.count + revived }
  await t.billingPeriod.update({
    where: { id: ws.period.id },
    data: { issued: { set: Array.from(new Set([...ws.period.issued, ...wanted])) } },
  })
  // Advances settle new bills straight away (each advance only pays its own type)
  let creditApplied = 0n
  for (const unitId of Array.from(new Set(charges.map((c) => c.unitId)))) creditApplied += await applyCredit(t, unitId, actorId)
  await audit(t, { buildingId, actorId, action: 'bills.issue', entityType: 'BillingPeriod', entityId: ws.period.id, meta: { period: p, types: wanted, count: res.count, totalPaisa: charges.reduce((s, c) => s + c.amountPaisa, 0n), creditPaisa: creditApplied, auto: opts.auto || undefined } })
  return { count: res.count, totalPaisa: charges.reduce((s, c) => s + c.amountPaisa, 0n), creditApplied }
}

/** Fixed-amount modules (rent, fixed charges) that can be issued for the month without any input. */
export async function autoIssuableCodes(buildingId: string, p: Period, db: Db = prisma) {
  const ws = await periodWorkspace(buildingId, p, db)
  return ws.modules.filter((m) => !m.issued && !isManualMode(m.mode) && m.issues.length === 0 && m.previewCount > 0).map((m) => m.code)
}

/** Removes an unpaid bill. Paid money must be reversed first, so cash never silently moves. */
export async function voidBill(t: Tx, buildingId: string, billId: string, reason: string, actorId: string) {
  if (reason.trim().length < 3) fail('Say why this bill is being cancelled')
  const b = await t.bill.findFirst({ where: { id: billId, buildingId } })
  if (!b) fail('Bill not found', 404)
  if (b!.status === 'VOID') fail('Already cancelled', 409)
  if (b!.paidPaisa > 0n) fail('Money has been received against this bill. Reverse that payment first.', 409)
  await assertPeriodOpen(t, buildingId, { year: b!.year, month: b!.month }, 'change')
  await t.bill.update({ where: { id: b!.id }, data: { status: 'VOID', voidedAt: new Date(), voidReason: reason.trim() } })
  // Allow the month to be re-issued for this type if nothing else of the type remains
  if (b!.kind === 'REGULAR') {
    const left = await t.bill.count({ where: { buildingId, year: b!.year, month: b!.month, type: b!.type, kind: 'REGULAR', status: { not: 'VOID' } } })
    if (left === 0) {
      const bp = await ensurePeriod(t, buildingId, { year: b!.year, month: b!.month })
      await t.billingPeriod.update({ where: { id: bp.id }, data: { issued: { set: bp.issued.filter((x) => x !== b!.type) } } })
      await t.bill.deleteMany({ where: { buildingId, year: b!.year, month: b!.month, type: b!.type, kind: 'REGULAR', status: 'VOID', allocations: { none: {} } } })
    }
  }
  await audit(t, { buildingId, actorId, action: 'bill.void', entityType: 'Bill', entityId: b!.id, reason, meta: { amountPaisa: b!.amountPaisa, type: b!.type, unitId: b!.unitId, period: { year: b!.year, month: b!.month } } })
}

/** Corrects a bill amount. Cannot go below what has already been paid. */
export async function amendBill(t: Tx, buildingId: string, billId: string, amountPaisa: bigint, reason: string, actorId: string) {
  if (reason.trim().length < 3) fail('Say why the amount is changing')
  const b = await t.bill.findFirst({ where: { id: billId, buildingId } })
  if (!b) fail('Bill not found', 404)
  if (b!.status === 'VOID') fail('This bill was cancelled', 409)
  if (amountPaisa <= 0n) fail('Amount must be more than zero. To remove the bill, cancel it instead.')
  if (amountPaisa < b!.paidPaisa) fail('The new amount is less than what was already paid. Reverse the payment first.', 409)
  await assertPeriodOpen(t, buildingId, { year: b!.year, month: b!.month }, 'change')
  await t.bill.update({ where: { id: b!.id }, data: { amountPaisa, status: billStatus(amountPaisa, b!.paidPaisa), paidAt: b!.paidPaisa >= amountPaisa ? b!.paidAt ?? new Date() : null } })
  // a higher amount can be settled from the flat's advance straight away
  if (amountPaisa > b!.amountPaisa) await applyCredit(t, b!.unitId, actorId)
  await audit(t, { buildingId, actorId, action: 'bill.amend', entityType: 'Bill', entityId: b!.id, reason, meta: { from: b!.amountPaisa, to: amountPaisa, type: b!.type, unitId: b!.unitId, period: { year: b!.year, month: b!.month } } })
}

/** One-off charge to a flat (repair share, fine, special levy) or an opening due. */
export async function addCharge(t: Tx, input: { buildingId: string; unitId: string; type: string; amountPaisa: bigint; note: string; period: Period; dueDate?: Date; actorId: string; kind?: 'ADHOC' | 'OPENING' }) {
  const kind = input.kind ?? 'ADHOC'
  if (!input.note.trim()) fail('Describe the charge')
  const mod = await t.chargeModule.findFirst({ where: { buildingId: input.buildingId, code: input.type, enabled: true, archivedAt: null } })
  if (!mod) fail('Choose a bill type')
  await assertPeriodOpen(t, input.buildingId, input.period, 'bill')
  const unit = await t.unit.findFirst({ where: { id: input.unitId, buildingId: input.buildingId } })
  if (!unit) fail('Flat not found', 404)
  const cfg = await t.buildingConfig.findUnique({ where: { id: input.buildingId }, select: { dueDay: true } })
  const exists = await t.bill.findFirst({ where: { unitId: input.unitId, type: input.type, kind, month: input.period.month, year: input.period.year } })
  if (exists && exists.status === 'VOID') {
    // a cancelled one is in the way (one per flat, type and month): bring it back with the new figures
    const bill = await t.bill.update({
      where: { id: exists.id },
      data: { amountPaisa: input.amountPaisa, paidPaisa: 0n, status: 'OPEN', paidAt: null, voidedAt: null, voidReason: null, note: input.note.trim(), issuedById: input.actorId, dueDate: input.dueDate ?? dueDateFor(input.period, cfg?.dueDay ?? 10) },
    })
    await applyCredit(t, input.unitId, input.actorId)
    await audit(t, { buildingId: input.buildingId, actorId: input.actorId, action: kind === 'OPENING' ? 'bill.opening' : 'bill.adhoc', entityType: 'Bill', entityId: bill.id, meta: { amountPaisa: input.amountPaisa, type: input.type, unitId: input.unitId, unit: unit!.number, period: input.period, note: input.note.trim() } })
    return bill
  }
  if (exists) fail(kind === 'OPENING' ? 'This flat already has an opening due of this type. Amend that one instead.' : 'This flat already has a one-off charge of this type this month. Amend that one instead.', 409)
  const bill = await t.bill.create({
    data: {
      buildingId: input.buildingId, unitId: input.unitId, type: input.type, kind, month: input.period.month, year: input.period.year,
      amountPaisa: input.amountPaisa, dueDate: input.dueDate ?? dueDateFor(input.period, cfg?.dueDay ?? 10), note: input.note.trim(), issuedById: input.actorId,
    },
  })
  await applyCredit(t, input.unitId, input.actorId)
  await audit(t, { buildingId: input.buildingId, actorId: input.actorId, action: kind === 'OPENING' ? 'bill.opening' : 'bill.adhoc', entityType: 'Bill', entityId: bill.id, meta: { amountPaisa: input.amountPaisa, type: input.type, unitId: input.unitId, unit: unit!.number, period: input.period, note: input.note.trim() } })
  return bill
}

export type { ChargeIssue }
