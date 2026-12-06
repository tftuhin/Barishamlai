import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { hiddenTypes } from '@/server/modules'
import { prisma } from '@/lib/prisma'
import { FlatsClient } from './FlatsClient'

export default async function FlatsPage() {
  const actor = await getActor()
  if (!actor?.isCommittee) redirect('/dashboard')
  const hidden = await hiddenTypes(actor.buildingId)
  const [units, dues, accounts] = await Promise.all([
    prisma.unit.findMany({ where: { buildingId: actor.buildingId }, orderBy: [{ floor: 'desc' }, { number: 'asc' }], include: { mergedWith: { select: { number: true } }, owner: { select: { name: true } }, tenant: { select: { name: true } } } }),
    prisma.bill.findMany({ where: { buildingId: actor.buildingId, type: { notIn: hidden }, status: { in: ['OPEN', 'PARTIAL'] } }, select: { unitId: true, amountPaisa: true, paidPaisa: true, dueDate: true } }),
    prisma.user.findMany({ where: { buildingId: actor.buildingId, role: { in: ['OWNER', 'TENANT'] } }, select: { id: true, name: true, email: true, role: true }, orderBy: { name: 'asc' } }),
  ])
  const now = Date.now()
  const due = new Map<string, { due: number; overdue: boolean }>()
  for (const b of dues) {
    const d = due.get(b.unitId) ?? { due: 0, overdue: false }
    d.due += Number(b.amountPaisa - b.paidPaisa)
    if (b.dueDate.getTime() < now) d.overdue = true
    due.set(b.unitId, d)
  }
  return (
    <FlatsClient
      canWrite={actor.canWrite}
      accounts={accounts}
      units={units.map((u) => ({
        id: u.id, number: u.number, floor: u.floor, area: u.area, occupancy: u.occupancy, rent: Number(u.monthlyRentPaisa), serviceCharge: u.serviceChargePaisa == null ? null : Number(u.serviceChargePaisa),
        rentManaged: u.rentManaged, ownerContactName: u.ownerContactName, ownerPhone: u.ownerPhone, ownerEmail: u.ownerEmail, tenantContactName: u.tenantContactName,
        tenantPhone: u.tenantPhone, tenantEmail: u.tenantEmail, tenantNid: u.tenantNid, tenantMoveInDate: u.tenantMoveInDate?.toISOString() ?? null,
        mergedWithUnitId: u.mergedWithUnitId, mergedWith: u.mergedWith?.number ?? null, ownerId: u.ownerId, tenantId: u.tenantId,
        ownerAccount: u.owner?.name ?? null, tenantAccount: u.tenant?.name ?? null,
        due: due.get(u.id)?.due ?? 0, overdue: due.get(u.id)?.overdue ?? false,
      }))}
    />
  )
}
