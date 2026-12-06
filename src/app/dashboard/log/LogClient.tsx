'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Empty, PageHeader } from '@/components/app/kit'
import { Ic } from '@/components/app/icons'
import { money } from '@/components/app/format'
import type { ActivityLog } from '@/server/activity'

type Filter = { c: string; u: string; from: string; to: string; q: string }
const CAT_ICON: Record<string, keyof typeof Ic> = {
  payments: 'In', bills: 'Receipt', expenses: 'Out', funds: 'Wallet', month: 'CalendarCheck', flats: 'Grid', settings: 'Settings', people: 'Users', notices: 'Megaphone', other: 'Dots',
}
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })
const dayLabel = (iso: string) => {
  const k = dayKey(iso), today = dayKey(new Date().toISOString()), y = dayKey(new Date(Date.now() - 86_400_000).toISOString())
  return k === today ? 'Today' : k === y ? 'Yesterday' : new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' })

export function LogClient({ log, categories, filter }: { log: ActivityLog; categories: { value: string; label: string }[]; filter: Filter }) {
  const router = useRouter()
  const [q, setQ] = useState(filter.q)
  const go = (o: Partial<Filter> & { page?: number }) => {
    const next = { ...filter, ...o }
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(next)) if (v && k !== 'page') p.set(k, String(v))
    if (o.page && o.page > 1) p.set('page', String(o.page))
    router.push(`/dashboard/log${p.toString() ? `?${p}` : ''}`)
  }
  const anyFilter = !!(filter.c || filter.u || filter.from || filter.to || filter.q)

  const groups: { day: string; label: string; items: ActivityLog['entries'] }[] = []
  for (const e of log.entries) {
    const k = dayKey(e.at)
    const g = groups[groups.length - 1]
    if (g && g.day === k) g.items.push(e)
    else groups.push({ day: k, label: dayLabel(e.at), items: [e] })
  }

  return (
    <>
      <PageHeader title="Activity log" sub="Every payment, bill, expense and change in the building — who did it and when. Entries can’t be edited or deleted." />

      <nav className="type-tabs" aria-label="Kind of activity">
        <button type="button" className={`type-tab${!filter.c ? ' on' : ''}`} onClick={() => go({ c: '' })}>Everything</button>
        {categories.map((c) => <button key={c.value} type="button" className={`type-tab${filter.c === c.value ? ' on' : ''}`} onClick={() => go({ c: c.value })}>{c.label}</button>)}
      </nav>

      <div className="card">
        <div className="toolbar">
          <form className="input-affix" style={{ width: 220 }} onSubmit={(e) => { e.preventDefault(); go({ q }) }}>
            <b><Ic.Search size={14} /></b><input className="input sm" placeholder="Flat, receipt, name…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the log" />
          </form>
          <select className="select input sm" style={{ width: 170 }} value={filter.u} onChange={(e) => go({ u: e.target.value })} aria-label="Done by">
            <option value="">Anyone</option>
            {log.actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <div className="row" style={{ gap: 6 }}>
            <input type="date" className="input sm" value={filter.from} onChange={(e) => go({ from: e.target.value })} aria-label="From date" style={{ width: 140 }} />
            <span className="muted">–</span>
            <input type="date" className="input sm" value={filter.to} onChange={(e) => go({ to: e.target.value })} aria-label="To date" style={{ width: 140 }} />
          </div>
          {anyFilter && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQ(''); router.push('/dashboard/log') }}><Ic.X size={12} />Clear</button>}
          <span className="muted" style={{ marginLeft: 'auto', fontSize: 12.5 }}>{log.count.toLocaleString('en-IN')} entr{log.count === 1 ? 'y' : 'ies'}</span>
        </div>

        {log.entries.length === 0 ? <Empty icon={<Ic.Clock />} title={anyFilter ? 'Nothing matches these filters' : 'Nothing logged yet'}>{anyFilter ? 'Try a wider date range or another kind.' : 'Payments, bills and changes will appear here as they happen.'}</Empty> : (
          <div className="log">
            {groups.map((g) => (
              <section key={g.day}>
                <h3 className="log-day">{g.label}</h3>
                <ol>
                  {g.items.map((e) => {
                    const I = Ic[CAT_ICON[e.category] ?? 'Dots']
                    return (
                      <li key={e.id} className="log-row">
                        <span className={`log-ico ${e.tone}`}><I size={14} /></span>
                        <div className="log-body">
                          <div className="log-title">
                            {e.href ? <Link href={e.href} className="link">{e.title}</Link> : e.title}
                            {e.unitId && <Link href={`/dashboard/flats/${e.unitId}`} className="flat-chip" style={{ marginLeft: 8 }}>{e.flat}</Link>}
                          </div>
                          {e.detail && <div className="log-detail">{e.detail}</div>}
                          {e.reason && <div className="log-reason">“{e.reason}”</div>}
                          <div className="log-meta">{time(e.at)} · {e.who}</div>
                        </div>
                        {e.amount != null && <div className={`log-amt money${e.amount < 0 ? ' neg' : ''}`}>{money(e.amount, { sign: e.amount < 0 })}</div>}
                      </li>
                    )
                  })}
                </ol>
              </section>
            ))}
          </div>
        )}

        {log.pages > 1 && (
          <div className="row between" style={{ padding: '12px 18px', borderTop: '1px solid var(--line)' }}>
            <button className="btn btn-secondary btn-sm" disabled={log.page <= 1} onClick={() => go({ page: log.page - 1 })}><Ic.Chevron style={{ transform: 'rotate(180deg)' }} />Newer</button>
            <span className="muted" style={{ fontSize: 12.5 }}>Page {log.page} of {log.pages}</span>
            <button className="btn btn-secondary btn-sm" disabled={log.page >= log.pages} onClick={() => go({ page: log.page + 1 })}>Older<Ic.Chevron /></button>
          </div>
        )}
      </div>
    </>
  )
}
