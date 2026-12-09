import { NextRequest, NextResponse } from 'next/server'
import { verifyEmailToken } from '@/lib/emailVerification'
import { checkRateLimit } from '@/lib/security'

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!checkRateLimit(`verify:${ip}`, 20, 15 * 60 * 1000).allowed) return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 })
  const { token } = await req.json().catch(() => ({}))
  const r = await verifyEmailToken(String(token ?? ''))
  if (!r) return NextResponse.json({ error: 'This activation link is invalid or has expired. Request a new one from the login page.' }, { status: 400 })
  return NextResponse.json({ success: true })
}
