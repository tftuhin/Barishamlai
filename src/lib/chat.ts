/**
 * Website chat. A visitor starts a thread from the marketing site; the team reads and answers it in the
 * developer inbox. Neither side needs to be online: the team gets an email for new messages and the visitor
 * gets one for replies (if they left an address and are not looking at the chat right now).
 */
import { prisma } from '@/lib/prisma'
import { sendEmail, emailBase } from '@/lib/email'
import { escapeHtml, generateSecureToken, hashToken } from '@/lib/security'

export const MAX_BODY = 2000
const TEAM_EMAIL_GAP_MS = 5 * 60 * 1000
const VISITOR_AWAY_MS = 2 * 60 * 1000

export const cleanBody = (v: unknown) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_BODY)
export const cleanEmail = (v: unknown) => {
  const e = String(v ?? '').trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200 ? e : null
}

const teamAddresses = () => (process.env.CHAT_NOTIFY_EMAIL || process.env.SIGNUP_NOTIFY_EMAIL || '').split(',').map((s) => s.trim()).filter(Boolean)
const base = () => (process.env.NEXTAUTH_URL || 'https://app.barishamlai.com').replace(/\/+$/, '')

/** Email failures are logged, never thrown: a chat message must not fail because mail is down. */
async function mail(to: string[], subject: string, html: string) {
  try {
    await Promise.race([
      Promise.all(to.map((t) => sendEmail({ to: t, subject, html }))),
      new Promise((r) => setTimeout(r, 5000)),
    ])
  } catch (e) { console.error('[chat] could not send:', e instanceof Error ? e.message : e) }
}

export async function startThread(i: { name: string; email: string | null; body: string }) {
  const { rawToken, hashedToken } = generateSecureToken(24)
  const thread = await prisma.chatThread.create({
    data: { name: i.name, email: i.email, secretHash: hashedToken, unread: 1, messages: { create: { body: i.body } } },
    select: { id: true, name: true, email: true },
  })
  await notifyTeam(thread, i.body)
  return { id: thread.id, secret: rawToken }
}

/** The thread, if the secret is the one issued when it was started. */
export async function threadFor(id: string, secret: string) {
  if (!secret) return null
  const t = await prisma.chatThread.findUnique({ where: { id } })
  return t && t.secretHash === hashToken(secret) ? t : null
}

export async function visitorSays(thread: { id: string; name: string; email: string | null }, body: string) {
  await prisma.$transaction([
    prisma.chatMessage.create({ data: { threadId: thread.id, body } }),
    prisma.chatThread.update({ where: { id: thread.id }, data: { unread: { increment: 1 }, lastMessageAt: new Date(), status: 'OPEN' } }),
  ])
  await notifyTeam(thread, body)
}

export async function staffSays(threadId: string, body: string) {
  const t = await prisma.chatThread.findUnique({ where: { id: threadId } })
  if (!t) return null
  const [msg] = await prisma.$transaction([
    prisma.chatMessage.create({ data: { threadId, fromStaff: true, body } }),
    prisma.chatThread.update({ where: { id: threadId }, data: { lastMessageAt: new Date() } }),
  ])
  if (t.email && (!t.visitorSeenAt || Date.now() - t.visitorSeenAt.getTime() > VISITOR_AWAY_MS)) {
    await mail([t.email], 'Reply from Bari Shamlai', emailBase({
      heading: 'We replied to your message',
      subheading: 'বাড়ি সামলাই — Bari Shamlai',
      bodyHtml: `<p style="color:#1A2E2A;margin:0 0 12px">Hi <strong>${escapeHtml(t.name)}</strong>,</p>
        <p style="color:#3D5A53;margin:0 0 16px;line-height:1.65;white-space:pre-wrap">${escapeHtml(body)}</p>
        <p style="color:#94a3b8;font-size:13px;margin:0">To reply, open barishamlai.com and use the chat button. Your conversation will be there on the same device.</p>`,
    }))
  }
  return msg
}

async function notifyTeam(t: { id: string; name: string; email: string | null }, body: string) {
  const to = teamAddresses()
  if (!to.length) return
  // Throttled: a busy chat should not mean an email per line.
  const claimed = await prisma.chatThread.updateMany({
    where: { id: t.id, OR: [{ staffNotifiedAt: null }, { staffNotifiedAt: { lt: new Date(Date.now() - TEAM_EMAIL_GAP_MS) } }] },
    data: { staffNotifiedAt: new Date() },
  })
  if (!claimed.count) return
  await mail(to, `Website chat: ${t.name}`, emailBase({
    heading: 'New website chat message',
    subheading: t.email ? `${t.name} · ${t.email}` : t.name,
    bodyHtml: `<p style="color:#1A2E2A;margin:0;line-height:1.65;white-space:pre-wrap">${escapeHtml(body)}</p>`,
    ctaLabel: 'Open the chat inbox →',
    ctaUrl: `${base()}/developer/chat`,
    footerNote: 'You get at most one of these every few minutes per conversation.',
  }))
}
