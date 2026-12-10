import { ok, Err } from '@/lib/api'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'DEVELOPER') return Err.unauthorized()
  const threads = await prisma.chatThread.findMany({
    orderBy: { lastMessageAt: 'desc' }, take: 200,
    select: { id: true, name: true, email: true, status: true, unread: true, lastMessageAt: true, createdAt: true, messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, fromStaff: true } } },
  })
  return ok(threads)
}
