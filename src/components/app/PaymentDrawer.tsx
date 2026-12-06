'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Drawer, Field, MoneyInput, Seg, useAction } from './ui'
import { Ic } from './icons'
import { date, money } from './format'
import { useActiveModules, useLabels } from './modules'
import { recordPaymentAction } from '@/app/dashboard/actions'

export interface PayFlat { id: string; number: string; who: string | null }
export interface PayBill { id: string; unitId: string; type: string; kind: string; periodLabel: string; outstanding: number; dueDate: string | Date; year: number; month: number }

const fifo = (a: PayBill, b: PayBill) => (a.kind === 'OPENING' ? 0 : 1) - (b.kind === 'OPENING' ? 0 : 1) || a.year - b.year || a.month - b.month || +new Date(a.dueDate) - +new Date(b.dueDate)
const toPaisa = (s: string) => { const v = Number(s.replace(/,/g, '')); return Number.isFinite(v) ? Math.round(v * 100) : 0 }
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })

/**
 * Records money received for ONE bill type (one tab per type). The payment only settles that type's
 * bills, oldest first; anything extra stays as an advance for that same type.
 */
export function PaymentDrawer({ open, onClose, flats, bills, unitId: initialUnit, billType: initialType }: { open: boolean; onClose: () => void; flats: PayFlat[]; bills: PayBill[]; unitId?: string | null; billType?: string | null }) {
  const modules = useActiveModules()
  const label = useLabels()
  // Tabs: every active type, plus any type the flats still owe on (e.g. a type turned off later)
  const tabs = useMemo(() => {
    const codes = modules.map((m) => m.code)
    for (const b of bills) if (!codes.includes(b.type)) codes.push(b.type)
    return codes
  }, [modules, bills])
  const firstType = () => (initialType && tabs.includes(initialType) ? initialType : tabs[0] ?? '')
  const [billType, setBillType] = useState(firstType)
  const [unitId, setUnitId] = useState(initialUnit ?? '')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('CASH')
  const [day, setDay] = useState(today())
  const [reference, setReference] = useState('')
  const [payer, setPayer] = useState('')
  const [mode, setMode] = useState<'auto' | 'pick'>('auto')
  const [picked, setPicked] = useState<string[]>([])
  const [done, setDone] = useState<{ receiptNo: number; paymentId: string } | null>(null)

  const unitBills = useMemo(() => bills.filter((b) => b.unitId === unitId && b.type === billType).sort(fifo), [bills, unitId, billType])
  const due = unitBills.reduce((s, b) => s + b.outstanding, 0)
  const dueByType = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of bills) if (b.unitId === unitId) m.set(b.type, (m.get(b.type) ?? 0) + b.outstanding)
    return m
  }, [bills, unitId])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) { setUnitId(initialUnit ?? ''); setBillType(firstType()); setDone(null); setDay(today()); setReference(''); setPayer(''); setMode('auto'); setPicked([]) } }, [open, initialUnit, initialType])
  useEffect(() => { setAmount(due ? (due / 100).toFixed(due % 100 ? 2 : 0) : ''); setPicked([]) }, [unitId, due, billType])

  const pay = toPaisa(amount)
  const plan = useMemo(() => {
    let left = pay
    const pool = mode === 'pick' ? unitBills.filter((b) => picked.includes(b.id)) : unitBills
    const rows = pool.map((b) => { const take = Math.max(0, Math.min(left, b.outstanding)); left -= take; return { b, take } }).filter((r) => r.take > 0)
    return { rows, credit: left }
  }, [pay, unitBills, mode, picked])

  const action = useAction(recordPaymentAction, { onDone: (d) => d && setDone(d as { receiptNo: number; paymentId: string }) })
  const flat = flats.find((f) => f.id === unitId)
  const submit = () => action.run({ unitId, billType, amount, method, date: day, reference, payerName: payer, billIds: mode === 'pick' ? picked : undefined })
  const typeName = billType ? label.type(billType) : ''

  return (
    <Drawer
      open={open} onClose={onClose}
      title={done ? 'Payment recorded' : `Record ${typeName ? typeName.toLowerCase() : 'a'} payment`}
      sub={done ? `Receipt #${done.receiptNo}` : `Pays only ${typeName.toLowerCase() || 'this type of'} bills, oldest first. Anything extra is kept as a ${typeName.toLowerCase()} advance.`}
      footer={done ? (
        <>
          <button className="btn btn-secondary" onClick={() => { setDone(null); setUnitId('') }}>Record another</button>
          <Link className="btn btn-primary" href={`/dashboard/payments/${done.paymentId}`} onClick={onClose}><Ic.Print />View receipt</Link>
        </>
      ) : (
        <>
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!unitId || !billType || pay <= 0 || action.pending || (mode === 'pick' && !picked.length)} onClick={submit}>{action.pending ? 'Saving…' : <>Save payment {pay > 0 && money(pay)}</>}</button>
        </>
      )}
    >
      {done ? (
        <div className="empty" style={{ paddingTop: 30 }}>
          <span className="alert-ico" style={{ width: 52, height: 52, borderRadius: 16, margin: '0 auto 14px', background: 'var(--ok-bg)', color: 'var(--ok)' }}><Ic.Check size={26} /></span>
          <h4>{money(pay)} {typeName.toLowerCase()} received from flat {flat?.number}</h4>
          <p>Receipt #{done.receiptNo} is ready to print or share.</p>
        </div>
      ) : (
        <div className="stack" style={{ gap: 16 }}>
          <div className="pay-tabs" role="tablist" aria-label="Bill type">
            {tabs.map((c) => {
              const owed = unitId ? dueByType.get(c) ?? 0 : 0
              return (
                <button key={c} type="button" role="tab" aria-selected={billType === c} className={`pay-tab${billType === c ? ' on' : ''}`} onClick={() => setBillType(c)}>
                  {label.type(c)}{owed > 0 && <span className="pay-tab-due">{money(owed, { compact: true })}</span>}
                </button>
              )
            })}
          </div>
          <Field label="Flat">
            <select className="select" value={unitId} onChange={(e) => setUnitId(e.target.value)} autoFocus={!initialUnit}>
              <option value="">Choose a flat…</option>
              {flats.map((f) => <option key={f.id} value={f.id}>{f.number}{f.who ? ` — ${f.who}` : ''}</option>)}
            </select>
          </Field>
          {unitId && (
            <div className="card" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
              <div className="row between" style={{ padding: '12px 14px' }}>
                <span className="muted">Flat {flat?.number} owes for {typeName.toLowerCase()}</span>
                <b className="money" style={{ fontSize: 17 }}>{money(due)}</b>
              </div>
            </div>
          )}
          <div className="form-grid">
            <Field label="Amount received"><MoneyInput value={amount} onChange={setAmount} /></Field>
            <Field label="Date"><input type="date" className="input" value={day} max={today()} onChange={(e) => setDay(e.target.value)} /></Field>
          </div>
          <Field label="Paid by">
            <Seg value={method} onChange={setMethod} options={[{ value: 'CASH', label: 'Cash' }, { value: 'BKASH', label: 'bKash' }, { value: 'NAGAD', label: 'Nagad' }, { value: 'BANK_TRANSFER', label: 'Bank' }, { value: 'CARD', label: 'Card' }]} />
          </Field>
          <div className="form-grid">
            {method !== 'CASH' && <Field label="Transaction ID" hint="optional"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder={method === 'BKASH' ? 'e.g. 9F7A2KQ1' : ''} /></Field>}
            <Field label="Paid by (name)" hint="optional" className={method === 'CASH' ? 'full' : ''}><input className="input" value={payer} onChange={(e) => setPayer(e.target.value)} placeholder={flat?.who ?? ''} /></Field>
          </div>

          {unitId && unitBills.length > 0 && (
            <div>
              <div className="row between" style={{ marginBottom: 8 }}>
                <b style={{ fontSize: 13 }}>How it’s applied</b>
                <Seg value={mode} onChange={setMode} options={[{ value: 'auto', label: 'Oldest first' }, { value: 'pick', label: 'Choose bills' }]} />
              </div>
              <div className="card" style={{ boxShadow: 'none' }}>
                <div className="tbl-wrap"><table className="tbl">
                  <tbody>
                    {unitBills.map((b) => {
                      const take = plan.rows.find((r) => r.b.id === b.id)?.take ?? 0
                      return (
                        <tr key={b.id}>
                          {mode === 'pick' && <td style={{ width: 30 }}><input type="checkbox" style={{ accentColor: 'var(--brand)' }} checked={picked.includes(b.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, b.id] : picked.filter((x) => x !== b.id))} aria-label={`Pay ${b.periodLabel}`} /></td>}
                          <td>{label.type(b.type)} <span className="muted">· {b.kind === 'OPENING' ? 'Opening' : b.periodLabel}</span><div className="faint" style={{ fontSize: 11.5 }}>due {date(b.dueDate)}</div></td>
                          <td className="r money muted">{money(b.outstanding)}</td>
                          <td className="r money" style={{ width: 110, fontWeight: 600, color: take ? 'var(--ok)' : 'var(--faint)' }}>{take ? (take === b.outstanding ? <><Ic.Check size={12} /> {money(take)}</> : money(take)) : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                  {plan.credit > 0 && <tfoot><tr><td colSpan={mode === 'pick' ? 3 : 2}>Kept as advance for future {typeName.toLowerCase()} bills</td><td className="r money">{money(plan.credit)}</td></tr></tfoot>}
                </table></div>
              </div>
            </div>
          )}
          {unitId && unitBills.length === 0 && pay > 0 && <p className="pill info" style={{ height: 'auto', padding: '8px 12px' }}><Ic.Info />No open {typeName.toLowerCase()} bills — the full amount is kept as a {typeName.toLowerCase()} advance.</p>}
          {action.error && <p className="err">{action.error}</p>}
        </div>
      )}
    </Drawer>
  )
}
