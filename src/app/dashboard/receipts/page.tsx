import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { flatPayments } from '@/server/receipts'
import { unitStatement } from '@/server/reports'
import { byFlatNo } from '@/components/app/format'
import { ReceiptsClient } from './ReceiptsClient'

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Receipts: pick a flat and its payments, download one combined PDF receipt (with current dues). */
export default async function ReceiptsPage({ searchParams }: { searchParams: { u?: string; from?: string; to?: string } }) {
  const actor = await getActor()
  if (!actor?.isCommittee) redirect('/dashboard')
  const flats = (await prisma.unit.findMany({ where: { buildingId: actor.buildingId, OR: [{ occupancy: { not: 'MERGED' } }, { payments: { some: {} } }] }, select: { id: true, number: true, floor: true, tenantContactName: true, ownerContactName: true } })).sort(byFlatNo)
  const unit = flats.find((f) => f.id === searchParams.u) ?? null
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })
  const from = searchParams.from && DAY.test(searchParams.from) ? searchParams.from : `${today.slice(0, 8)}01`
  const to = searchParams.to && DAY.test(searchParams.to) ? searchParams.to : today

  const [payments, st] = unit ? await Promise.all([
    flatPayments(actor.buildingId, unit.id, new Date(`${from}T00:00:00+06:00`), new Date(new Date(`${to}T00:00:00+06:00`).getTime() + 86_400_000)),
    unitStatement(actor.buildingId, unit.id),
  ]) : [[], null]

  return (
    <ReceiptsClient
      flats={flats.map((f) => ({ id: f.id, number: f.number, who: f.tenantContactName ?? f.ownerContactName }))}
      unit={unit ? { id: unit.id, number: unit.number, who: unit.tenantContactName ?? unit.ownerContactName } : null}
      range={{ from, to, today }}
      payments={payments}
      dues={st ? st.openBills.map((b) => ({ id: b.id, label: b.label, outstanding: b.outstanding, dueDate: new Date(b.dueDate).toISOString() })) : []}
    />
  )
}
