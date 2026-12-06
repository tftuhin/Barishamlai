/**
 * Month close. Closing freezes the period: its report is stored as a snapshot, and nothing can be
 * billed, paid, spent or changed inside it until an admin reopens it (with a reason, audited).
 */
import { prisma } from '@/lib/prisma'
import { comparePeriods, currentPeriod, periodLabel, type Period } from './domain/periods'
import { activeModules, getModules, hiddenTypes } from './modules'
import { periodReport } from './reports'
import { ensurePeriod } from './billing'
import { audit, fail, type Tx } from './core'

/** What still needs doing before a month can be closed. Blocking items stop the close. */
export async function closeChecklist(buildingId: string, p: Period) {
  const hidden = await hiddenTypes(buildingId)
  const [bp, modules, billed, openCount, prevOpen] = await Promise.all([
    prisma.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId, year: p.year, month: p.month } } }),
    getModules(buildingId),
    prisma.bill.groupBy({ by: ['type'], where: { buildingId, year: p.year, month: p.month, kind: 'REGULAR', status: { not: 'VOID' } } }),
    prisma.bill.count({ where: { buildingId, type: { notIn: hidden }, year: p.year, month: p.month, status: { in: ['OPEN', 'PARTIAL'] } } }),
    prisma.billingPeriod.count({
      where: { buildingId, status: { not: 'CLOSED' }, OR: [{ year: { lt: p.year } }, { year: p.year, month: { lt: p.month } }] },
    }),
  ])
  const enabled = activeModules(modules)
  const issued = new Set([...(bp?.issued ?? []), ...billed.map((b) => b.type)])
  const items = [
    { key: 'future', ok: comparePeriods(p, currentPeriod()) <= 0, blocking: true, text: 'The month has started' },
    { key: 'prev', ok: prevOpen === 0, blocking: true, text: 'Earlier months are closed' },
    ...enabled.map((m) => ({ key: `issued:${m.code}`, ok: issued.has(m.code), blocking: false, text: `${m.name} bills issued` })),
    { key: 'dues', ok: openCount === 0, blocking: false, text: openCount ? `${openCount} bill${openCount > 1 ? 's' : ''} still unpaid (they carry forward as dues)` : 'All bills collected' },
  ]
  return { status: bp?.status ?? 'OPEN', items, canClose: items.every((i) => i.ok || !i.blocking) }
}

export async function closePeriod(t: Tx, buildingId: string, p: Period, actorId: string, notes?: string) {
  const check = await closeChecklist(buildingId, p)
  if (check.status === 'CLOSED') fail(`${periodLabel(p)} is already closed`, 409)
  if (!check.canClose) fail(check.items.filter((i) => i.blocking && !i.ok).map((i) => i.text).join('; ') + ' — required before closing')
  const bp = await ensurePeriod(t, buildingId, p)
  const snapshot = await periodReport(buildingId, p, { all: true })
  await t.billingPeriod.update({
    where: { id: bp.id },
    data: { status: 'CLOSED', closedAt: new Date(), closedById: actorId, notes: notes?.trim() || bp.notes, snapshot: JSON.parse(JSON.stringify(snapshot)) },
  })
  await audit(t, { buildingId, actorId, action: 'period.close', entityType: 'BillingPeriod', entityId: bp.id, meta: { period: p } })
}

export async function reopenPeriod(t: Tx, buildingId: string, p: Period, reason: string, actorId: string) {
  if (reason.trim().length < 5) fail('Explain why the month is being reopened')
  const bp = await t.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId, year: p.year, month: p.month } } })
  if (!bp || bp.status !== 'CLOSED') fail('This month is not closed', 409)
  const later = await t.billingPeriod.count({ where: { buildingId, status: 'CLOSED', OR: [{ year: { gt: p.year } }, { year: p.year, month: { gt: p.month } }] } })
  if (later) fail('Reopen the later months first', 409)
  await t.billingPeriod.update({ where: { id: bp!.id }, data: { status: 'OPEN', closedAt: null, closedById: null } })
  await audit(t, { buildingId, actorId, action: 'period.reopen', entityType: 'BillingPeriod', entityId: bp!.id, reason, meta: { period: p } })
}
