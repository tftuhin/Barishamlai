'use server'
import { revalidatePath } from 'next/cache'
import { act } from '@/server/action'
import { fail, audit } from '@/server/core'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { isPremiumBuilding } from '@/lib/utils'

/** Send a notice to every resident, or to chosen residents of this building. Premium only. */
export async function sendNoticeAction(i: { subject: string; body: string; everyone: boolean; recipientIds: string[] }) {
  return act(async (t, a) => {
    const subject = i.subject?.trim(), body = i.body?.trim()
    if (!subject) fail('Add a subject')
    if (!body) fail('Write the notice')
    if (subject!.length > 200) fail('Keep the subject under 200 characters')
    const b = await t.building.findUnique({ where: { id: a.buildingId }, select: { plan: true, premiumUntil: true } })
    if (!isPremiumBuilding(b)) fail('Notices are part of the Premium plan', 402)
    const people = await t.user.findMany({
      where: { buildingId: a.buildingId, role: { in: ['OWNER', 'TENANT'] }, ...(i.everyone ? {} : { id: { in: (i.recipientIds ?? []).filter((x) => typeof x === 'string') } }) },
      select: { id: true },
    })
    if (!people.length) fail(i.everyone ? 'No residents have joined this building yet' : 'Choose at least one resident')
    const msg = await t.message.create({
      data: { senderId: a.userId, buildingId: a.buildingId, subject: subject!, body: body!, isGlobal: i.everyone, recipients: { create: people.map((p) => ({ userId: p.id })) } },
    })
    await audit(t, { buildingId: a.buildingId, actorId: a.userId, action: 'notice.send', entityType: 'Message', entityId: msg.id, meta: { subject, recipients: people.length, everyone: i.everyone } })
    return people.length
  }, (n) => `Notice sent to ${n} resident${n === 1 ? '' : 's'}`)
}

/** Mark the signed-in user's copy of a notice as read. */
export async function markNoticeReadAction(messageId: string) {
  const actor = await getActor()
  if (!actor) return { ok: false as const, error: 'Sign in again' }
  await prisma.messageRecipient.updateMany({ where: { messageId, userId: actor.userId, readAt: null }, data: { readAt: new Date() } })
  revalidatePath('/dashboard', 'layout')
  return { ok: true as const }
}
