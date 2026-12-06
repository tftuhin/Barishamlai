'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Card, Empty, PageHeader } from '@/components/app/kit'
import { Drawer, Field, Seg, useAction } from '@/components/app/ui'
import { Ic } from '@/components/app/icons'
import { date } from '@/components/app/format'
import { markNoticeReadAction, sendNoticeAction } from './actions'

export type Notice = { id: string; subject: string; body: string; createdAt: string; sender: string; everyone: boolean; unread?: boolean; sent?: number; read?: number; to?: string[] | null }
type Resident = { id: string; name: string; role: string; flat: string | null }

export function NoticesClient({ notices, residents, canSend, premium, committee }: { notices: Notice[]; residents: Resident[]; canSend: boolean; premium: boolean; committee: boolean }) {
  const [compose, setCompose] = useState(false)
  const [open, setOpen] = useState<string | null>(notices[0]?.id ?? null)
  const [seen, setSeen] = useState<Set<string>>(new Set())
  const current = notices.find((n) => n.id === open) ?? null
  const pick = (n: Notice) => {
    setOpen(n.id)
    if (n.unread && !seen.has(n.id)) { setSeen(new Set(seen).add(n.id)); void markNoticeReadAction(n.id) }
  }
  const unread = (n: Notice) => n.unread && !seen.has(n.id)

  return (
    <>
      <PageHeader
        title="Notices"
        sub={committee ? 'Announcements to residents — water cuts, meetings, rule changes.' : 'Announcements from your building committee.'}
        actions={canSend && premium && <button className="btn btn-primary" onClick={() => setCompose(true)}><Ic.Megaphone />New notice</button>}
      />
      {canSend && !premium && (
        <Card className="mt-0">
          <div className="row wrap" style={{ gap: 14 }}>
            <span className="alert-ico" style={{ color: 'var(--brand)' }}><Ic.Spark /></span>
            <div style={{ flex: 1 }}><div style={{ fontWeight: 650 }}>Notices are part of Premium</div><div className="muted" style={{ fontSize: 13 }}>Send announcements to every resident and see who has read them.</div></div>
            <Link className="btn btn-primary" href="/dashboard/settings?tab=building">See plans</Link>
          </div>
        </Card>
      )}
      {notices.length === 0 ? (
        <Card className={canSend && !premium ? 'mt-16' : undefined}><Empty icon={<Ic.Megaphone />} title="No notices yet">{committee ? 'Notices you send appear here, with how many residents have read each one.' : 'When the committee posts an announcement it shows up here.'}</Empty></Card>
      ) : (
        <div className="grid notices mt-16">
          <Card pad={false}>
            <div className="list">
              {notices.map((n) => (
                <button key={n.id} onClick={() => pick(n)} className={open === n.id ? 'active' : ''} style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 3, textAlign: 'left', width: '100%', background: open === n.id ? 'var(--soft)' : 'transparent', border: 0, cursor: 'pointer', color: 'inherit', font: 'inherit' }}>
                  <span className="row" style={{ gap: 6, width: '100%' }}>
                    {unread(n) && <span className="dot" style={{ color: 'var(--brand)' }} aria-label="Unread" />}
                    <span style={{ fontWeight: unread(n) ? 650 : 550, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.subject}</span>
                    <span className="faint" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>{date(n.createdAt)}</span>
                  </span>
                  <span className="muted" style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>{n.body}</span>
                  {n.sent != null && <span className="faint" style={{ fontSize: 11.5 }}>{n.everyone ? 'Everyone' : `${n.sent} resident${n.sent === 1 ? '' : 's'}`} · read by {n.read}/{n.sent}</span>}
                </button>
              ))}
            </div>
          </Card>
          {current && (
            <Card>
              <div className="stack" style={{ gap: 6 }}>
                <h2 style={{ fontSize: 19 }}>{current.subject}</h2>
                <p className="muted" style={{ fontSize: 13 }}>{current.sender} · {date(current.createdAt, 'long')} · {current.everyone ? 'to all residents' : current.to ? `to ${current.to.join(', ')}${(current.sent ?? 0) > current.to.length ? ` +${(current.sent ?? 0) - current.to.length}` : ''}` : 'to you'}</p>
              </div>
              {current.sent != null && (
                <div className="mt-16" style={{ maxWidth: 320 }}>
                  <div className="row between" style={{ fontSize: 12.5 }}><span className="muted">Read</span><span className="num">{current.read} of {current.sent}</span></div>
                  <div className="meter"><i style={{ width: `${current.sent ? Math.round(((current.read ?? 0) / current.sent) * 100) : 0}%` }} /></div>
                </div>
              )}
              <div className="mt-16" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65, fontSize: 14.5 }}>{current.body}</div>
            </Card>
          )}
        </div>
      )}
      {canSend && <ComposeDrawer open={compose} onClose={() => setCompose(false)} residents={residents} />}
    </>
  )
}

function ComposeDrawer({ open, onClose, residents }: { open: boolean; onClose: () => void; residents: Resident[] }) {
  const blank = { subject: '', body: '', everyone: 'all' as 'all' | 'some', ids: [] as string[] }
  const [f, setF] = useState(blank)
  const a = useAction(sendNoticeAction, { onDone: () => { setF(blank); onClose() } })
  const toggle = (id: string) => setF({ ...f, ids: f.ids.includes(id) ? f.ids.filter((x) => x !== id) : [...f.ids, id] })
  return (
    <Drawer open={open} onClose={onClose} title="New notice" sub="Residents see it on their home screen."
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={a.pending || !f.subject.trim() || !f.body.trim() || (f.everyone === 'some' && !f.ids.length)} onClick={() => a.run({ subject: f.subject, body: f.body, everyone: f.everyone === 'all', recipientIds: f.ids })}>{a.pending ? 'Sending…' : f.everyone === 'all' ? `Send to all ${residents.length}` : `Send to ${f.ids.length}`}</button></>}>
      <div className="stack" style={{ gap: 14 }}>
        <Field label="Send to"><Seg value={f.everyone} onChange={(v) => setF({ ...f, everyone: v })} options={[{ value: 'all', label: 'All residents' }, { value: 'some', label: 'Choose' }]} /></Field>
        {f.everyone === 'some' && (
          <div className="card" style={{ maxHeight: 220, overflow: 'auto', padding: 4 }}>
            {residents.length === 0 && <p className="muted" style={{ padding: 10, fontSize: 13 }}>No residents have joined yet.</p>}
            {residents.map((r) => (
              <label key={r.id} className="row" style={{ gap: 10, padding: '7px 10px', fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={f.ids.includes(r.id)} onChange={() => toggle(r.id)} />
                <span style={{ flex: 1 }}>{r.name}</span>
                <span className="faint">{r.flat ? `Flat ${r.flat}` : ''} · {r.role === 'TENANT' ? 'Tenant' : 'Owner'}</span>
              </label>
            ))}
          </div>
        )}
        <Field label="Subject"><input className="input" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="e.g. Water supply off on Friday 10am–2pm" maxLength={200} /></Field>
        <Field label="Notice"><textarea className="input" rows={8} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} style={{ height: 'auto', padding: 10, resize: 'vertical' }} /></Field>
      </div>
    </Drawer>
  )
}
