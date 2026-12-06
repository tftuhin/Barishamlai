'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, PageHeader } from '@/components/app/kit'
import { Field, useToast } from '@/components/app/ui'
import { Ic } from '@/components/app/icons'
import { date } from '@/components/app/format'

type User = { id: string; name: string; email: string; phone: string | null; profileImage: string | null; role: string; createdAt: Date | string }
const ROLE: Record<string, string> = { ADMIN: 'Admin', MANAGER: 'Manager', ACCOUNTANT: 'Accountant', OWNER: 'Owner', TENANT: 'Tenant', DEVELOPER: 'Developer' }

async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await res.json().catch(() => ({}))
  return { ok: res.ok, error: (j as { error?: string }).error }
}

export function ProfileClient({ user }: { user: User }) {
  const toast = useToast()
  const router = useRouter()
  const [p, setP] = useState({ name: user.name, phone: user.phone ?? '', profileImage: user.profileImage ?? '' })
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' })
  const [busy, setBusy] = useState<'p' | 'pw' | 'reset' | null>(null)
  const dirty = p.name !== user.name || p.phone !== (user.phone ?? '') || p.profileImage !== (user.profileImage ?? '')
  const initials = user.name.split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase()

  const saveProfile = async () => {
    setBusy('p')
    const r = await send('/api/profile', 'PATCH', { name: p.name.trim(), phone: p.phone.trim() || null, profileImage: p.profileImage.trim() || null })
    setBusy(null)
    if (r.ok) { toast('Profile saved'); router.refresh() } else toast(r.error ?? 'Could not save', 'bad')
  }
  const savePassword = async () => {
    if (pw.newPassword !== pw.confirm) return toast('The new passwords don’t match', 'bad')
    setBusy('pw')
    const r = await send('/api/profile/password', 'PATCH', { currentPassword: pw.currentPassword, newPassword: pw.newPassword })
    setBusy(null)
    if (r.ok) { toast('Password changed'); setPw({ currentPassword: '', newPassword: '', confirm: '' }) } else toast(r.error ?? 'Could not change password', 'bad')
  }
  const reset = async () => {
    setBusy('reset')
    const r = await send('/api/profile/reset', 'POST', { email: user.email })
    setBusy(null)
    toast(r.ok ? 'Reset link sent — check your inbox' : 'Could not send the email — try again later', r.ok ? 'ok' : 'bad')
  }

  return (
    <>
      <PageHeader title="Your profile" sub={`${ROLE[user.role] ?? user.role} · member since ${date(user.createdAt, 'long')}`} />
      <div className="grid g-2">
        <Card title="Details" footer={<div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primary" disabled={!dirty || !p.name.trim() || busy === 'p'} onClick={saveProfile}>{busy === 'p' ? 'Saving…' : 'Save'}</button></div>}>
          <div className="row" style={{ gap: 14, marginBottom: 18 }}>
            <div style={{ width: 56, height: 56, borderRadius: 16, overflow: 'hidden', background: 'linear-gradient(135deg, var(--brand), var(--g-800))', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 19, flexShrink: 0 }}>
              {p.profileImage ? <img src={p.profileImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials}
            </div>
            <div><div style={{ fontWeight: 650 }}>{user.name}</div><div className="muted" style={{ fontSize: 13 }}>{user.email}</div></div>
          </div>
          <div className="form-grid">
            <Field label="Name" className="full"><input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
            <Field label="Phone"><input className="input" inputMode="tel" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} /></Field>
            <Field label="Email" hint="ask an admin to change"><input className="input" value={user.email} disabled /></Field>
            <Field label="Photo URL" hint="optional" className="full"><input className="input" value={p.profileImage} onChange={(e) => setP({ ...p, profileImage: e.target.value })} placeholder="https://…" /></Field>
          </div>
        </Card>
        <Card title="Password" footer={<div className="row between"><button className="btn btn-ghost btn-sm" disabled={busy === 'reset'} onClick={reset}><Ic.Mail />{busy === 'reset' ? 'Sending…' : 'Forgot it? Email me a link'}</button><button className="btn btn-primary" disabled={!pw.currentPassword || pw.newPassword.length < 8 || busy === 'pw'} onClick={savePassword}>{busy === 'pw' ? 'Saving…' : 'Change password'}</button></div>}>
          <div className="form-grid">
            <Field label="Current password" className="full"><input className="input" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
            <Field label="New password" hint="8+ characters"><input className="input" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
            <Field label="Repeat new password" error={pw.confirm && pw.confirm !== pw.newPassword ? 'Doesn’t match' : null}><input className="input" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
          </div>
        </Card>
      </div>
    </>
  )
}
