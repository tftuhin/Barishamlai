/**
 * Funds — balances and the non-billing ledger movements:
 *   • owner rent payouts (RENT is fiduciary money: collected for owners, paid out to them)
 *   • transfers between funds, manual adjustments, opening balances
 */
import { prisma } from '@/lib/prisma'
import { createId } from './ids'
import { fundCodes, getModules, hiddenCodes } from './modules'
import { audit, fail, postLedger, type Tx } from './core'

/**
 * Fund codes of a building: one per charge module (built-in or custom), General, and Rent.
 * A turned-off or archived bill type's fund is hidden (and can't be used) until it is turned back on.
 */
export async function buildingFunds(buildingId: string, db: Tx | typeof prisma = prisma) {
  const [mods, used] = await Promise.all([
    getModules(buildingId, db),
    db.ledgerEntry.groupBy({ by: ['fund'], where: { buildingId } }),
  ])
  const hidden = new Set(hiddenCodes(mods))
  const codes = fundCodes(mods).filter((c) => !hidden.has(c))
  for (const u of used) if (!codes.includes(u.fund) && !hidden.has(u.fund)) codes.splice(Math.max(0, codes.indexOf('GENERAL')), 0, u.fund)
  return codes
}

export const isOperating = (fund: string) => fund !== 'RENT'

async function assertFund(t: Tx, buildingId: string, fund: string) {
  if (!(await buildingFunds(buildingId, t)).includes(fund)) fail('Choose a fund')
}

export async function fundBalances(t: Tx, buildingId: string) {
  const [codes, rows] = await Promise.all([
    buildingFunds(buildingId, t),
    t.ledgerEntry.groupBy({ by: ['fund'], where: { buildingId }, _sum: { amountPaisa: true } }),
  ])
  const out: Record<string, bigint> = Object.fromEntries(codes.map((f) => [f, 0n]))
  for (const r of rows) if (r.fund in out) out[r.fund] = r._sum.amountPaisa ?? 0n
  return out
}

/** Rent collected for a flat that has not yet been handed to its owner. */
export async function rentHeldForUnit(t: Tx, buildingId: string, unitId: string) {
  const r = await t.ledgerEntry.aggregate({ where: { buildingId, unitId, fund: 'RENT' }, _sum: { amountPaisa: true } })
  return r._sum.amountPaisa ?? 0n
}

export async function payoutRent(t: Tx, i: { buildingId: string; unitId: string; amountPaisa: bigint; date: Date; method: string; note?: string; actorId: string }) {
  if (i.amountPaisa <= 0n) fail('Amount must be more than zero')
  const unit = await t.unit.findFirst({ where: { id: i.unitId, buildingId: i.buildingId }, select: { number: true, ownerContactName: true } })
  if (!unit) fail('Flat not found', 404)
  const held = await rentHeldForUnit(t, i.buildingId, i.unitId)
  if (i.amountPaisa > held) fail(`Only ৳${(Number(held) / 100).toLocaleString('en-IN')} of rent is held for flat ${unit!.number}.`, 409)
  const id = createId('payout')
  await postLedger(t, {
    buildingId: i.buildingId, fund: 'RENT', kind: 'PAYOUT', amountPaisa: -i.amountPaisa, occurredAt: i.date, unitId: i.unitId,
    sourceType: 'Payout', sourceId: id, createdById: i.actorId, idempotencyKey: `payout:${id}`,
    memo: `Rent paid to owner of ${unit!.number}${unit!.ownerContactName ? ` (${unit!.ownerContactName})` : ''} by ${i.method}${i.note ? ` — ${i.note}` : ''}`,
  })
  await audit(t, { buildingId: i.buildingId, actorId: i.actorId, action: 'rent.payout', entityType: 'Unit', entityId: i.unitId, meta: { unitId: i.unitId, unit: unit!.number, amountPaisa: i.amountPaisa, method: i.method, note: i.note } })
}

export async function transferFunds(t: Tx, i: { buildingId: string; from: string; to: string; amountPaisa: bigint; memo: string; actorId: string }) {
  if (i.from === i.to) fail('Choose two different funds')
  if (i.amountPaisa <= 0n) fail('Amount must be more than zero')
  if (i.from === 'RENT' || i.to === 'RENT') fail('Rent belongs to flat owners and can’t be moved to other funds')
  if (!i.memo.trim()) fail('Say why the money is moving')
  await assertFund(t, i.buildingId, i.from)
  await assertFund(t, i.buildingId, i.to)
  const id = createId('xfer'), now = new Date()
  const base = { buildingId: i.buildingId, kind: 'TRANSFER' as const, occurredAt: now, sourceType: 'Transfer', sourceId: id, createdById: i.actorId, memo: i.memo.trim() }
  await postLedger(t, { ...base, fund: i.from, amountPaisa: -i.amountPaisa, idempotencyKey: `xfer:${id}:out` })
  await postLedger(t, { ...base, fund: i.to, amountPaisa: i.amountPaisa, idempotencyKey: `xfer:${id}:in` })
  await audit(t, { buildingId: i.buildingId, actorId: i.actorId, action: 'fund.transfer', entityType: 'Transfer', entityId: id, reason: i.memo, meta: i })
}

/** Manual correction (e.g. bank charges, cash count difference). Signed amount. */
export async function adjustFund(t: Tx, i: { buildingId: string; fund: string; amountPaisa: bigint; reason: string; actorId: string }) {
  if (i.amountPaisa === 0n) fail('Amount cannot be zero')
  if (i.reason.trim().length < 5) fail('Explain the adjustment')
  await assertFund(t, i.buildingId, i.fund)
  const id = createId('adj')
  await postLedger(t, {
    buildingId: i.buildingId, fund: i.fund, kind: 'ADJUSTMENT', amountPaisa: i.amountPaisa, occurredAt: new Date(),
    sourceType: 'Adjustment', sourceId: id, memo: i.reason.trim(), createdById: i.actorId, idempotencyKey: `adj:${id}`,
  })
  await audit(t, { buildingId: i.buildingId, actorId: i.actorId, action: 'fund.adjust', entityType: 'Adjustment', entityId: id, reason: i.reason, meta: i })
}

/** Cash in hand when the building starts using the app. One opening per fund; re-setting replaces it. */
export async function setOpeningBalance(t: Tx, i: { buildingId: string; fund: string; amountPaisa: bigint; asOf: Date; actorId: string }) {
  await assertFund(t, i.buildingId, i.fund)
  const existing = await t.ledgerEntry.findMany({ where: { buildingId: i.buildingId, fund: i.fund, kind: 'OPENING' } })
  const other = await t.ledgerEntry.count({ where: { buildingId: i.buildingId, kind: { not: 'OPENING' } } })
  if (existing.length && other > 0) fail('Money has moved since the opening balance was set. Use an adjustment instead.', 409)
  await t.ledgerEntry.deleteMany({ where: { id: { in: existing.map((e) => e.id) } } })
  const id = createId('open')
  await postLedger(t, {
    buildingId: i.buildingId, fund: i.fund, kind: 'OPENING', amountPaisa: i.amountPaisa, occurredAt: i.asOf,
    sourceType: 'Opening', sourceId: id, memo: 'Opening fund balance', createdById: i.actorId, idempotencyKey: `opening:${id}`,
  })
  await audit(t, { buildingId: i.buildingId, actorId: i.actorId, action: 'fund.opening', entityType: 'Fund', entityId: i.fund, meta: { fund: i.fund, amountPaisa: i.amountPaisa, asOf: i.asOf, replaced: existing.length > 0 } })
}
