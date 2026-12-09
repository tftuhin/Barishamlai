import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sendVerification } from '@/lib/emailVerification'
import { checkRateLimit } from '@/lib/security'

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const { email } = await req.json().catch(() => ({}))
  const addr = String(email ?? '').toLowerCase().trim()
  if (!addr) return NextResponse.json({ error: 'Email required' }, { status: 400 })
  if (!checkRateLimit(`resend:${ip}`, 5, 15 * 60 * 1000).allowed || !checkRateLimit(`resend:${addr}`, 3, 15 * 60 * 1000).allowed)
    return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 })
  const user = await prisma.user.findFirst({ where: { email: { equals: addr, mode: 'insensitive' } }, select: { id: true, name: true, email: true, emailVerifiedAt: true } })
  // Same answer whether or not the address has an account, so this can't be used to look people up.
  if (user && !user.emailVerifiedAt) await sendVerification(user, req.headers)
  return NextResponse.json({ success: true })
}
