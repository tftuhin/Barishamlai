import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/security'
import { cleanBody, cleanEmail, startThread } from '@/lib/chat'
import { humanCheck } from '@/lib/botGuard'

/** A visitor starts a conversation. Returns the id and the secret their browser keeps. */
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!checkRateLimit(`chat-new:${ip}`, 5, 60 * 60 * 1000).allowed) return NextResponse.json({ error: 'Too many chats started. Please try again later.' }, { status: 429 })
  const b = await req.json().catch(() => ({}))
  const human = await humanCheck(b, 'chat', ip)
  if (!human.ok) return human.silent ? NextResponse.json({ id: 'x', secret: 'x' }, { status: 201 }) : NextResponse.json({ error: 'We could not verify that you are human. Please try again.' }, { status: 400 })
  const name = String(b.name ?? '').trim().slice(0, 80)
  const body = cleanBody(b.message)
  if (!name || !body) return NextResponse.json({ error: 'Please enter your name and a message.' }, { status: 400 })
  const email = b.email ? cleanEmail(b.email) : null
  if (b.email && !email) return NextResponse.json({ error: 'That email address doesn’t look right.' }, { status: 400 })
  const t = await startThread({ name, email, body })
  return NextResponse.json(t, { status: 201 })
}
