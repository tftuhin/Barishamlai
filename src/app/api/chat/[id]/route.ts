import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { checkRateLimit } from '@/lib/security'
import { cleanBody, threadFor, visitorSays } from '@/lib/chat'

const gone = () => NextResponse.json({ error: 'Conversation not found' }, { status: 404 })
const NO_STORE = { 'Cache-Control': 'no-store, private' }

/** The visitor's messages. The secret travels in a header, never in the URL. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const t = await threadFor(params.id, req.headers.get('x-chat-secret') ?? '')
  if (!t) return gone()
  const [messages] = await Promise.all([
    prisma.chatMessage.findMany({ where: { threadId: t.id }, orderBy: { createdAt: 'asc' }, take: 300, select: { id: true, fromStaff: true, body: true, createdAt: true } }),
    prisma.chatThread.update({ where: { id: t.id }, data: { visitorSeenAt: new Date() } }),
  ])
  return NextResponse.json({ messages, name: t.name, email: t.email }, { headers: NO_STORE })
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const b = await req.json().catch(() => ({}))
  const t = await threadFor(params.id, req.headers.get('x-chat-secret') ?? '')
  if (!t) return gone()
  if (!checkRateLimit(`chat-msg:${t.id}`, 20, 10 * 60 * 1000).allowed) return NextResponse.json({ error: 'You are sending messages too fast. Wait a moment.' }, { status: 429 })
  const body = cleanBody(b.message)
  if (!body) return NextResponse.json({ error: 'Message is empty' }, { status: 400 })
  await visitorSays(t, body)
  return NextResponse.json({ success: true }, { status: 201 })
}
