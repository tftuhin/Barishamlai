import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { audit } from '@/server/core'
import { ok, Err, requireAdmin } from '@/lib/api'

const VALID_ROLES = ['ADMIN', 'PRESIDENT', 'SECRETARY', 'MEMBER', 'OWNER', 'TENANT']

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, e] = await requireAdmin()
    if (e) return e

    const target = await prisma.user.findUnique({ where: { id: params.id }, select: { buildingId: true, name: true, email: true, phone: true, role: true } })
    if (!target) return Err.notFound('User not found')
    if (target.buildingId !== session.user.buildingId) return Err.forbidden()

    const body = await req.json()
    if (body.role && !VALID_ROLES.includes(body.role)) return Err.badRequest('Invalid role')
    if (body.email !== undefined && body.email !== '') {
      const conflict = await prisma.user.findFirst({ where: { email: body.email, id: { not: params.id } } })
      if (conflict) return Err.conflict('Email already in use by another account')
    }

    const updated = await prisma.user.update({
      where: { id: params.id },
      data: {
        ...(body.name  !== undefined && { name:  body.name  }),
        ...(body.email !== undefined && body.email !== '' && { email: body.email }),
        ...(body.phone !== undefined && { phone: body.phone || null }),
        ...(body.role  !== undefined && { role:  body.role  }),
      },
      select: { id: true, name: true, email: true, phone: true, role: true, createdAt: true },
    })
    const changes = (['name', 'email', 'phone', 'role'] as const).filter((k) => (target[k] ?? null) !== (updated[k] ?? null)).map((k) => ({ field: k, from: target[k] ?? null, to: updated[k] ?? null }))
    if (changes.length) await audit(prisma, { buildingId: session.user.buildingId!, actorId: session.user.id, action: 'user.update', entityType: 'User', entityId: updated.id, meta: { name: updated.name, changes } })
    return ok(updated)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update user'
    return Err.internal(msg)
  }
}

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  const [session, e] = await requireAdmin()
  if (e) return e

  if (params.id === session.user.id)
    return Err.badRequest('Cannot delete your own account')

  // Ensure target user belongs to the admin's building
  const target = await prisma.user.findUnique({
    where: { id: params.id },
    select: { buildingId: true, name: true, email: true, role: true },
  })
  if (!target) return Err.notFound('User not found')
  if (target.buildingId !== session.user.buildingId)
    return Err.forbidden()

  try {
    await prisma.$transaction(async tx => {
      // Nullify unit owner/tenant references
      await tx.unit.updateMany({ where: { ownerId:  params.id }, data: { ownerId:  null } })
      await tx.unit.updateMany({ where: { tenantId: params.id }, data: { tenantId: null } })

      // Remove message recipient records for this user
      await tx.messageRecipient.deleteMany({ where: { userId: params.id } })

      // Delete sent messages (and their recipient records)
      const sentMessages = await tx.message.findMany({
        where: { senderId: params.id },
        select: { id: true },
      })
      if (sentMessages.length > 0) {
        await tx.messageRecipient.deleteMany({
          where: { messageId: { in: sentMessages.map(m => m.id) } },
        })
        await tx.message.deleteMany({ where: { senderId: params.id } })
      }

      // Delete invitations they sent
      await tx.invitation.deleteMany({ where: { invitedById: params.id } })

      // Delete join requests (also has onDelete: Cascade but be explicit)
      await tx.joinRequest.deleteMany({ where: { userId: params.id } })

      // Money records keep the acting user's id as plain text, so they survive the user's removal.

      await tx.user.delete({ where: { id: params.id } })
      await audit(tx, { buildingId: session.user.buildingId!, actorId: session.user.id, action: 'user.remove', entityType: 'User', entityId: params.id, meta: { name: target.name, email: target.email, role: target.role } })
    })
    return ok({ success: true })
  } catch {
    return Err.internal('Failed to delete user')
  }
}
