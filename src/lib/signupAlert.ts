import { sendEmail, emailBase } from '@/lib/email'
import { escapeHtml } from '@/lib/security'

export interface SignupAlert {
  kind: 'new_building' | 'invitation' | 'join_request' | 'no_building'
  name: string
  email: string
  phone?: string | null
  role: string
  buildingName?: string | null
}

const KIND: Record<SignupAlert['kind'], string> = {
  new_building: 'New building admin',
  invitation: 'Joined by invitation',
  join_request: 'Asked to join a building (waiting for approval)',
  no_building: 'Account without a building',
}

/**
 * Emails the site owner when someone signs up. Set SIGNUP_NOTIFY_EMAIL (one address, or several
 * separated by commas). Does nothing when it is not set. Never throws and never holds up the signup
 * for more than a few seconds, so a mail problem can't stop anyone from creating an account.
 */
export async function notifySignup(a: SignupAlert): Promise<void> {
  const to = (process.env.SIGNUP_NOTIFY_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  if (!to.length) return
  const when = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' })
  const row = (k: string, v?: string | null) => (v ? `<tr><td style="padding:6px 14px 6px 0;color:#5E6E68">${k}</td><td style="padding:6px 0;font-weight:600">${escapeHtml(v)}</td></tr>` : '')
  const html = emailBase({
    heading: 'New signup',
    subheading: KIND[a.kind],
    bodyHtml: `<table style="font-size:14px;border-collapse:collapse">${row('Name', a.name)}${row('Email', a.email)}${row('Phone', a.phone)}${row('Role', a.role)}${row('Building', a.buildingName)}${row('When (Dhaka)', when)}</table>`,
    ctaLabel: a.kind === 'new_building' ? 'Open the developer area' : undefined,
    ctaUrl: a.kind === 'new_building' ? `${process.env.NEXTAUTH_URL || 'https://app.barishamlai.com'}/developer` : undefined,
    footerNote: 'You get this because SIGNUP_NOTIFY_EMAIL is set on the site.',
  })
  try {
    await Promise.race([
      Promise.all(to.map((t) => sendEmail({ to: t, subject: `New signup: ${a.name} (${KIND[a.kind]})`, html }))),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ])
  } catch (e) {
    console.error('[signup alert] could not send:', e instanceof Error ? e.message : e)
  }
}
