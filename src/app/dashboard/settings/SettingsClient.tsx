'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, Empty, PageHeader } from '@/components/app/kit'
import { Drawer, Field, Modal, MoneyInput, ReasonDialog, Seg, Switch, useAction, useToast } from '@/components/app/ui'
import { Ic } from '@/components/app/icons'
import { date, money, takaInput } from '@/components/app/format'
import { MODE_LABEL } from '@/components/app/modules'
import { archiveModuleAction, createModuleAction, saveBuildingAction, saveDueDayAction, updateModuleAction, type ModuleForm } from '../actions'

type Config = { dueDay: string }
export interface SettingsModule {
  id: string; code: string; name: string; builtIn: boolean; enabled: boolean; archived: boolean
  mode: 'RENT' | 'FIXED' | 'METERED' | 'SPLIT'; occupied: number; vacant: number; unitPrice: number; unitLabel: string | null
}
type User = { id: string; name: string; email: string; phone: string | null; role: string; flats: string[] }
type Join = { id: string; role: string; createdAt: string; name: string; email: string; phone: string | null }
type Invite = { id: string; email: string; role: string; expiresAt: string; createdAt: string; link: string }
type Tab = 'building' | 'billing' | 'people'

const ROLE: Record<string, string> = { ADMIN: 'Admin', MANAGER: 'Manager', ACCOUNTANT: 'Accountant', OWNER: 'Owner', TENANT: 'Tenant', DEVELOPER: 'Developer' }

export function SettingsClient({ initialTab, me, canWrite, building, config, modules, users, joins, invites, emailOn }: {
  initialTab: Tab; me: string; canWrite: boolean; building: { name: string; address: string; plan: string; premium: boolean; premiumUntil: string | null }
  config: Config; modules: SettingsModule[]; users: User[]; joins: Join[]; invites: Invite[]; emailOn: boolean
}) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const change = (t: Tab) => { setTab(t); window.history.replaceState(null, '', `?tab=${t}`) }
  return (
    <>
      <PageHeader title="Settings" sub="How your building bills, and who can use the app." />
      <div className="mt-0" style={{ marginBottom: 16 }}>
        <Seg value={tab} onChange={change} options={[{ value: 'billing', label: 'Billing' }, { value: 'people', label: <>People{joins.length > 0 && <span className="pill warn" style={{ marginLeft: 6, height: 18 }}>{joins.length}</span>}</> }, { value: 'building', label: 'Building' }]} />
      </div>
      {!canWrite && <p className="pill warn" style={{ height: 'auto', padding: '8px 12px', marginBottom: 16 }}><Ic.Lock />This building is locked — settings are read-only.</p>}
      {tab === 'billing' && <BillingTab config={config} modules={modules} canWrite={canWrite} />}
      {tab === 'people' && <PeopleTab me={me} users={users} joins={joins} invites={invites} emailOn={emailOn} />}
      {tab === 'building' && <BuildingTab building={building} canWrite={canWrite} />}
    </>
  )
}

// ── Billing ────────────────────────────────────────────────────────────────
const describe = (m: SettingsModule) => {
  switch (m.mode) {
    case 'RENT': return 'Each tenant flat’s own monthly rent, collected for the owner. Issued automatically on the 1st.'
    case 'FIXED': return `${m.occupied ? money(m.occupied) : 'Not set'} per occupied flat${m.vacant ? ` · ${money(m.vacant)} per vacant flat` : ' · vacant flats not billed'}. Issued automatically on the 1st.`
    case 'METERED': return `Units used × ${m.unitPrice ? `${money(m.unitPrice)} per ${m.unitLabel || 'unit'}` : 'unit price (not set — type amounts each month)'}. Entered each month on Run the month.`
    case 'SPLIT': return 'One total bill each month, split equally across occupied flats. Entered on Run the month.'
  }
}

function BillingTab({ config, modules, canWrite }: { config: Config; modules: SettingsModule[]; canWrite: boolean }) {
  const [editing, setEditing] = useState<SettingsModule | 'new' | null>(null)
  const [dueDay, setDueDay] = useState(config.dueDay)
  const due = useAction(saveDueDayAction)
  const toggle = useAction(updateModuleAction)
  const live = modules.filter((m) => !m.archived)
  const archived = modules.filter((m) => m.archived)
  const form = (m: SettingsModule, enabled = m.enabled): ModuleForm => ({ name: m.name, mode: m.mode, enabled, occupied: takaInput(m.occupied || null), vacant: takaInput(m.vacant || null), unitPrice: takaInput(m.unitPrice || null), unitLabel: m.unitLabel ?? '' })

  return (
    <div className="grid g-main">
      <Card title="Bill types" sub="Each bill type has its own dues, collections and fund. A turned-off type is not billed and is hidden everywhere in the app — its records are kept and come back when you turn it on." pad={false}
        right={canWrite && <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Ic.Plus />Add bill type</button>}>
        {live.map((m) => (
          <div key={m.id} className="row" style={{ alignItems: 'flex-start', gap: 14, padding: '14px 18px', borderTop: '1px solid var(--line)' }}>
            <Switch on={m.enabled} onChange={(v) => canWrite && toggle.run(m.id, form(m, v))} label={`Bill ${m.name}`} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row" style={{ gap: 8 }}>
                <b style={{ fontWeight: 600 }}>{m.name}</b>
                <span className="pill neutral">{m.mode === 'FIXED' || m.mode === 'RENT' ? 'Fixed' : 'Variable'}</span>
                {!m.builtIn && <span className="pill brand">Custom</span>}
              </div>
              <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>{describe(m)}</div>
            </div>
            {canWrite && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(m)} aria-label={`Edit ${m.name}`}><Ic.Edit /></button>}
          </div>
        ))}
        {archived.length > 0 && (
          <div style={{ padding: '12px 18px', borderTop: '1px solid var(--line)', background: 'var(--surface-2)' }}>
            <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>Archived</div>
            {archived.map((m) => <ArchivedRow key={m.id} m={m} canWrite={canWrite} />)}
          </div>
        )}
      </Card>
      <div className="stack">
        <Card title="Due date">
          <form onSubmit={(e) => { e.preventDefault(); due.run(dueDay) }}>
            <Field label="Bills are due on day" hint="1–28 of the billing month">
              <div className="row" style={{ gap: 8 }}>
                <input className="input" inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value)} style={{ maxWidth: 120 }} disabled={!canWrite} />
                {canWrite && <button className="btn btn-secondary" disabled={due.pending || dueDay === config.dueDay}>{due.pending ? 'Saving…' : 'Save'}</button>}
              </div>
            </Field>
          </form>
          <p className="muted mt-8" style={{ fontSize: 12.5 }}>After this day unpaid bills show as overdue and count towards the ageing report.</p>
        </Card>
        <Card title="How it works">
          <ol className="muted" style={{ fontSize: 13, paddingLeft: 18, lineHeight: 1.7, margin: 0, listStyle: 'decimal' }}>
            <li><b>Fixed</b> bill types (rent, service charge …) are issued automatically on the 1st of each month.</li>
            <li><b>Variable</b> bill types (gas, water …) are billed on Run the month: enter each flat’s units, or the month’s total bill.</li>
            <li>Each payment is recorded for one bill type and pays only that type’s bills, oldest first.</li>
            <li>Anything paid extra stays as an advance for that same bill type.</li>
          </ol>
        </Card>
      </div>
      <ModuleDrawer key={editing === 'new' ? 'new' : editing?.id ?? 'none'} module={editing} onClose={() => setEditing(null)} />
    </div>
  )
}

function ArchivedRow({ m, canWrite }: { m: SettingsModule; canWrite: boolean }) {
  const a = useAction(archiveModuleAction)
  return (
    <div className="row between" style={{ padding: '4px 0' }}>
      <span className="muted">{m.name}</span>
      {canWrite && <button className="btn btn-ghost btn-sm" disabled={a.pending} onClick={() => a.run(m.id, false)}>Restore</button>}
    </div>
  )
}

function ModuleDrawer({ module: m, onClose }: { module: SettingsModule | 'new' | null; onClose: () => void }) {
  const isNew = m === 'new'
  const cur = m && m !== 'new' ? m : null
  const [f, setF] = useState<ModuleForm>(() => cur
    ? { name: cur.name, mode: cur.mode, enabled: cur.enabled, occupied: takaInput(cur.occupied || null), vacant: takaInput(cur.vacant || null), unitPrice: takaInput(cur.unitPrice || null), unitLabel: cur.unitLabel ?? '' }
    : { name: '', mode: 'FIXED', enabled: true, occupied: '', vacant: '', unitPrice: '', unitLabel: 'units' })
  const [confirmArchive, setConfirmArchive] = useState(false)
  const create = useAction(createModuleAction, { onDone: onClose })
  const update = useAction(updateModuleAction, { onDone: onClose })
  const archive = useAction(archiveModuleAction, { onDone: onClose })
  const pending = create.pending || update.pending
  const save = () => (isNew ? create.run(f) : cur && update.run(cur.id, f))
  const variable = f.mode === 'METERED' || f.mode === 'SPLIT'

  return (
    <Drawer open={!!m} onClose={onClose} title={isNew ? 'Add a bill type' : `Edit ${cur?.name ?? ''}`}
      sub={isNew ? 'A new bill type gets its own dues, collections and fund — just like rent or service charge.' : 'Changes apply to bills issued from now on. Bills already issued keep their amounts.'}
      footer={<>
        {cur && !cur.builtIn && <button className="btn btn-ghost" style={{ marginRight: 'auto', color: 'var(--bad)' }} onClick={() => setConfirmArchive(true)}><Ic.Trash />Archive</button>}
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={pending || f.name.trim().length < 2} onClick={save}>{pending ? 'Saving…' : isNew ? 'Add bill type' : 'Save'}</button>
      </>}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); save() }}>
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Lift maintenance, Generator, Parking" autoFocus={isNew} /></Field>
        {f.mode !== 'RENT' && (
          <>
            <Field label="Billing">
              <Seg value={variable ? 'VAR' : 'FIXED'} onChange={(v) => setF({ ...f, mode: v === 'FIXED' ? 'FIXED' : 'METERED' })} options={[{ value: 'FIXED', label: 'Fixed every month' }, { value: 'VAR', label: 'Variable' }]} />
            </Field>
            {variable && (
              <Field label="How the variable amount is worked out">
                <Seg value={f.mode} onChange={(v) => setF({ ...f, mode: v })} options={[{ value: 'METERED', label: 'Units × unit price' }, { value: 'SPLIT', label: 'Split a total bill' }]} />
              </Field>
            )}
            <p className="muted" style={{ fontSize: 12.5, marginTop: -6 }}>{MODE_LABEL[f.mode as SettingsModule['mode']]}. {f.mode === 'FIXED' ? 'Issued automatically on the 1st of each month.' : 'Entered each month on Run the month, then issued.'}</p>
          </>
        )}
        {f.mode === 'FIXED' && (
          <div className="form-grid">
            <Field label="Per occupied flat"><MoneyInput value={f.occupied} onChange={(v) => setF({ ...f, occupied: v })} /></Field>
            <Field label="Per vacant flat" hint="blank = not billed"><MoneyInput value={f.vacant} onChange={(v) => setF({ ...f, vacant: v })} /></Field>
          </div>
        )}
        {f.mode === 'METERED' && (
          <div className="form-grid">
            <Field label="Unit price" hint="optional"><MoneyInput value={f.unitPrice} onChange={(v) => setF({ ...f, unitPrice: v })} /></Field>
            <Field label="Unit name"><input className="input" value={f.unitLabel} onChange={(e) => setF({ ...f, unitLabel: e.target.value })} placeholder="m³, kWh, units" /></Field>
          </div>
        )}
        {f.mode === 'METERED' && <p className="muted" style={{ fontSize: 12.5, marginTop: -6 }}>Each month you enter every flat’s units; the bill is units × unit price. You can also type a flat’s amount directly — leave the unit price blank to always type amounts.</p>}
        {cur?.code === 'SERVICE_CHARGE' && f.mode === 'FIXED' && <p className="muted" style={{ fontSize: 12.5, marginTop: -6 }}>A flat with its own service charge (set on the flat’s page) uses that instead.</p>}
        <label className="row" style={{ gap: 10 }}><Switch on={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label="Turned on" /><span>Turned on{!f.enabled && <span className="muted"> — hidden everywhere in the app until turned back on</span>}</span></label>
        {(create.error || update.error) && <p className="err">{create.error || update.error}</p>}
      </form>
      <Modal open={confirmArchive} onClose={() => setConfirmArchive(false)} label={`Archive ${cur?.name ?? ''}`}>
        <div style={{ padding: '20px 22px 8px' }}>
          <h3 style={{ fontSize: 17, fontWeight: 650 }}>Archive {cur?.name}?</h3>
          <p className="muted mt-8" style={{ fontSize: 13.5 }}>It stops being billed and leaves the tabs. Its bills, payments and fund history are kept, and you can restore it any time.</p>
        </div>
        <div className="drawer-f" style={{ marginTop: 14 }}>
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmArchive(false)}>Cancel</button>
          <button type="button" className="btn btn-danger" disabled={archive.pending} onClick={() => cur && archive.run(cur.id, true)}>{archive.pending ? 'Working…' : 'Archive'}</button>
        </div>
      </Modal>
    </Drawer>
  )
}

// ── People ─────────────────────────────────────────────────────────────────
function useApi() {
  const toast = useToast()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  /** Resolves to the response JSON (truthy) on success, false on failure. `ok` may be null to skip the toast. */
  const call = async (url: string, method: string, body: unknown, ok: string | null): Promise<Record<string, any> | false> => {
    setBusy(true)
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { toast(j.error ?? 'Something went wrong', 'bad'); return false }
      if (ok) toast(ok)
      router.refresh(); return j ?? {}
    } catch { toast('Network error — try again', 'bad'); return false } finally { setBusy(false) }
  }
  return { call, busy }
}

function PeopleTab({ me, users, joins, invites, emailOn }: { me: string; users: User[]; joins: Join[]; invites: Invite[]; emailOn: boolean }) {
  const api = useApi()
  const toast = useToast()
  const [invite, setInvite] = useState(false)
  const [add, setAdd] = useState(false)
  const [removing, setRemoving] = useState<User | null>(null)
  const committee = users.filter((u) => !['OWNER', 'TENANT'].includes(u.role))
  const residents = users.filter((u) => ['OWNER', 'TENANT'].includes(u.role))
  const row = (u: User) => (
    <tr key={u.id}>
      <td><div style={{ fontWeight: 550 }}>{u.name}{u.id === me && <span className="faint"> (you)</span>}</div><div className="muted" style={{ fontSize: 12 }}>{u.email}{u.phone ? ` · ${u.phone}` : ''}</div></td>
      <td>{u.flats.length ? u.flats.map((n) => <span key={n} className="flat-chip" style={{ marginRight: 4 }}>{n}</span>) : <span className="faint">—</span>}</td>
      <td>
        {u.id === me ? <span className="pill neutral">{ROLE[u.role]}</span> : (
          <select className="select input sm" style={{ width: 120 }} value={u.role} disabled={api.busy} onChange={(e) => api.call(`/api/users/${u.id}`, 'PATCH', { role: e.target.value }, `${u.name} is now ${ROLE[e.target.value]}`)}>
            {['ADMIN', 'OWNER', 'TENANT'].map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
            {!['ADMIN', 'OWNER', 'TENANT'].includes(u.role) && <option value={u.role}>{ROLE[u.role] ?? u.role}</option>}
          </select>
        )}
      </td>
      <td className="r">{u.id !== me && <button className="btn btn-ghost btn-sm" onClick={() => setRemoving(u)} aria-label={`Remove ${u.name}`}><Ic.Trash /></button>}</td>
    </tr>
  )
  return (
    <div className="stack">
      {joins.length > 0 && (
        <Card title="Asking to join" sub="People who signed up and chose this building." pad={false}>
          <div className="list">
            {joins.map((j) => (
              <div key={j.id}>
                <span className="alert-ico medium"><Ic.User /></span>
                <div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{j.name} <span className="pill neutral" style={{ marginLeft: 4 }}>{ROLE[j.role]}</span></div><div className="muted" style={{ fontSize: 12 }}>{j.email}{j.phone ? ` · ${j.phone}` : ''} · {date(j.createdAt)}</div></div>
                <button className="btn btn-secondary btn-sm" disabled={api.busy} onClick={() => api.call(`/api/join-requests/${j.id}`, 'PATCH', { status: 'REJECTED' }, 'Request declined')}>Decline</button>
                <button className="btn btn-primary btn-sm" disabled={api.busy} onClick={() => api.call(`/api/join-requests/${j.id}`, 'PATCH', { status: 'APPROVED' }, `${j.name} can now sign in — link them to their flat`)}><Ic.Check />Approve</button>
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card title="Committee" sub="Admins can record payments, issue bills and change settings." pad={false}
        right={<div className="row" style={{ gap: 6 }}><button className="btn btn-secondary btn-sm" onClick={() => setAdd(true)}><Ic.Plus />Add account</button><button className="btn btn-primary btn-sm" onClick={() => setInvite(true)}><Ic.Mail />Invite</button></div>}>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Person</th><th>Flats</th><th>Role</th><th /></tr></thead><tbody>{committee.map(row)}</tbody></table></div>
      </Card>
      <Card title="Residents" sub="Owners and tenants see their own bills, receipts and notices. Link them to a flat from Flats & residents." pad={false}>
        {residents.length === 0 ? <Empty icon={<Ic.Users />} title="No residents yet">Invite owners and tenants by email so they can see their dues.</Empty> : (
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Person</th><th>Flats</th><th>Role</th><th /></tr></thead><tbody>{residents.map(row)}</tbody></table></div>
        )}
      </Card>
      {invites.length > 0 && (
        <Card title="Invitations waiting" pad={false}>
          <div className="list">
            {invites.map((i) => (
              <div key={i.id}>
                <span className="alert-ico low"><Ic.Mail /></span>
                <div style={{ flex: 1 }}><div style={{ fontWeight: 550 }}>{i.email}</div><div className="muted" style={{ fontSize: 12 }}>{ROLE[i.role]} · sent {date(i.createdAt)} · {new Date(i.expiresAt) < new Date() ? 'expired' : `expires ${date(i.expiresAt)}`}</div></div>
                <CopyLink link={i.link} />
                <button className="btn btn-ghost btn-sm" disabled={api.busy} title={emailOn ? 'Send the email again and reset the 7-day expiry' : 'Reset the 7-day expiry'}
                  onClick={() => api.call('/api/invitations', 'POST', { email: i.email, role: i.role }, null).then((r) => r && toast(r.emailSent ? `Sent again to ${i.email}` : 'Invitation renewed — copy the link to share it', r.emailSent ? undefined : 'bad'))}>
                  {emailOn ? 'Resend' : 'Renew'}
                </button>
                <button className="btn btn-ghost btn-sm" disabled={api.busy} onClick={() => api.call('/api/invitations', 'DELETE', { id: i.id }, 'Invitation cancelled')}>Cancel</button>
              </div>
            ))}
          </div>
        </Card>
      )}
      <InviteDrawer open={invite} onClose={() => setInvite(false)} emailOn={emailOn} />
      <AddUserDrawer open={add} onClose={() => setAdd(false)} />
      <ReasonDialog open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing?.name}?`}
        body="Their account is deleted and unlinked from any flat. Bills and payments for the flat are kept." confirm="Remove" pending={api.busy}
        onConfirm={async () => { if (removing && (await api.call(`/api/users/${removing.id}`, 'DELETE', undefined, `${removing.name} removed`))) setRemoving(null) }} />
    </div>
  )
}

function CopyLink({ link, wide }: { link: string; wide?: boolean }) {
  const toast = useToast()
  const copy = () => navigator.clipboard.writeText(link).then(() => toast('Invitation link copied'), () => toast('Could not copy — select the link and copy it', 'bad'))
  return wide
    ? <div className="row" style={{ gap: 6 }}><input className="input sm" readOnly value={link} onFocus={(e) => e.currentTarget.select()} style={{ flex: 1, fontSize: 12 }} /><button className="btn btn-secondary btn-sm" onClick={copy}>Copy</button></div>
    : <button className="btn btn-ghost btn-sm" onClick={copy} title={link}>Copy link</button>
}

function InviteDrawer({ open, onClose, emailOn }: { open: boolean; onClose: () => void; emailOn: boolean }) {
  const api = useApi()
  const [f, setF] = useState({ email: '', role: 'OWNER' })
  // Set when the email could not be sent: show the link so the committee can share it themselves.
  const toast = useToast()
  const [manual, setManual] = useState<{ email: string; link: string; reason: string | null } | null>(null)
  const close = () => { setManual(null); onClose() }
  const send = async () => {
    const r = await api.call('/api/invitations', 'POST', f, null)
    if (!r) return
    if (r.emailSent) { toast(`Invitation ${r.resent ? 'sent again' : 'sent'} to ${f.email}`); setF({ email: '', role: f.role }); close() }
    else setManual({ email: f.email, link: r.link, reason: r.emailError })
  }
  return (
    <Drawer open={open} onClose={close} title="Invite by email"
      sub={emailOn ? 'They get an email with a link to join this building — with Google or a password.' : 'Email isn’t set up yet, so you’ll get a link to share by WhatsApp or SMS.'}
      footer={manual
        ? <><button className="btn btn-secondary" onClick={() => { setManual(null); setF({ email: '', role: f.role }) }}>Invite someone else</button><button className="btn btn-primary" onClick={close}>Done</button></>
        : <><button className="btn btn-secondary" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={api.busy || !/.+@.+\..+/.test(f.email)} onClick={send}>{api.busy ? 'Sending…' : emailOn ? 'Send invitation' : 'Create invitation'}</button></>}>
      {manual ? (
        <div className="stack" style={{ gap: 12 }}>
          <p style={{ fontSize: 14 }}>Invitation created for <strong>{manual.email}</strong>{emailOn ? ', but the email could not be sent.' : '.'} Share this link with them — it works for 7 days and only for that email address.</p>
          <CopyLink link={manual.link} wide />
          {emailOn && manual.reason && <p className="muted" style={{ fontSize: 12 }}>Email error: {manual.reason}</p>}
        </div>
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoFocus /></Field>
          <Field label="Joins as"><Seg value={f.role} onChange={(v) => setF({ ...f, role: v })} options={[{ value: 'OWNER', label: 'Owner' }, { value: 'TENANT', label: 'Tenant' }]} /></Field>
        </div>
      )}
    </Drawer>
  )
}

function AddUserDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApi()
  const blank = { name: '', email: '', phone: '', role: 'OWNER', password: '' }
  const [f, setF] = useState(blank)
  const s = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  return (
    <Drawer open={open} onClose={onClose} title="Add an account" sub="For people who won’t sign up themselves. Share the password with them privately."
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={api.busy || !f.name || !f.email || f.password.length < 8} onClick={async () => { if (await api.call('/api/users', 'POST', f, `Account created for ${f.name}`)) { setF(blank); onClose() } }}>{api.busy ? 'Creating…' : 'Create account'}</button></>}>
      <div className="form-grid">
        <Field label="Name" className="full"><input className="input" value={f.name} onChange={s('name')} autoFocus /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={s('email')} /></Field>
        <Field label="Phone"><input className="input" inputMode="tel" value={f.phone} onChange={s('phone')} /></Field>
        <Field label="Role" className="full"><Seg value={f.role} onChange={(v) => setF({ ...f, role: v })} options={[{ value: 'OWNER', label: 'Owner' }, { value: 'TENANT', label: 'Tenant' }, { value: 'ADMIN', label: 'Admin' }]} /></Field>
        <Field label="Temporary password" hint="at least 8 characters" className="full"><input className="input" type="text" value={f.password} onChange={s('password')} autoComplete="off" /></Field>
      </div>
    </Drawer>
  )
}

// ── Building ───────────────────────────────────────────────────────────────
function BuildingTab({ building, canWrite }: { building: { name: string; address: string; plan: string; premium: boolean; premiumUntil: string | null }; canWrite: boolean }) {
  const [f, setF] = useState({ name: building.name, address: building.address })
  const a = useAction(saveBuildingAction)
  return (
    <div className="grid g-main">
      <Card title="Building details" sub="Shown on receipts and monthly reports."
        footer={canWrite && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primary" disabled={a.pending || !f.name.trim() || (f.name === building.name && f.address === building.address)} onClick={() => a.run(f)}>{a.pending ? 'Saving…' : 'Save'}</button></div>}>
        <div className="form-grid">
          <Field label="Name" className="full"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Address" className="full"><textarea className="input" rows={3} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} style={{ height: 'auto', padding: 10, resize: 'vertical' }} /></Field>
        </div>
      </Card>
      <Card title="Plan">
        <div className="row" style={{ gap: 12 }}>
          <span className="alert-ico" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}><Ic.Spark /></span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 650 }}>{building.premium ? 'Premium' : 'Free'}</div>
            <div className="muted" style={{ fontSize: 12.5 }}>{building.premium ? (building.premiumUntil ? `Renews ${date(building.premiumUntil, 'long')}` : 'Active') : 'Notices and multi-building access are Premium features.'}</div>
          </div>
        </div>
        {!building.premium && <a className="btn btn-secondary mt-16" href="/#pricing">See plans</a>}
      </Card>
    </div>
  )
}
