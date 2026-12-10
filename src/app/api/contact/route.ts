import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/security'
import { humanCheck } from '@/lib/botGuard'

const FORMSPREE = 'https://formspree.io/f/xkopeedr'

/** Contact form. Checked for bots here, then passed on to Formspree, which emails it to the team. */
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!checkRateLimit(`contact:${ip}`, 5, 60 * 60 * 1000).allowed) return NextResponse.json({ error: 'Too many messages. Please try again later.' }, { status: 429 })
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const c = await humanCheck(b, 'contact', ip)
  if (!c.ok) return c.silent ? NextResponse.json({ success: true }) : NextResponse.json({ error: 'We could not verify that you are human. Please try again.' }, { status: 400 })
  const f = (k: string, n: number) => String(b[k] ?? '').trim().slice(0, n)
  const name = f('name', 100), email = f('email', 200), subject = f('subject', 200), message = f('message', 5000)
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !subject || !message) return NextResponse.json({ error: 'Please fill in every field with a valid email.' }, { status: 400 })
  try {
    const r = await fetch(FORMSPREE, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ name, email, subject, message }), signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw new Error(`Formspree ${r.status}`)
  } catch (e) {
    console.error('[contact] could not forward:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Could not send your message. Please try again.' }, { status: 502 })
  }
  return NextResponse.json({ success: true })
}
