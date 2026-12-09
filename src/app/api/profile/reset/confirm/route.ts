import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { hashToken } from '@/lib/security'
import bcrypt from 'bcryptjs'

export async function POST(req: NextRequest) {
  const { token, newPassword } = await req.json()

  if (!token || !newPassword) {
    return NextResponse.json({ error: 'Token and new password are required' }, { status: 400 })
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 })
  }

  const hashedToken = hashToken(String(token))
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { passwordResetToken: hashedToken },
        { passwordResetToken: String(token) },
      ],
    },
  })

  if (!user || !user.passwordResetExpiry || user.passwordResetExpiry < new Date()) {
    return NextResponse.json({ error: 'Reset link is invalid or has expired' }, { status: 400 })
  }

  const hashed = await bcrypt.hash(newPassword, 12)
  await prisma.user.update({
    where: { id: user.id },
    // Opening the emailed link also proves the address, so it activates the account too.
    data: { password: hashed, passwordResetToken: null, passwordResetExpiry: null, emailVerifiedAt: user.emailVerifiedAt ?? new Date(), emailVerifyToken: null, emailVerifyExpiry: null },
  })

  return NextResponse.json({ success: true })
}
