import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { collectionsByType, creditsByType, receivables } from '@/server/reports'
import { billYear } from '@/server/billgrid'
import { activeModules, getModules } from '@/server/modules'
import { currentPeriod, periodLabel } from '@/server/domain/periods'
import { prisma } from '@/lib/prisma'
import { ReceivablesClient } from './ReceivablesClient'
import { byFlatNo } from '@/components/app/format'

/** Bills: one tab per bill type; each flat's 12 months for the chosen year as pills. */
export default async function BillsPage({ searchParams }: { searchParams: { t?: string; y?: string; d?: string; pay?: string; unit?: string } }) {
  const actor = await getActor()
  if (!actor?.isCommittee) redirect('/dashboard')
  const active = activeModules(await getModules(actor.buildingId))
  if (!active.length) redirect('/dashboard/settings?tab=billing')
  const tab = active.find((m) => m.code === searchParams.t)?.code ?? active[0].code
  const now = currentPeriod()
  const y = Number(searchParams.y)
  const year = Number.isInteger(y) && y >= 2000 && y <= now.year + 1 ? y : now.year

  // The day for "Received" (Dhaka time), today by default
  const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })
  const day = searchParams.d && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.d) && searchParams.d <= todayKey ? searchParams.d : todayKey
  const dayStart = new Date(`${day}T00:00:00+06:00`)

  const [grid, bills, flats, received, credits, monthBills] = await Promise.all([
    billYear(actor.buildingId, tab, year),
    receivables(actor.buildingId),
    // merged flats only while they still owe on bills from before the merge
    prisma.unit.findMany({ where: { buildingId: actor.buildingId, OR: [{ occupancy: { not: 'MERGED' } }, { bills: { some: { status: { in: ['OPEN', 'PARTIAL'] } } } }] }, select: { id: true, number: true, floor: true, tenantContactName: true, ownerContactName: true }, orderBy: [{ floor: 'asc' }, { number: 'asc' }] }),
    collectionsByType(actor.buildingId, { start: dayStart, end: new Date(dayStart.getTime() + 86_400_000 - 1) }),
    creditsByType(actor.buildingId),
    prisma.bill.aggregate({ where: { buildingId: actor.buildingId, type: tab, year: now.year, month: now.month, kind: { not: 'OPENING' }, status: { not: 'VOID' } }, _sum: { amountPaisa: true, paidPaisa: true }, _count: true }),
  ])
  const billed = Number(monthBills._sum.amountPaisa ?? 0n), paid = Number(monthBills._sum.paidPaisa ?? 0n)
  return (
    <ReceivablesClient
      canWrite={actor.canWrite}
      tab={tab}
      grid={grid}
      month={{ label: periodLabel(now), bills: monthBills._count, collectable: billed, collected: paid, outstanding: billed - paid }}
      day={{ key: day, today: day === todayKey, ...(received.find((c) => c.type === tab) ?? { amount: 0, receipts: 0 }) }}
      advance={credits.get(tab) ?? 0}
      owedByType={Object.fromEntries(active.map((m) => [m.code, bills.filter((b) => b.type === m.code).reduce((s, b) => s + b.outstanding, 0)]))}
      bills={bills.map((b) => ({ ...b, dueDate: b.dueDate.toISOString(), year: b.period.year, month: b.period.month }))}
      flats={[...flats].sort(byFlatNo).map((f) => ({ id: f.id, number: f.number, who: f.tenantContactName ?? f.ownerContactName }))}
      initial={{ pay: searchParams.pay === '1', unit: searchParams.unit ?? null }}
    />
  )
}
