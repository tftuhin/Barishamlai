'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Empty, PageHeader } from '@/components/app/kit'
import { Field, MoneyInput, Modal, useAction } from '@/components/app/ui'
import { PaymentDrawer, type PayBill, type PayFlat } from '@/components/app/PaymentDrawer'
import { Ic } from '@/components/app/icons'
import { money, takaInput } from '@/components/app/format'
import { useActiveModules, useLabels } from '@/components/app/modules'
import type { BillYear } from '@/server/billgrid'
import { amendBillAction, markMonthDueAction, markMonthPaidAction } from '../actions'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const STATE_LABEL = { PAID: 'Paid', PARTIAL: 'Part paid', DUE: 'Due', OVERDUE: 'Overdue' } as const
type Cell = NonNullable<BillYear['flats'][number]['months'][number]>
type Confirm = { unitId: string; flat: string; month: number; receipts: number[]; others: string[] }

export function ReceivablesClient({ canWrite, tab, grid, month, day, advance, owedByType, bills, flats, initial }: {
  canWrite: boolean; tab: string; grid: BillYear
  month: { label: string; bills: number; collectable: number; collected: number; outstanding: number }
  day: { key: string; today: boolean; amount: number; receipts: number }
  advance: number; owedByType: Record<string, number>
  bills: PayBill[]; flats: PayFlat[]; initial: { pay: boolean; unit: string | null }
}) {
  const router = useRouter()
  const modules = useActiveModules()
  const label = useLabels()
  const typeName = label.type(tab)
  const [pay, setPay] = useState<{ open: boolean; unit: string | null }>({ open: initial.pay, unit: initial.unit })
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [q, setQ] = useState('')
  const paidA = useAction(markMonthPaidAction)
  const dueA = useAction(markMonthDueAction)
  const href = (o: { t?: string; y?: number; d?: string }) => {
    const p = new URLSearchParams({ t: o.t ?? tab })
    const y = o.y ?? grid.year
    if (y !== new Date().getFullYear()) p.set('y', String(y))
    const d = o.d ?? (day.today ? '' : day.key)
    if (d) p.set('d', d)
    return `/dashboard/receivables?${p}`
  }

  const click = async (unitId: string, flat: string, month: number, c: Cell) => {
    if (!canWrite || busy) return
    const key = `${unitId}:${month}`
    setBusy(key)
    try {
      if (c.state === 'PAID') {
        const r = await dueA.run(unitId, tab, grid.year, month, false)
        if (r?.ok && r.data?.needsConfirm) setConfirm({ unitId, flat, month, receipts: r.data.receipts, others: r.data.others })
      } else {
        await paidA.run(unitId, tab, grid.year, month)
      }
    } finally { setBusy(null) }
  }
  const confirmDue = async () => {
    if (!confirm) return
    setBusy(`${confirm.unitId}:${confirm.month}`)
    const r = await dueA.run(confirm.unitId, tab, grid.year, confirm.month, true)
    setBusy(null)
    if (r?.ok) setConfirm(null)
  }

  const rows = grid.flats.filter((f) => !q || f.number.toLowerCase().includes(q.toLowerCase()) || f.who?.toLowerCase().includes(q.toLowerCase()))
  const yearBilled = grid.flats.reduce((s, f) => s + f.yearBilled, 0)
  const yearOwed = grid.flats.reduce((s, f) => s + f.yearOwed, 0)
  const earlier = grid.flats.reduce((s, f) => s + f.earlier, 0)
  const anyBills = yearBilled > 0 || earlier > 0
  const yi = grid.years.indexOf(grid.year)
  const prevYear = grid.years[yi + 1] ?? grid.year - 1, nextYear = yi > 0 ? grid.years[yi - 1] : null

  const maxDay = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })
  return (
    <div className="bills-page">
      <PageHeader
        title="Bills"
        sub={canWrite ? `Click a month to mark it paid (cash, today) — click a green month to make it due again. Payments here only pay ${typeName.toLowerCase()}.` : `${typeName} bills by month.`}
        actions={canWrite && <button className="btn btn-primary" onClick={() => setPay({ open: true, unit: null })}><Ic.Plus /><span className="bills-long">Record {typeName.toLowerCase()} payment</span><span className="bills-short">Record payment</span></button>}
      />

      <nav className="type-tabs" aria-label="Bill types">
        {modules.map((m) => (
          <Link key={m.code} href={href({ t: m.code })} className={`type-tab${tab === m.code ? ' on' : ''}`} aria-current={tab === m.code ? 'page' : undefined}>
            {m.name}{(owedByType[m.code] ?? 0) > 0 && <span className="type-tab-n">{money(owedByType[m.code], { compact: true })}</span>}
          </Link>
        ))}
      </nav>

      {/* Phones: the cards are hidden; only what came in on the day, as a pill (tap to pick another day) */}
      <label className={`bills-today${day.amount ? ' has' : ''}`}>
        <Ic.Wallet size={14} />
        <span>Received {day.today ? 'today' : new Date(`${day.key}T00:00:00+06:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' })}</span>
        <b className="money">{money(day.amount)}</b>
        {day.receipts > 0 && <em>{day.receipts}</em>}
        <Ic.Calendar size={13} />
        <input type="date" value={day.key} max={maxDay} onChange={(e) => e.target.value && router.push(href({ d: e.target.value }))} aria-label="Choose the day" />
      </label>

      <div className="bills-kpis">
        <div className="card kpi bills-month">
          <div className="lbl"><Ic.Calendar />{typeName} · {month.label}</div>
          <div className="bm-stats">
            <div><span>Collectable</span><b className="money">{money(month.collectable)}</b></div>
            <div><span>Collected till date</span><b className="money" style={{ color: month.collected ? 'var(--ok)' : undefined }}>{money(month.collected)}</b></div>
            <div><span>Outstanding</span><b className="money" style={{ color: month.outstanding ? 'var(--bad)' : undefined }}>{money(month.outstanding)}</b></div>
          </div>
          <div className="meter mt-8" aria-hidden><i style={{ width: `${month.collectable ? Math.min(100, Math.round((month.collected / month.collectable) * 100)) : 0}%` }} /></div>
          <div className="foot">{month.bills ? `${month.bills} bills · ${month.collectable ? Math.round((month.collected / month.collectable) * 100) : 0}% collected` : 'No bills issued for this month yet'}</div>
        </div>
        <div className="card kpi">
          <div className="lbl"><Ic.Wallet />Received {day.today ? 'today' : 'on'}</div>
          <div className="val money" style={{ color: day.amount ? 'var(--ok)' : undefined }}>{money(day.amount)}</div>
          <div className="foot">
            <input type="date" className="input sm bk-date" value={day.key} max={maxDay} onChange={(e) => e.target.value && router.push(href({ d: e.target.value }))} aria-label="Day" />
            <span>{day.receipts} receipt{day.receipts === 1 ? '' : 's'}</span>
          </div>
        </div>
        <div className="card kpi"><div className="lbl">{typeName} due · {grid.year}</div><div className="val money" style={{ color: yearOwed ? 'var(--bad)' : undefined }}>{money(yearOwed)}</div><div className="foot">of {money(yearBilled)} billed this year</div></div>
        <div className="card kpi"><div className="lbl">Earlier dues</div><div className="val money">{money(earlier)}</div><div className="foot">before {grid.year} and opening balances</div></div>
        <div className="card kpi"><div className="lbl">Advance held</div><div className="val money">{money(advance)}</div><div className="foot">paid ahead for {typeName.toLowerCase()}</div></div>
      </div>

      <div className="card mt-16">
        <div className="toolbar">
          <div className="row" style={{ gap: 6 }}>
            <Link className="btn btn-secondary btn-sm" href={href({ y: prevYear })} aria-label="Previous year"><Ic.Chevron style={{ transform: 'rotate(180deg)' }} /></Link>
            <select className="select input sm" style={{ width: 96 }} value={grid.year} onChange={(e) => router.push(href({ y: Number(e.target.value) }))} aria-label="Year">
              {grid.years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <Link className="btn btn-secondary btn-sm" href={nextYear ? href({ y: nextYear }) : '#'} style={!nextYear ? { opacity: 0.4, pointerEvents: 'none' } : undefined} aria-label="Next year"><Ic.Chevron /></Link>
          </div>
          <div className="input-affix" style={{ width: 200 }}><b><Ic.Search size={14} /></b><input className="input sm" placeholder="Flat or name" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="mp-legend" style={{ marginLeft: 'auto' }}>
            <span><i className="mp-dot paid" />Paid</span><span><i className="mp-dot partial" />Part paid</span><span><i className="mp-dot due" />Due</span><span><i className="mp-dot overdue" />Overdue</span>
          </div>
        </div>

        {!anyBills ? <Empty icon={<Ic.Inbox />} title={`No ${typeName.toLowerCase()} bills in ${grid.year}`}>Bills appear here once they are issued.</Empty> : (
          <div className="tbl-wrap">
            <table className="tbl mp-tbl">
              <thead><tr><th className="mp-flat">Flat</th>{MONTHS.map((m) => <th key={m} className="c">{m}</th>)}<th className="r">Earlier</th><th className="r">Due {grid.year}</th></tr></thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.id}>
                    <td className="mp-flat"><Link href={`/dashboard/flats/${f.id}`} className="flat-chip">{f.number}</Link>{f.merged ? <div className="faint mp-who">merged · old bills</div> : f.who && <div className="faint mp-who">{f.who}</div>}</td>
                    {f.months.map((c, i) => {
                      if (!c) return <td key={i} className="c"><span className="mpill none" title={`${MONTHS[i]}: not billed`}>—</span></td>
                      const key = `${f.id}:${i + 1}`
                      const tip = `${MONTHS[i]} ${grid.year} · ${money(c.amount)} · ${STATE_LABEL[c.state]}${c.state === 'PARTIAL' ? ` (${money(c.owed)} left)` : ''}${canWrite ? (c.state === 'PAID' ? ' — click to make due' : ' — click to mark paid') : ''}`
                      return (
                        <td key={i} className="c">
                          <button type="button" className={`mpill ${c.state.toLowerCase()}${busy === key ? ' busy' : ''}`} disabled={!canWrite || !!busy} title={tip} aria-label={tip} onClick={() => click(f.id, f.number, i + 1, c)}>
                            {busy === key ? <span className="mp-spin" /> : c.state === 'PAID' ? <Ic.Check size={12} /> : MONTHS[i]}
                          </button>
                        </td>
                      )
                    })}
                    <td className="r money muted">{f.earlier ? <EarlierCell f={f} yearHref={(y) => href({ y })} /> : '—'}</td>
                    <td className="r money" style={{ fontWeight: 650, color: f.yearOwed ? 'var(--bad)' : 'var(--ok)' }}>{f.yearOwed ? money(f.yearOwed) : 'Paid'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="mp-flat">Collected</td>
                  {grid.monthTotals.map((m, i) => <td key={i} className="c mp-tot">{m.billed ? <>{Math.round((m.paid / m.billed) * 100)}%</> : '—'}</td>)}
                  <td className="r money">{earlier ? money(earlier) : '—'}</td>
                  <td className="r money">{money(yearOwed)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <PaymentDrawer open={pay.open} onClose={() => setPay({ open: false, unit: null })} unitId={pay.unit} billType={tab} flats={flats} bills={bills} />

      <Modal open={!!confirm} onClose={() => setConfirm(null)} label="Make this month due">
        {confirm && (
          <>
            <div style={{ padding: '20px 22px 8px' }}>
              <h3 style={{ fontSize: 17, fontWeight: 650 }}>Make {MONTHS[confirm.month - 1]} {grid.year} due for flat {confirm.flat}?</h3>
              <p className="muted mt-8" style={{ fontSize: 13.5 }}>
                Receipt {confirm.receipts.map((r) => `#${r}`).join(', ')} also paid <b>{confirm.others.join(', ')}</b>. Reversing it makes {confirm.others.length > 1 ? 'those months' : 'that month'} due too, and the money comes out of the fund. The receipt stays in history as reversed.
              </p>
            </div>
            <div className="drawer-f" style={{ marginTop: 14 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirm(null)}>Keep paid</button>
              <button type="button" className="btn btn-danger" disabled={!!busy} onClick={confirmDue}>{busy ? 'Working…' : 'Reverse receipt'}</button>
            </div>
          </>
        )}
      </Modal>
    </div>
  )
}

export function AmendDialog({ bill, onClose }: { bill: { id: string; type: string; amount: number; paid: number; unit?: string; periodLabel?: string } | null; onClose: () => void }) {
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const a = useAction(amendBillAction)
  const label = useLabels()
  const key = bill?.id
  useEffect(() => { if (bill) { setAmount(takaInput(bill.amount)); setReason('') } }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={!!bill} onClose={onClose} label="Change bill amount">
      {bill && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await a.run(bill.id, amount, reason)) onClose() }}>
          <div style={{ padding: '20px 22px 8px' }} className="stack">
            <h3 style={{ fontSize: 17, fontWeight: 650 }}>Change {label.type(bill.type).toLowerCase()} bill{bill.unit ? ` · flat ${bill.unit}` : ''}</h3>
            <p className="muted" style={{ fontSize: 13 }}>Currently {money(bill.amount)}{bill.paid ? `, of which ${money(bill.paid)} is paid — the new amount can’t be lower than that.` : '.'}</p>
            <Field label="New amount"><MoneyInput value={amount} onChange={setAmount} autoFocus /></Field>
            <Field label="Reason" hint="kept in the audit log"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Committee approved discount" /></Field>
          </div>
          <div className="drawer-f" style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={a.pending || reason.trim().length < 3}>{a.pending ? 'Saving…' : 'Save amount'}</button>
          </div>
        </form>
      )}
    </Modal>
  )
}

/** The Earlier figure with where it comes from: an earlier year jumps to that year; opening balances are collected on the flat page. */
function EarlierCell({ f, yearHref }: { f: BillYear['flats'][number]; yearHref: (y: number) => string }) {
  const parts = [...(f.earlierParts.opening ? [`Opening balance ${money(f.earlierParts.opening)}`] : []), ...f.earlierParts.years.map((y) => `${y.year}: ${money(y.amount)}`)]
  const only = f.earlierParts.years.length === 1 && !f.earlierParts.opening ? f.earlierParts.years[0].year : null
  const href = only ? yearHref(only) : `/dashboard/flats/${f.id}`
  return <Link href={href} className="mp-earlier" title={`${parts.join(' · ')} — ${only ? `open ${only} to collect` : 'open the flat to collect'}`}>{money(f.earlier)}</Link>
}
