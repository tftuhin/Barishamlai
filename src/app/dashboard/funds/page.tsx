import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { buildingFunds } from '@/server/funds'
import { FundsClient } from './FundsClient'

const PAGE = 60

export default async function FundsPage({ searchParams }: { searchParams: { fund?: string; page?: string; setup?: string } }) {
  const actor = await getActor()
  if (!actor?.isCommittee) redirect('/dashboard')
  const FUNDS = await buildingFunds(actor.buildingId)
  const fund = searchParams.fund && FUNDS.includes(searchParams.fund) ? searchParams.fund : null
  const page = Math.max(1, Number(searchParams.page) || 1)
  const where = { buildingId: actor.buildingId, fund: fund ?? { in: FUNDS } }
  const monthStart = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }).slice(0, 8) + '01T00:00:00+06:00')

  const [balances, month, entries, count, rentByUnit, units, openings] = await Promise.all([
    prisma.ledgerEntry.groupBy({ by: ['fund'], where: { buildingId: actor.buildingId }, _sum: { amountPaisa: true } }),
    prisma.ledgerEntry.groupBy({ by: ['fund'], where: { buildingId: actor.buildingId, occurredAt: { gte: monthStart } }, _sum: { amountPaisa: true } }),
    prisma.ledgerEntry.findMany({ where, orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * PAGE, take: PAGE, include: { unit: { select: { id: true, number: true } } } }),
    prisma.ledgerEntry.count({ where }),
    prisma.ledgerEntry.groupBy({ by: ['unitId'], where: { buildingId: actor.buildingId, fund: 'RENT', unitId: { not: null } }, _sum: { amountPaisa: true } }),
    prisma.unit.findMany({ where: { buildingId: actor.buildingId }, select: { id: true, number: true, ownerContactName: true }, orderBy: [{ floor: 'asc' }, { number: 'asc' }] }),
    prisma.ledgerEntry.findMany({ where: { buildingId: actor.buildingId, kind: 'OPENING' }, select: { fund: true, amountPaisa: true } }),
  ])
  const unitById = new Map(units.map((u) => [u.id, u]))
  return (
    <FundsClient
      canWrite={actor.canWrite}
      fund={fund}
      showSetup={searchParams.setup === '1'}
      page={page} pages={Math.max(1, Math.ceil(count / PAGE))} count={count}
      funds={FUNDS.map((f) => ({ fund: f, balance: Number(balances.find((b) => b.fund === f)?._sum.amountPaisa ?? 0), month: Number(month.find((b) => b.fund === f)?._sum.amountPaisa ?? 0) }))}
      openings={Object.fromEntries(openings.map((o) => [o.fund, Number(o.amountPaisa)]))}
      entries={entries.map((e) => ({ id: e.id, fund: e.fund, kind: e.kind, amount: Number(e.amountPaisa), at: e.occurredAt.toISOString(), memo: e.memo, unit: e.unit, sourceType: e.sourceType, sourceId: e.sourceId }))}
      rentHeld={!FUNDS.includes('RENT') ? [] : rentByUnit.filter((r) => (r._sum.amountPaisa ?? 0n) > 0n).map((r) => ({ unitId: r.unitId!, number: unitById.get(r.unitId!)?.number ?? '?', owner: unitById.get(r.unitId!)?.ownerContactName ?? null, held: Number(r._sum.amountPaisa) })).sort((a, b) => b.held - a.held)}
    />
  )
}
