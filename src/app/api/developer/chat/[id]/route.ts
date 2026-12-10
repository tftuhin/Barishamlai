import { NextRequest } from 'next/server'
import { ok, Err } from '@/lib/api'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { cleanBody, staffSays } from '@/lib/chat'

async function guard() {
  const session = await getServerSession(authOptions)
  return session && session.user.role === 'DEVELOPER'
}

/** Opening a conversation marks it read. */
export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  if (!(await guard())) return Err.unauthorized()
  const t = await prisma.chatThread.findUnique({ where: { id: params.id }, include: { messages: { orderBy: { createdAt: 'asc' }, take: 500 } } })
  if (!t) return Err.notFound()
  if (t.unread) await prisma.chatThread.update({ where: { id: t.id }, data: { unread: 0 } })
  const { secretHash, ...safe } = t
  return ok({ ...safe, unread: 0 })
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await guard())) return Err.unauthorized()
  const body = cleanBody((await req.json().catch(() => ({}))).message)
  if (!body) return Err.badRequest('Message is empty')
  const m = await staffSays(params.id, body)
  return m ? ok(m, 201) : Err.notFound()
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await guard())) return Err.unauthorized()
  const { status } = await req.json().catch(() => ({}))
  if (status !== 'OPEN' && status !== 'CLOSED') return Err.badRequest('Status must be OPEN or CLOSED')
  await prisma.chatThread.update({ where: { id: params.id }, data: { status } })
  return ok({ success: true })
}
