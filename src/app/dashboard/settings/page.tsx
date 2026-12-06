import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { isPremiumBuilding } from '@/lib/utils'
import { SettingsClient } from './SettingsClient'
import { emailEnabled, inviteLink } from '@/lib/email'
import { getModules, moduleInfo } from '@/server/modules'

export default async function SettingsPage({ searchParams }: { searchParams: { tab?: string } }) {
  const actor = await getActor()
  if (!actor || actor.role !== 'ADMIN') redirect('/dashboard')
  const [building, config, users, joins, invites, modules] = await Promise.all([
    prisma.building.findUnique({ where: { id: actor.buildingId }, select: { name: true, address: true, plan: true, premiumUntil: true, status: true } }),
    prisma.buildingConfig.findUnique({ where: { id: actor.buildingId } }),
    prisma.user.findMany({
      where: { buildingId: actor.buildingId }, orderBy: [{ role: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, email: true, phone: true, role: true, ownedUnits: { select: { number: true } }, tenantUnit: { select: { number: true } } },
    }),
    prisma.joinRequest.findMany({ where: { buildingId: actor.buildingId, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { id: true, role: true, createdAt: true, user: { select: { name: true, email: true, phone: true } } } }),
    prisma.invitation.findMany({ where: { buildingId: actor.buildingId, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { id: true, email: true, role: true, expiresAt: true, createdAt: true, token: true } }),
    getModules(actor.buildingId),
  ])
  const tab = ['building', 'billing', 'people'].includes(searchParams.tab ?? '') ? (searchParams.tab as 'building' | 'billing' | 'people') : 'billing'

  return (
    <SettingsClient
      initialTab={tab}
      me={actor.userId}
      canWrite={actor.canWrite}
      building={{ name: building?.name ?? '', address: building?.address ?? '', plan: building?.plan ?? 'FREE', premium: isPremiumBuilding(building), premiumUntil: building?.premiumUntil?.toISOString() ?? null }}
      config={{ dueDay: String(config?.dueDay ?? 10) }}
      modules={moduleInfo(modules)}
      users={users.map((u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, flats: [...u.ownedUnits.map((x) => x.number), ...(u.tenantUnit ? [u.tenantUnit.number] : [])] }))}
      joins={joins.map((j) => ({ id: j.id, role: j.role, createdAt: j.createdAt.toISOString(), name: j.user.name, email: j.user.email, phone: j.user.phone }))}
      invites={invites.map(({ token, ...i }) => ({ ...i, link: inviteLink(token), expiresAt: i.expiresAt.toISOString(), createdAt: i.createdAt.toISOString() }))}
      emailOn={emailEnabled()}
    />
  )
}
