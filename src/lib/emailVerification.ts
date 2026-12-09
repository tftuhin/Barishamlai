/**
 * Email activation. A new account gets a link by email and cannot sign in until it is opened.
 * Only a SHA-256 hash of the token is stored. Accounts that proved the address another way
 * (an invitation sent to it, a password-reset link, Google) are activated without the email.
 */
import { prisma } from '@/lib/prisma'
import { sendEmail, emailBase } from '@/lib/email'
import { escapeHtml, generateSecureToken, getSafeAppUrl, hashToken } from '@/lib/security'

export const VERIFY_TTL_MS = 48 * 60 * 60 * 1000

/** Creates a fresh link for the user and emails it. Returns false if the email could not be sent. */
export async function sendVerification(user: { id: string; name: string; email: string }, headers?: Headers): Promise<boolean> {
  const { rawToken, hashedToken } = generateSecureToken(32)
  await prisma.user.update({ where: { id: user.id }, data: { emailVerifyToken: hashedToken, emailVerifyExpiry: new Date(Date.now() + VERIFY_TTL_MS) } })
  const url = `${getSafeAppUrl(headers)}/verify-email?token=${rawToken}`
  try {
    const sent = await sendEmail({
      to: user.email, toName: user.name,
      subject: 'Activate your Bari Shamlai account',
      html: emailBase({
        heading: 'Activate Your Account',
        subheading: 'বাড়ি সামলাই — Bari Shamlai',
        bodyHtml: `
          <p style="color:#1A2E2A;margin:0 0 12px">Hi <strong>${escapeHtml(user.name)}</strong>,</p>
          <p style="color:#3D5A53;margin:0 0 20px;line-height:1.65">
            Thanks for signing up. Confirm your email address to activate your account.
            This link works for <strong>48 hours</strong>.
          </p>
          <p style="color:#94a3b8;font-size:13px;margin:0">If you didn't create this account, you can ignore this email.</p>
        `,
        ctaLabel: 'Activate Account →',
        ctaUrl: url,
      }),
    })
    if (!sent) console.error('[verify] email is not configured (RESEND_API_KEY / BREVO_API_KEY); activation link not sent')
    return !!sent
  } catch (err) {
    console.error('[verify] send failed:', err instanceof Error ? err.message : err)
    return false
  }
}

/** Activates the account the token belongs to. Returns the email, or null if the link is invalid or expired. */
export async function verifyEmailToken(rawToken: string): Promise<{ email: string } | null> {
  if (!rawToken) return null
  const user = await prisma.user.findUnique({ where: { emailVerifyToken: hashToken(rawToken) }, select: { id: true, email: true, emailVerifyExpiry: true } })
  if (!user || !user.emailVerifyExpiry || user.emailVerifyExpiry < new Date()) return null
  await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date(), emailVerifyToken: null, emailVerifyExpiry: null } })
  return { email: user.email }
}
