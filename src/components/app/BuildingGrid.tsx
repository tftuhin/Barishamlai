'use client'
import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import type { BuildingGridData } from '@/server/reports'
import { Card } from './kit'
import { Drawer, Seg } from './ui'
import { PaymentDrawer } from './PaymentDrawer'
import { Ic } from './icons'
import { date, money, OCC_LABEL } from './format'
import { TypeName } from './modules'

type Flat = BuildingGridData['flats'][number]
type Mode = 'dues' | 'month'
type State = 'paid' | 'due' | 'late' | 'late30' | 'vacant' | 'merged' | 'm-paid' | 'm-part' | 'm-late' | 'm-open' | 'm-none'

const LEGEND: Record<Mode, { s: State; label: string }[]> = {
  dues: [
    { s: 'paid', label: 'Paid up' }, { s: 'due', label: 'Due, not late' }, { s: 'late', label: 'Late < 30 days' }, { s: 'late30', label: 'Late 30+ days' }, { s: 'vacant', label: 'Vacant' },
  ],
  month: [
    { s: 'm-paid', label: 'Paid' }, { s: 'm-part', label: 'Part paid' }, { s: 'm-late', label: 'Unpaid, late' }, { s: 'm-open', label: 'Not due yet' }, { s: 'm-none', label: 'Not billed' },
  ],
}

/** Column key: the flat's letter (3B → B) or its position (302 → 02). */
const colOf = (f: { number: string; floor: number }) => f.number.replace(/^\d+/, '') || (f.number.startsWith(String(f.floor)) ? f.number.slice(String(f.floor).length) : f.number)

function view(f: Flat, mode: Mode, type: string) {
  const bills = type === 'ALL' ? f.bills : f.bills.filter((b) => b.type === type)
  const now = Date.now()
  const due = bills.reduce((s, b) => s + b.outstanding, 0)
  const lateDays = bills.reduce((m, b) => Math.max(m, Math.floor((now - +new Date(b.dueDate)) / 86400000)), 0)
  const month = type === 'ALL' ? f.month : f.month.filter((b) => b.type === type)
  const billed = month.reduce((s, b) => s + b.billed, 0)
  const paid = month.reduce((s, b) => s + b.paid, 0)
  let state: State
  if (f.occupancy === 'MERGED') state = 'merged'
  else if (mode === 'dues') state = due === 0 ? (f.occupancy === 'VACANT' ? 'vacant' : 'paid') : lateDays > 30 ? 'late30' : lateDays > 0 ? 'late' : 'due'
  else state = !month.length ? 'm-none' : paid >= billed ? 'm-paid' : paid > 0 ? 'm-part' : month.some((b) => b.overdue) ? 'm-late' : 'm-open'
  return { due, lateDays, billed, paid, month, bills, state }
}

export function BuildingGrid({ data, canWrite }: { data: BuildingGridData; canWrite: boolean }) {
  const [mode, setMode] = useState<Mode>('dues')
  const [type, setType] = useState('ALL')
  const [open, setOpen] = useState<Flat | null>(null)
  const [pay, setPay] = useState<string | null>(null)
  const [tip, setTip] = useState<{ f: Flat; x: number; y: number; below: boolean } | null>(null)
  const wrap = useRef<HTMLDivElement>(null)

  const floors = useMemo(() => Array.from(new Set(data.flats.map((f) => f.floor))).sort((a, b) => b - a), [data.flats])
  const cols = useMemo(() => Array.from(new Set(data.flats.map(colOf))).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), [data.flats])
  const cell = useMemo(() => new Map(data.flats.map((f) => [`${f.floor}|${colOf(f)}`, f])), [data.flats])
  const views = useMemo(() => new Map(data.flats.map((f) => [f.id, view(f, mode, type)])), [data.flats, mode, type])
  const counts = useMemo(() => { const c: Partial<Record<State, number>> = {}; views.forEach((v) => { c[v.state] = (c[v.state] ?? 0) + 1 }); return c }, [views])

  const totals = useMemo(() => {
    let due = 0, billed = 0, paid = 0, paidFlats = 0, billedFlats = 0
    views.forEach((v) => { due += v.due; billed += v.billed; paid += v.paid; if (v.month.length) { billedFlats++; if (v.paid >= v.billed) paidFlats++ } })
    return { due, billed, paid, paidFlats, billedFlats }
  }, [views])

  const byFloor = useMemo(() => floors.map((fl) => {
    let due = 0, billed = 0, paid = 0
    data.flats.filter((f) => f.floor === fl).forEach((f) => { const v = views.get(f.id)!; due += v.due; billed += v.billed; paid += v.paid })
    return { fl, due, billed, paid, rate: billed ? paid / billed : null }
  }), [floors, data.flats, views])
  const maxDue = Math.max(1, ...byFloor.map((r) => r.due))

  const hover = (f: Flat, el: HTMLElement) => {
    const w = wrap.current?.getBoundingClientRect(), r = el.getBoundingClientRect()
    if (!w) return
    const below = r.top - w.top < 110
    setTip({ f, x: r.left - w.left + r.width / 2, y: below ? r.bottom - w.top : r.top - w.top, below })
  }
  const allBills = data.flats.flatMap((f) => f.bills)
  const payFlats = data.flats.map((f) => ({ id: f.id, number: f.number, who: f.who }))

  return (
    <>
      <Card
        title="Building at a glance"
        sub={mode === 'dues'
          ? <>{money(totals.due)} unpaid · {(counts.late ?? 0) + (counts.late30 ?? 0)} flats late · click a flat for details</>
          : <>{data.period}: {totals.paidFlats} of {totals.billedFlats} flats paid · {money(totals.paid)} of {money(totals.billed)} collected</>}
        right={
          <div className="row wrap" style={{ gap: 8 }}>
            <select className="select input sm" style={{ width: 150 }} value={type} onChange={(e) => setType(e.target.value)} aria-label="Bill type">
              <option value="ALL">All bills</option>
              {Array.from(new Set([...data.types, ...allBills.map((b) => b.type)])).map((t) => <option key={t} value={t}><TypeName code={t} /></option>)}
            </select>
            <Seg value={mode} onChange={setMode} options={[{ value: 'dues', label: 'Dues' }, { value: 'month', label: 'This month' }]} />
          </div>
        }
        pad={false}
      >
        <div className="bgrid-body">
        <div style={{ position: 'relative', minWidth: 0 }} ref={wrap} onMouseLeave={() => setTip(null)}>
        <div className="bgrid-wrap" onScroll={() => setTip(null)}>
          <div className="bgrid" style={{ gridTemplateColumns: `var(--bgrid-fl, 52px) repeat(${cols.length}, minmax(var(--bgrid-min, 96px), 150px))` }} role="grid" aria-label="Flats by floor">
            <div />
            {cols.map((c) => <div key={c} className="bgrid-h">{c}</div>)}
            {floors.map((fl) => (
              <div key={fl} className="bgrid-row" role="row">
                <div className="bgrid-fl">{fl === 0 ? 'G' : `F${fl}`}</div>
                {cols.map((c) => {
                  const f = cell.get(`${fl}|${c}`)
                  if (!f) return <div key={c} className="bcell none" aria-hidden />
                  const v = views.get(f.id)!
                  return (
                    <button key={c} type="button" role="gridcell" className={`bcell s-${v.state}${mode === 'month' && v.month.length ? ' m' : ''}`} onClick={() => setOpen(f)}
                      onMouseEnter={(e) => hover(f, e.currentTarget)} onFocus={(e) => hover(f, e.currentTarget)} onBlur={() => setTip(null)}
                      aria-label={`Flat ${f.number}: ${v.due ? `${money(v.due)} due` : 'paid up'}`}>
                      <span className="no">{f.number}</span>
                      <span className="amt money">
                        {f.occupancy === 'MERGED' ? `→ ${f.mergedWith ?? ''}`
                          : mode === 'dues' ? (v.due ? splitDec(money(v.due, { compact: true })) : f.credit ? splitDec(`+${money(f.credit, { compact: true })}`) : v.state === 'vacant' ? 'Vacant' : <Ic.Check size={14} />)
                          : v.month.length ? `${Math.round((v.paid / v.billed) * 100)}%` : '—'}
                      </span>
                      {mode === 'month' && v.month.length > 0 && (
                        <span className="segs" aria-hidden>{v.month.map((b, i) => <i key={i} className={b.paid >= b.billed ? 'p' : b.paid > 0 ? 'h' : b.overdue ? 'l' : ''} />)}</span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          </div>
          {tip && <GridTip f={tip.f} v={views.get(tip.f.id)!} x={tip.x} y={tip.y} below={tip.below} mode={mode} />}
        </div>
        <aside className="bgrid-side">
          <h4>{mode === 'dues' ? 'Unpaid by floor' : 'Collected by floor'}</h4>
          {byFloor.map((r) => (
            <div key={r.fl} className="bgrid-fr">
              <span className="muted">{r.fl === 0 ? 'Ground' : `Floor ${r.fl}`}</span>
              <b className="money">{mode === 'dues' ? money(r.due, { compact: true }) : r.rate == null ? '—' : `${Math.round(r.rate * 100)}%`}</b>
              <span className="bar"><i style={{ width: `${mode === 'dues' ? (r.due / maxDue) * 100 : (r.rate ?? 0) * 100}%`, background: mode === 'dues' ? 'var(--bad)' : 'var(--ok)' }} /></span>
            </div>
          ))}
        </aside>
        </div>
        <div className="bgrid-legend">
          {LEGEND[mode].map((l) => (
            <span key={l.s}><i className={`sw s-${l.s}`} />{l.label}<b className="num">{counts[l.s] ?? 0}</b></span>
          ))}
        </div>
      </Card>

      <QuickLook flat={open} v={open ? views.get(open.id)! : null} onClose={() => setOpen(null)} canWrite={canWrite} onPay={(id) => { setOpen(null); setPay(id) }} />
      {pay && <PaymentDrawer key={pay} open onClose={() => setPay(null)} flats={payFlats} bills={allBills} unitId={pay} />}
    </>
  )
}

function GridTip({ f, v, x, y, below, mode }: { f: Flat; v: ReturnType<typeof view>; x: number; y: number; below: boolean; mode: Mode }) {
  return (
    <div className="bgrid-tip" style={{ left: x, top: y, transform: below ? 'translate(-50%, 8px)' : undefined }}>
      <div style={{ fontWeight: 650 }}>Flat {f.number}<span className="muted" style={{ fontWeight: 400 }}> · {f.who ?? OCC_LABEL[f.occupancy]}</span></div>
      {mode === 'dues' ? (<>
        <div className="r"><span>Unpaid</span><b className="money">{money(v.due)}</b></div>
        {v.lateDays > 0 && <div className="r"><span>Oldest bill late</span><b>{v.lateDays} days</b></div>}
        {f.credit > 0 && <div className="r"><span>Advance</span><b className="money">{money(f.credit)}</b></div>}
      </>) : v.month.length ? v.month.map((b) => (
        <div key={b.type} className="r"><span><TypeName code={b.type} /></span><b className="money">{b.paid >= b.billed ? 'Paid' : `${money(b.paid)} / ${money(b.billed)}`}</b></div>
      )) : <div className="r"><span>No bills this month</span></div>}
    </div>
  )
}

function QuickLook({ flat, v, onClose, canWrite, onPay }: { flat: Flat | null; v: ReturnType<typeof view> | null; onClose: () => void; canWrite: boolean; onPay: (id: string) => void }) {
  return (
    <Drawer open={!!flat} onClose={onClose} title={flat ? `Flat ${flat.number}` : ''} sub={flat ? `${OCC_LABEL[flat.occupancy]}${flat.who ? ` · ${flat.who}` : ''} · floor ${flat.floor}` : ''}
      footer={flat && <>
        <Link className="btn btn-secondary" href={`/dashboard/flats/${flat.id}`}>Full statement</Link>
        {canWrite && flat.occupancy !== 'MERGED' && <button className="btn btn-primary" onClick={() => onPay(flat.id)}><Ic.Plus />Record payment</button>}
      </>}>
      {flat && v && (
        <div className="stack" style={{ gap: 18 }}>
          <div className="grid g-2" style={{ gap: 10 }}>
            <div className="card" style={{ padding: 14 }}>
              <div className="muted" style={{ fontSize: 12.5 }}>Owes</div>
              <div className="money" style={{ fontSize: 22, fontWeight: 700, color: flat.overdueDays > 0 ? 'var(--bad)' : undefined }}>{money(flat.due)}</div>
              <div className="muted" style={{ fontSize: 12 }}>{flat.overdueDays > 0 ? `oldest ${flat.overdueDays} days late` : flat.due ? 'nothing late yet' : 'all paid'}</div>
            </div>
            <div className="card" style={{ padding: 14 }}>
              <div className="muted" style={{ fontSize: 12.5 }}>Last payment</div>
              {flat.last ? (<>
                <div className="money" style={{ fontSize: 22, fontWeight: 700 }}>{money(flat.last.amount)}</div>
                <Link className="link" style={{ fontSize: 12 }} href={`/dashboard/payments/${flat.last.id}`}>{date(flat.last.at)} · #{flat.last.receiptNo}</Link>
              </>) : <div className="faint" style={{ fontSize: 22, fontWeight: 700 }}>—</div>}
            </div>
          </div>
          {flat.credit > 0 && <p className="pill ok" style={{ height: 'auto', padding: '8px 12px' }}><Ic.Info />{money(flat.credit)} advance on account — used on the next bills.</p>}

          <div>
            <h4 style={{ fontSize: 13.5, marginBottom: 8 }}>This month</h4>
            {flat.month.length === 0 ? <p className="muted" style={{ fontSize: 13 }}>No bills issued yet this month.</p> : (
              <div className="list card" style={{ padding: 0 }}>
                {flat.month.map((b) => (
                  <div key={b.type}>
                    <span style={{ flex: 1 }}><TypeName code={b.type} /></span>
                    <span className="money muted">{money(b.billed)}</span>
                    <span className={`pill ${b.paid >= b.billed ? 'ok' : b.paid > 0 ? 'warn' : b.overdue ? 'bad' : 'neutral'}`}>{b.paid >= b.billed ? 'Paid' : b.paid > 0 ? `${money(b.billed - b.paid)} left` : b.overdue ? 'Late' : 'Unpaid'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h4 style={{ fontSize: 13.5, marginBottom: 8 }}>Unpaid bills {flat.bills.length > 0 && <span className="muted" style={{ fontWeight: 400 }}>· {flat.bills.length}</span>}</h4>
            {flat.bills.length === 0 ? <p className="muted" style={{ fontSize: 13 }}>Nothing unpaid.</p> : (
              <div className="list card" style={{ padding: 0 }}>
                {flat.bills.slice(0, 8).map((b) => {
                  const late = Math.floor((Date.now() - +new Date(b.dueDate)) / 86400000)
                  return (
                    <div key={b.id}>
                      <span style={{ flex: 1 }}><TypeName code={b.type} /> · {b.periodLabel}<span className={late > 0 ? '' : 'muted'} style={{ display: 'block', fontSize: 11.5, color: late > 0 ? 'var(--bad)' : undefined }}>{late > 0 ? `${late} days late` : `due ${date(b.dueDate)}`}</span></span>
                      <span className="money" style={{ fontWeight: 600 }}>{money(b.outstanding)}</span>
                    </div>
                  )
                })}
                {flat.bills.length > 8 && <Link href={`/dashboard/flats/${flat.id}`} className="muted" style={{ fontSize: 12.5 }}>+{flat.bills.length - 8} more on the full statement →</Link>}
              </div>
            )}
          </div>
        </div>
      )}
    </Drawer>
  )
}

/** Wraps the paisa part of a formatted amount so phones can hide it in the narrow floor-map cells. */
function splitDec(s: string) {
  const i = s.lastIndexOf('.')
  return i < 0 ? s : <>{s.slice(0, i)}<span className="dec">{s.slice(i)}</span></>
}
