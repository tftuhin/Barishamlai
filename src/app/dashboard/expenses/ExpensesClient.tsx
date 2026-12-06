'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Card, Empty, PageHeader } from '@/components/app/kit'
import { BarList } from '@/components/app/charts'
import { Modal, MoneyInput, ReasonDialog, useAction } from '@/components/app/ui'
import { Ic } from '@/components/app/icons'
import { date, money } from '@/components/app/format'
import { useLabels } from '@/components/app/modules'
import { createExpensesAction, voidExpenseAction } from '../actions'

type Row = { id: string; title: string; amount: number; fund: string; category: string; date: string; payee: string | null; description: string | null; voidedAt: string | null; voidReason: string | null }
const CATEGORIES: Record<string, string> = { SECURITY: 'Security & guards', CLEANING: 'Cleaning', UTILITIES: 'Utilities', MAINTENANCE: 'Maintenance & repair', INSURANCE: 'Insurance', LEGAL: 'Legal & fees', OTHER: 'Other' }
const PRESETS: { title: string; category: string; fund: string }[] = [
  { title: 'Guard salary', category: 'SECURITY', fund: 'SERVICE_CHARGE' },
  { title: 'Cleaner salary', category: 'CLEANING', fund: 'SERVICE_CHARGE' },
  { title: 'Common electricity', category: 'UTILITIES', fund: 'SERVICE_CHARGE' },
  { title: 'Lift servicing', category: 'MAINTENANCE', fund: 'SERVICE_CHARGE' },
  { title: 'Generator diesel', category: 'UTILITIES', fund: 'SERVICE_CHARGE' },
  { title: 'WASA bill', category: 'UTILITIES', fund: 'WATER' },
  { title: 'Titas gas bill', category: 'UTILITIES', fund: 'GAS' },
  { title: 'Garbage collection', category: 'OTHER', fund: 'GARBAGE' },
]
const SEQ = ['var(--seq-5)', 'var(--seq-4)', 'var(--seq-3)', 'var(--seq-2)', 'var(--seq-2)', 'var(--seq-1)', 'var(--seq-1)']
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })

export function ExpensesClient({ rows, funds, balances, canWrite, period, openNew }: {
  rows: Row[]; funds: string[]; balances: Record<string, number>; canWrite: boolean; openNew: boolean
  period: { key: string; label: string; prev: string; next: string | null; closed: boolean }
}) {
  const [open, setOpen] = useState(openNew && canWrite)
  const L = useLabels()
  const [voiding, setVoiding] = useState<Row | null>(null)
  const [showVoid, setShowVoid] = useState(false)
  const voidA = useAction(voidExpenseAction)
  const live = rows.filter((r) => !r.voidedAt)
  const total = live.reduce((s, r) => s + r.amount, 0)
  const byCat = useMemo(() => Object.entries(live.reduce<Record<string, number>>((m, r) => ({ ...m, [r.category]: (m[r.category] ?? 0) + r.amount }), {})).sort((a, b) => b[1] - a[1]), [live])
  const byFund = useMemo(() => Object.entries(live.reduce<Record<string, number>>((m, r) => ({ ...m, [r.fund]: (m[r.fund] ?? 0) + r.amount }), {})).sort((a, b) => b[1] - a[1]), [live])
  const shown = showVoid ? rows : live

  return (
    <>
      <PageHeader
        title="Expenses"
        sub="Money spent from the building’s funds. Entries are never edited — remove and re-enter, so the history stays honest."
        actions={
          <>
            <div className="row" style={{ gap: 6 }}>
              <Link className="btn btn-secondary btn-sm" href={`?p=${period.prev}`} aria-label="Previous month"><Ic.Chevron style={{ transform: 'rotate(180deg)' }} /></Link>
              <span className="btn btn-secondary btn-sm" style={{ minWidth: 130, pointerEvents: 'none' }}>{period.label}{period.closed && <Ic.Lock />}</span>
              <Link className="btn btn-secondary btn-sm" href={period.next ? `?p=${period.next}` : '#'} style={!period.next ? { opacity: 0.4, pointerEvents: 'none' } : undefined} aria-label="Next month"><Ic.Chevron /></Link>
            </div>
            {canWrite && <button className="btn btn-primary" onClick={() => setOpen(true)}><Ic.Plus />Record expenses</button>}
          </>
        }
      />
      <div className="grid g-main" style={{ alignItems: 'start' }}>
        <Card pad={false} title={`${live.length} expenses · ${money(total)}`} right={rows.length > live.length && <label className="check" style={{ fontSize: 12.5 }}><input type="checkbox" checked={showVoid} onChange={(e) => setShowVoid(e.target.checked)} />Show removed</label>}>
          {shown.length === 0 ? <Empty icon={<Ic.Out />} title={`Nothing spent in ${period.label}`}>{canWrite && !period.closed ? 'Add the first expense for this month.' : ''}</Empty> : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Date</th><th>What</th><th className="sm-hide">Fund</th><th className="sm-hide">Category</th><th className="r">Amount</th><th /></tr></thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} style={r.voidedAt ? { opacity: 0.55 } : undefined}>
                      <td className="muted">{date(r.date)}</td>
                      <td><b style={{ fontWeight: 550, textDecoration: r.voidedAt ? 'line-through' : undefined }}>{r.title}</b>{(r.payee || r.voidReason) && <div className="faint" style={{ fontSize: 11.5 }}>{r.voidedAt ? `Removed: ${r.voidReason}` : `Paid to ${r.payee}`}</div>}</td>
                      <td className="sm-hide"><span className="pill brand">{L.fund(r.fund)}</span></td>
                      <td className="muted sm-hide">{CATEGORIES[r.category]}</td>
                      <td className="r money" style={{ fontWeight: 600 }}>{money(r.amount)}</td>
                      <td className="r">{canWrite && !r.voidedAt && !period.closed && <button className="btn btn-ghost btn-sm" title="Remove" onClick={() => setVoiding(r)}><Ic.Trash /></button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <div className="stack">
          <Card title="By category">{byCat.length ? <BarList items={byCat.map(([k, v], i) => ({ label: CATEGORIES[k], amount: v, color: SEQ[i] ?? 'var(--seq-1)' }))} /> : <p className="muted">—</p>}</Card>
          <Card title="By fund" pad={false}>
            <div className="list">
              {byFund.map(([f, v]) => (
                <div key={f}><span style={{ flex: 1 }}>{L.fund(f)}</span><span className="money muted" style={{ fontSize: 12 }}>{money(balances[f] ?? 0)} left</span><b className="money" style={{ minWidth: 90, textAlign: 'right' }}>{money(v)}</b></div>
              ))}
              {!byFund.length && <div className="muted">—</div>}
            </div>
          </Card>
        </div>
      </div>
      <ExpenseBatch open={open} onClose={() => setOpen(false)} balances={balances} funds={funds} />
      <ReasonDialog open={!!voiding} onClose={() => setVoiding(null)} title={`Remove “${voiding?.title}”?`} body={voiding && <>{money(voiding.amount)} goes back into the {L.fund(voiding.fund)} fund. The entry stays visible as removed.</>} confirm="Remove expense" pending={voidA.pending} onConfirm={async (r) => { if (voiding && (await voidA.run(voiding.id, r))) setVoiding(null) }} />
    </>
  )
}

type Draft = { key: number; date: string; title: string; fund: string; category: string; amount: string; payee: string }
const paisa = (v: string) => Math.round(Number(v.replace(/,/g, '') || 0) * 100)
let seq = 0

/** Popup to record several expenses at once — each with its own date, fund and category. */
function ExpenseBatch({ open, onClose, balances, funds }: { open: boolean; onClose: () => void; balances: Record<string, number>; funds: string[] }) {
  const L = useLabels()
  const defFund = funds.includes('SERVICE_CHARGE') ? 'SERVICE_CHARGE' : funds[0] ?? 'GENERAL'
  const blank = (o: Partial<Draft> = {}): Draft => ({ key: ++seq, date: today(), title: '', fund: defFund, category: 'MAINTENANCE', amount: '', payee: '', ...o })
  const [rows, setRows] = useState<Draft[]>(() => [blank()])
  const a = useAction(createExpensesAction, { onDone: () => { setRows([blank()]); onClose() } })
  const set = (key: number, o: Partial<Draft>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...o } : r)))
  const add = (o: Partial<Draft> = {}) => setRows((rs) => {
    const last = rs[rs.length - 1]
    // A quick-fill fills the last row if it is still empty
    if (last && !last.title && !last.amount && Object.keys(o).length) return rs.map((r) => (r.key === last.key ? { ...r, ...o } : r))
    return [...rs, blank({ date: last?.date ?? today(), ...o })]
  })
  const remove = (key: number) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : [blank()]))

  const filled = rows.filter((r) => r.title.trim() || r.amount)
  const ready = filled.length > 0 && filled.every((r) => r.title.trim() && paisa(r.amount) > 0 && r.date)
  const byFund = new Map<string, number>()
  for (const r of filled) byFund.set(r.fund, (byFund.get(r.fund) ?? 0) + paisa(r.amount))
  const total = [...byFund.values()].reduce((x, y) => x + y, 0)
  const save = () => a.run(filled.map((r) => ({ title: r.title.trim(), amount: r.amount, fund: r.fund, category: r.category, date: r.date, payee: r.payee.trim() || undefined })))

  return (
    <Modal open={open} onClose={onClose} label="Record expenses" className="modal-wide">
      <div className="mw-head">
        <div>
          <h3>Record expenses</h3>
          <p className="muted">Add as many as you need — each one is taken out of the fund you pick. All are saved together.</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><Ic.X /></button>
      </div>
      <div className="mw-body">
        <div className="row wrap" style={{ gap: 6, marginBottom: 12 }}>
          <span className="muted" style={{ fontSize: 12 }}>Quick add:</span>
          {PRESETS.filter((p) => funds.includes(p.fund)).map((p) => <button key={p.title} type="button" className="pill neutral" style={{ cursor: 'pointer' }} onClick={() => add({ title: p.title, category: p.category, fund: p.fund })}>{p.title}</button>)}
        </div>
        <div className="tbl-wrap">
          <table className="tbl exp-batch">
            <thead><tr><th style={{ width: 150 }}>Date</th><th>What for</th><th style={{ width: 170 }}>Fund</th><th style={{ width: 160 }} className="sm-hide">Category</th><th style={{ width: 150 }} className="r">Amount</th><th style={{ width: 150 }} className="sm-hide">Paid to</th><th style={{ width: 40 }} /></tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const bad = (r.title.trim() || r.amount) && !(r.title.trim() && paisa(r.amount) > 0)
                return (
                  <tr key={r.key} className={bad ? 'exp-bad' : undefined}>
                    <td><input type="date" className="input sm" value={r.date} max={today()} onChange={(e) => set(r.key, { date: e.target.value })} aria-label={`Row ${i + 1} date`} /></td>
                    <td><input className="input sm" value={r.title} onChange={(e) => set(r.key, { title: e.target.value })} placeholder="e.g. Guard salary" aria-label={`Row ${i + 1} what for`} autoFocus={i === rows.length - 1 && i > 0} /></td>
                    <td>
                      <select className="select input sm" value={r.fund} onChange={(e) => set(r.key, { fund: e.target.value })} aria-label={`Row ${i + 1} fund`}>
                        {funds.map((k) => <option key={k} value={k}>{L.fund(k)}</option>)}
                      </select>
                    </td>
                    <td className="sm-hide">
                      <select className="select input sm" value={r.category} onChange={(e) => set(r.key, { category: e.target.value })} aria-label={`Row ${i + 1} category`}>
                        {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </td>
                    <td><MoneyInput value={r.amount} onChange={(v) => set(r.key, { amount: v })} /></td>
                    <td className="sm-hide"><input className="input sm" value={r.payee} onChange={(e) => set(r.key, { payee: e.target.value })} placeholder="optional" aria-label={`Row ${i + 1} paid to`} /></td>
                    <td className="r"><button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(r.key)} aria-label={`Remove row ${i + 1}`}><Ic.Trash /></button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn-secondary btn-sm mt-8" onClick={() => add()}><Ic.Plus />Add another</button>

        {byFund.size > 0 && (
          <div className="exp-funds mt-16">
            {[...byFund.entries()].map(([k, v]) => {
              const after = (balances[k] ?? 0) - v
              return (
                <div key={k} className={after < 0 ? 'neg' : undefined}>
                  <span>{L.fund(k)}</span>
                  <b className="money">−{money(v)}</b>
                  <small>{after < 0 ? <><Ic.Alert size={11} /> overdrawn: </> : 'left: '}{money(after)}</small>
                </div>
              )
            })}
          </div>
        )}
      </div>
      <div className="drawer-f">
        <span className="muted" style={{ marginRight: 'auto', fontSize: 13 }}>{filled.length} expense{filled.length === 1 ? '' : 's'} · <b className="money" style={{ color: 'var(--ink)' }}>{money(total)}</b></span>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={a.pending || !ready} onClick={save}>{a.pending ? 'Saving…' : `Save ${filled.length > 1 ? `${filled.length} expenses` : 'expense'}`}</button>
      </div>
    </Modal>
  )
}
