import type { Role } from '@prisma/client'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { audit } from '@/server/core'
import { ok, created, Err, requireAdmin } from '@/lib/api'
import { sendEmail, emailBase, inviteLink } from '@/lib/email'
import { escapeHtml } from '@/lib/security'

const DAYS = 7

export async function GET() {
  const [session, e] = await requireAdmin()
  if (e) return e

  try {
    const invitations = await prisma.invitation.findMany({
      where: { buildingId: session.user.buildingId! },
      orderBy: { createdAt: 'desc' },
      include: { invitedBy: { select: { name: true } } },
    })
    return ok(invitations)
  } catch {
    return Err.internal()
  }
}

/**
 * Invite (or re-invite) someone by email. Sending again to an address that already has a pending
 * invitation refreshes that invitation instead of creating a second one.
 *
 * Response: the invitation plus `emailSent` and `link`. When email isn't configured or the send fails,
 * `emailSent` is false and the committee can copy `link` and share it themselves.
 */
export async function POST(req: NextRequest) {
  const [session, e] = await requireAdmin()
  if (e) return e

  try {
    const body = await req.json() as Record<string, unknown>
    const email = String(body.email ?? '').toLowerCase().trim()
    const role = String(body.role ?? '')

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Err.badRequest('Enter a valid email address')
    if (!['OWNER', 'TENANT'].includes(role)) return Err.badRequest('role must be OWNER or TENANT')

    const buildingId = session.user.buildingId!
    const existingUser = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { buildingId: true } })
    if (existingUser) {
      return Err.conflict(existingUser.buildingId === buildingId
        ? `${email} already has an account in this building.`
        : `${email} already has an account. Add them from their existing account instead.`)
    }

    const expiresAt = new Date(Date.now() + DAYS * 86_400_000)
    const pending = await prisma.invitation.findFirst({ where: { buildingId, email, status: 'PENDING' }, orderBy: { createdAt: 'desc' } })
    const invitation = pending
      ? await prisma.invitation.update({ where: { id: pending.id }, data: { role: role as Role, expiresAt, invitedById: session.user.id } })
      : await prisma.invitation.create({ data: { email, buildingId, role: role as Role, expiresAt, invitedById: session.user.id } })
    await audit(prisma, { buildingId, actorId: session.user.id, action: pending ? 'invite.resend' : 'invite.create', entityType: 'Invitation', entityId: invitation.id, meta: { email, role } })

    const link = inviteLink(invitation.token)
    const building = escapeHtml(session.user.buildingName || 'your building')
    const inviter = escapeHtml(session.user.name || 'Your building committee')
    const roleLabel = role === 'OWNER' ? 'an owner' : 'a tenant'

    let emailSent = false
    let emailError: string | null = null
    try {
      emailSent = await sendEmail({
        to: email,
        subject: `You're invited to ${session.user.buildingName || 'your building'} on Bari Shamlai`,
        html: emailBase({
          heading: "You're invited",
          subheading: session.user.buildingName || undefined,
          bodyHtml: `
            <p style="color:#1A2E2A;margin:0 0 12px">Hello,</p>
            <p style="color:#3D5A53;margin:0 0 16px;line-height:1.65">
              <strong>${inviter}</strong> has invited you to join <strong>${building}</strong> as ${roleLabel}.
              Once you join you can see your bills, pay your dues and download receipts.
            </p>
            <p style="color:#3D5A53;margin:0 0 20px;line-height:1.65">
              Click the button below, then either continue with your Google account (${escapeHtml(email)}) or set a password.
            </p>
            <p style="color:#94a3b8;font-size:13px;margin:0">
              This invitation expires in <strong>${DAYS} days</strong>. If you weren't expecting it, you can ignore this email.
            </p>`,
          ctaLabel: 'Accept invitation →',
          ctaUrl: link,
        }),
      })
      if (!emailSent) emailError = 'Email is not set up on this server (add RESEND_API_KEY or BREVO_API_KEY).'
    } catch (err) {
      emailError = err instanceof Error ? err.message : 'Email failed to send'
      console.error('[invitations] send failed:', emailError)
    }

    return created({ ...invitation, emailSent, emailError, link, resent: !!pending })
  } catch {
    return Err.internal('Failed to create invitation')
  }
}

export async function DELETE(req: NextRequest) {
  const [session, e] = await requireAdmin()
  if (e) return e

  try {
    const body = await req.json() as Record<string, unknown>
    const { id } = body

    if (!id) return Err.badRequest('id required')

    const inv = await prisma.invitation.findFirst({ where: { id: String(id), buildingId: session.user.buildingId! }, select: { email: true, role: true } })
    await prisma.invitation.deleteMany({
      where: { id: String(id), buildingId: session.user.buildingId! },
    })
    if (inv) await audit(prisma, { buildingId: session.user.buildingId!, actorId: session.user.id, action: 'invite.cancel', entityType: 'Invitation', entityId: String(id), meta: inv })
    return ok({ success: true })
  } catch {
    return Err.internal('Failed to delete invitation')
  }
}
