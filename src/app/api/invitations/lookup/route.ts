import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ok, Err } from '@/lib/api'
import { checkRateLimit } from '@/lib/security'

/**
 * Public: lets /signup?token=… show who the invitation is for. Answers only for a pending, unexpired
 * invitation, and only with what the invitee already saw in their email.
 */
export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
  if (!checkRateLimit(`invite-lookup:${ip}`, 30, 15 * 60 * 1000).allowed) return Err.badRequest('Too many attempts — try again later')

  const token = req.nextUrl.searchParams.get('token')?.trim()
  if (!token) return Err.badRequest('token required')
  const inv = await prisma.invitation.findUnique({ where: { token }, select: { email: true, role: true, status: true, expiresAt: true, building: { select: { name: true } } } })
  if (!inv || inv.status !== 'PENDING' || inv.expiresAt < new Date()) return Err.notFound('Invitation expired or already used')
  return ok({ email: inv.email, role: inv.role, buildingName: inv.building.name })
}
