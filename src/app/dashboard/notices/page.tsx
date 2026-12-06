import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { isPremiumBuilding } from '@/lib/utils'
import { NoticesClient, type Notice } from './NoticesClient'

export default async function NoticesPage() {
  const actor = await getActor()
  if (!actor) redirect('/login')
  const building = await prisma.building.findUnique({ where: { id: actor.buildingId }, select: { plan: true, premiumUntil: true } })
  const premium = isPremiumBuilding(building)
  const sender = actor.role === 'ADMIN'

  let notices: Notice[] = []
  let residents: { id: string; name: string; role: string; flat: string | null }[] = []
  if (sender || actor.isCommittee) {
    const rows = await prisma.message.findMany({
      where: { buildingId: actor.buildingId }, orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, subject: true, body: true, isGlobal: true, createdAt: true, sender: { select: { name: true } }, recipients: { select: { readAt: true, user: { select: { name: true } } } } },
    })
    notices = rows.map((m) => ({
      id: m.id, subject: m.subject, body: m.body, createdAt: m.createdAt.toISOString(), sender: m.sender.name, everyone: m.isGlobal,
      sent: m.recipients.length, read: m.recipients.filter((r) => r.readAt).length, to: m.isGlobal ? null : m.recipients.slice(0, 4).map((r) => r.user.name),
    }))
    if (sender) {
      const users = await prisma.user.findMany({
        where: { buildingId: actor.buildingId, role: { in: ['OWNER', 'TENANT'] } }, orderBy: { name: 'asc' },
        select: { id: true, name: true, role: true, ownedUnits: { select: { number: true }, take: 1 }, tenantUnit: { select: { number: true } } },
      })
      residents = users.map((u) => ({ id: u.id, name: u.name, role: u.role, flat: u.tenantUnit?.number ?? u.ownedUnits[0]?.number ?? null }))
    }
  } else {
    const rows = await prisma.messageRecipient.findMany({
      where: { userId: actor.userId, message: { buildingId: actor.buildingId } }, orderBy: { createdAt: 'desc' }, take: 100,
      select: { readAt: true, message: { select: { id: true, subject: true, body: true, isGlobal: true, createdAt: true, sender: { select: { name: true } } } } },
    })
    notices = rows.map((r) => ({ id: r.message.id, subject: r.message.subject, body: r.message.body, createdAt: r.message.createdAt.toISOString(), sender: r.message.sender.name, everyone: r.message.isGlobal, unread: !r.readAt }))
  }

  return <NoticesClient notices={notices} residents={residents} canSend={sender && actor.canWrite} premium={premium} committee={actor.isCommittee} />
}
