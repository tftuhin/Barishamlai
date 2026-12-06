'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Empty, PageHeader } from '@/components/app/kit'
import { Ic } from '@/components/app/icons'
import { date, money } from '@/components/app/format'
import { useLabels } from '@/components/app/modules'

type Pay = { id: string; receiptNo: number; at: string; day: string; amount: number; method: string; type: string | null; reference: string | null }
type Due = { id: string; label: string; outstanding: number; dueDate: string }
type Flat = { id: string; number: string; who: string | null }

const longDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

export function ReceiptsClient({ flats, unit, range, payments, dues }: { flats: Flat[]; unit: Flat | null; range: { from: string; to: string; today: string }; payments: Pay[]; dues: Due[] }) {
  const router = useRouter()
  const L = useLabels()
  const [picked, setPicked] = useState<Set<string>>(() => new Set(payments.map((p) => p.id)))
  const key = payments.map((p) => p.id).join(',')
  const [lastKey, setLastKey] = useState(key)
  if (key !== lastKey) { setLastKey(key); setPicked(new Set(payments.map((p) => p.id))) } // new flat / range: select all
  const go = (o: { u?: string; from?: string; to?: string }) => {
    const p = new URLSearchParams()
    const u = o.u ?? unit?.id, from = o.from ?? range.from, to = o.to ?? range.to
    if (u) p.set('u', u)
    p.set('from', from); p.set('to', to)
    router.push(`/dashboard/receipts?${p}`)
  }
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const chosen = payments.filter((p) => picked.has(p.id)).sort((a, b) => a.at.localeCompare(b.at))
  const days = useMemo(() => {
    const m = new Map<string, Pay[]>()
    for (const p of chosen) m.set(p.day, [...(m.get(p.day) ?? []), p])
    return [...m.entries()]
  }, [chosen])
  const total = chosen.reduce((s, p) => s + p.amount, 0)
  const dueTotal = dues.reduce((s, d) => s + d.outstanding, 0)
  const href = `/api/receipts/pdf?ids=${chosen.map((p) => p.id).join(',')}`

  return (
    <>
      <PageHeader title="Receipts" sub="Pick a flat and its payments — they are merged into one PDF receipt, grouped by date, with the flat’s current dues." />

      <div className="card">
        <div className="toolbar">
          <select className="select input sm" style={{ width: 220 }} value={unit?.id ?? ''} onChange={(e) => go({ u: e.target.value })} aria-label="Flat">
            <option value="">Choose a flat…</option>
            {flats.map((f) => <option key={f.id} value={f.id}>{f.number}{f.who ? ` — ${f.who}` : ''}</option>)}
          </select>
          <div className="row" style={{ gap: 6 }}>
            <span className="muted" style={{ fontSize: 12.5 }}>Paid between</span>
            <input type="date" className="input sm" value={range.from} max={range.to} onChange={(e) => e.target.value && go({ from: e.target.value })} aria-label="From" style={{ width: 140 }} />
            <span className="muted">–</span>
            <input type="date" className="input sm" value={range.to} min={range.from} max={range.today} onChange={(e) => e.target.value && go({ to: e.target.value })} aria-label="To" style={{ width: 140 }} />
          </div>
        </div>
      </div>

      {!unit ? (
        <div className="card mt-16"><Empty icon={<Ic.Receipt />} title="Choose a flat">Its payments in the chosen dates will be listed here.</Empty></div>
      ) : (
        <div className="grid g-main mt-16" style={{ alignItems: 'start' }}>
          <div className="card" style={{ padding: 0 }}>
            <div className="row between" style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>
              <b style={{ fontWeight: 600 }}>Payments from flat {unit.number}</b>
              {payments.length > 0 && <div className="row" style={{ gap: 6 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicked(new Set(payments.map((p) => p.id)))}>All</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicked(new Set())}>None</button>
              </div>}
            </div>
            {payments.length === 0 ? <Empty icon={<Ic.Wallet />} title="No payments in these dates">Widen the date range.</Empty> : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr><th style={{ width: 36 }} /><th>Date</th><th>Receipt</th><th>For</th><th className="sm-hide">Method</th><th className="r">Amount</th></tr></thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id} onClick={() => toggle(p.id)} style={{ cursor: 'pointer' }}>
                        <td><input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} onClick={(e) => e.stopPropagation()} aria-label={`Include receipt #${p.receiptNo}`} /></td>
                        <td className="muted">{date(p.at)}</td>
                        <td><Link className="link num" href={`/dashboard/payments/${p.id}`} onClick={(e) => e.stopPropagation()}>#{p.receiptNo}</Link></td>
                        <td>{p.type ? L.type(p.type) : <span className="muted">Any bill</span>}</td>
                        <td className="sm-hide">{p.method}{p.reference && <span className="faint"> · {p.reference}</span>}</td>
                        <td className="r money" style={{ fontWeight: 600 }}>{money(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card rc-preview">
            <div className="rc-head">
              <div className="muted" style={{ fontSize: 11, letterSpacing: '.08em', fontWeight: 600 }}>RECEIPT PREVIEW</div>
              <div style={{ fontWeight: 650, fontSize: 16 }}>Flat {unit.number}{unit.who ? <span className="muted" style={{ fontWeight: 500 }}> · {unit.who}</span> : null}</div>
            </div>
            {chosen.length === 0 ? <p className="muted" style={{ padding: '6px 0 14px' }}>Tick the payments to put on the receipt.</p> : (
              <>
                {days.map(([d, items]) => (
                  <div key={d} className="rc-day">
                    <div className="rc-dayh"><span>{longDay(items[0].at)}</span><b className="money">{money(items.reduce((s, p) => s + p.amount, 0))}</b></div>
                    {items.map((p) => <div key={p.id} className="rc-line"><span>#{p.receiptNo} · {p.type ? L.type(p.type) : 'Payment'} · {p.method}</span><span className="money">{money(p.amount)}</span></div>)}
                  </div>
                ))}
                <div className="rc-total"><span>Total received{days.length > 1 ? ` · ${days.length} dates` : ''}</span><b className="money">{money(total)}</b></div>
              </>
            )}
            <div className="rc-dues">
              <div className="rc-dayh"><span>Still due today</span><b className="money" style={{ color: dueTotal ? 'var(--bad)' : 'var(--ok)' }}>{dueTotal ? money(dueTotal) : 'Nothing'}</b></div>
              {dues.slice(0, 6).map((d) => <div key={d.id} className="rc-line"><span>{d.label}</span><span className="money">{money(d.outstanding)}</span></div>)}
              {dues.length > 6 && <div className="rc-line muted"><span>+ {dues.length - 6} more on the PDF</span><span /></div>}
            </div>
            <a className={`btn btn-primary mt-16${chosen.length ? '' : ' disabled'}`} style={{ width: '100%', justifyContent: 'center', ...(chosen.length ? {} : { pointerEvents: 'none', opacity: 0.5 }) }} href={chosen.length ? href : undefined} download>
              <Ic.Download />Download PDF receipt
            </a>
          </div>
        </div>
      )}
    </>
  )
}
