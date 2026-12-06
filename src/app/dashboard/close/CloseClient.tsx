'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Card, Empty, Meter, PageHeader } from '@/components/app/kit'
import { Field, MoneyInput, ReasonDialog, useAction } from '@/components/app/ui'
import { Ic } from '@/components/app/icons'
import { money, pct, takaInput } from '@/components/app/format'
import { MODE_LABEL } from '@/components/app/modules'
import { closePeriodAction, issueBillsAction, reopenPeriodAction, saveUsageAction, setModuleTotalAction } from '../actions'

type Charge = { unitId: string; unit: string; type: string; amountPaisa: number; basis: string; usageUnits?: number }
type Issue = { unitId: string | null; unit: string | null; type: string; message: string }
type Billed = { id: string; type: string; unit: string; amount: number; paid: number; status: string }
export interface ModuleState {
  code: string; name: string; mode: 'RENT' | 'FIXED' | 'METERED' | 'SPLIT'; unitLabel: string | null; unitPrice: number
  issued: boolean; billCount: number; billTotal: number; previewCount: number; previewTotal: number; issues: string[]
  total: number | null
  rows: { unitId: string; number: string; occupied: boolean; units: number | null; amount: number | null; billed: boolean }[]
}

interface Props {
  canWrite: boolean
  period: { key: string; label: string; prev: string; next: string | null; isCurrent: boolean }
  status: 'OPEN' | 'CLOSING' | 'CLOSED'
  modules: ModuleState[]
  collectedByDate: { type: string; label: string; amount: number }[]
  preview: Charge[]
  issues: Issue[]
  billed: Billed[]
  checklist: { status: string; canClose: boolean; items: { key: string; ok: boolean; blocking: boolean; text: string }[] }
  totals: { billed: number; collected: number; outstanding: number; rate: number | null; spent: number }
  closedCount: number
  occupied: number
}

const TYPE_ICON: Record<string, keyof typeof Ic> = { RENT: 'Key', SERVICE_CHARGE: 'Building', WATER: 'Drop', GAS: 'Flame', GARBAGE: 'Trash', COMMUNITY_SECURITY: 'Shield' }
const isManual = (m: ModuleState) => m.mode === 'METERED' || m.mode === 'SPLIT'

export function CloseClient(p: Props) {
  const closed = p.status === 'CLOSED'
  const pending = p.modules.filter((m) => !m.issued)
  const manual = p.modules.filter(isManual)
  const manualPending = manual.filter((m) => !m.issued)
  const steps = [
    ...(manual.length ? [{ key: 'inputs', label: 'Usage & bills', sub: manual.map((m) => m.name).join(', '), done: manualPending.every((m) => m.issues.length === 0) }] : []),
    { key: 'issue', label: 'Issue bills', sub: `${p.modules.length - pending.length}/${p.modules.length} types issued`, done: pending.length === 0 },
    { key: 'collect', label: 'Collect', sub: `${pct(p.totals.rate)} collected`, done: p.totals.outstanding === 0 && p.totals.billed > 0 },
    { key: 'close', label: 'Close & lock', sub: closed ? 'Locked' : 'Freeze the books', done: closed },
  ]
  const firstOpen = steps.find((s) => !s.done)?.key ?? 'close'
  const [step, setStep] = useState<string>(firstOpen)

  return (
    <>
      <PageHeader
        title={<span className="row" style={{ gap: 12 }}>Run the month {closed && <span className="pill neutral"><Ic.Lock />Closed</span>}</span>}
        sub="Fixed bills go out automatically on the 1st. Enter usage for variable bills, issue them, follow collection, then close the month."
        actions={
          <div className="row" style={{ gap: 6 }}>
            <Link className="btn btn-secondary btn-sm" href={`/dashboard/close?p=${p.period.prev}`} aria-label="Previous month"><Ic.Chevron style={{ transform: 'rotate(180deg)' }} /></Link>
            <span className="btn btn-secondary btn-sm" style={{ minWidth: 140, pointerEvents: 'none' }}><Ic.Calendar />{p.period.label}</span>
            <Link className="btn btn-secondary btn-sm" href={p.period.next ? `/dashboard/close?p=${p.period.next}` : '#'} aria-disabled={!p.period.next} style={!p.period.next ? { opacity: 0.4, pointerEvents: 'none' } : undefined} aria-label="Next month"><Ic.Chevron /></Link>
          </div>
        }
      />

      <div className="card" style={{ overflow: 'hidden' }}>
        <div className="steps" role="tablist">
          {steps.map((s, i) => (
            <button key={s.key} role="tab" aria-selected={step === s.key} className={`st${s.done ? ' done' : ''}${step === s.key ? ' on' : ''}`} onClick={() => setStep(s.key)} style={{ textAlign: 'left' }}>
              <span className="n">{s.done ? <Ic.Check size={13} /> : i + 1}</span>
              <span>{s.label}<small>{s.sub}</small></span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-16">
        {step === 'inputs' && <Inputs {...p} onNext={() => setStep('issue')} />}
        {step === 'issue' && <Issue {...p} />}
        {step === 'collect' && <Collect {...p} />}
        {step === 'close' && <Close {...p} />}
      </div>
    </>
  )
}

function Inputs(p: Props & { onNext: () => void }) {
  const manual = p.modules.filter(isManual)
  return (
    <div className="stack" style={{ gap: 16 }}>
      {manual.map((m) => m.mode === 'SPLIT'
        ? <SplitInput key={m.code} m={m} p={p} />
        : <MeteredInput key={m.code} m={m} p={p} />)}
      <div className="row">
        <button className="btn btn-secondary" onClick={p.onNext}>Continue to issue <Ic.Arrow /></button>
      </div>
    </div>
  )
}

function SplitInput({ m, p }: { m: ModuleState; p: Props }) {
  const locked = p.status === 'CLOSED' || !p.canWrite || m.issued
  const [total, setTotal] = useState(takaInput(m.total))
  const a = useAction(setModuleTotalAction)
  const perFlat = total && p.occupied ? Math.floor(Math.round(Number(total.replace(/,/g, '')) * 100) / p.occupied) : 0
  const Icon = Ic[TYPE_ICON[m.code] ?? 'Receipt']
  return (
    <Card title={`${m.name} — total bill`} sub={m.issued ? `${m.name} bills are issued for this month (${m.billCount} flats, ${money(m.billTotal)})` : `Split equally across ${p.occupied} occupied flats`} right={<Icon className="faint" />}>
      <form className="stack" style={{ gap: 12, maxWidth: 420 }} onSubmit={(e) => { e.preventDefault(); a.run(p.period.key, m.code, total) }}>
        <Field label={`This month’s total ${m.name.toLowerCase()} bill`}><MoneyInput value={total} onChange={setTotal} disabled={locked} /></Field>
        {perFlat > 0 && <p className="muted" style={{ fontSize: 12.5 }}>≈ {money(perFlat)} per flat. Leftover paisa go one each to the first flats, so the split always adds up exactly.</p>}
        {!locked && <div><button className="btn btn-primary" disabled={a.pending}>{a.pending ? 'Saving…' : 'Save total'}</button></div>}
      </form>
    </Card>
  )
}

function MeteredInput({ m, p }: { m: ModuleState; p: Props }) {
  const locked = p.status === 'CLOSED' || !p.canWrite || m.issued
  const [vals, setVals] = useState<Record<string, { units: string; amount: string }>>(() =>
    Object.fromEntries(m.rows.map((r) => [r.unitId, { units: r.units == null ? '' : String(r.units), amount: r.amount == null ? '' : takaInput(r.amount) }])))
  const a = useAction(saveUsageAction)
  const unit = m.unitLabel || 'units'
  const calc = (u: string) => (u.trim() && m.unitPrice > 0 ? Math.round(Number(u) * m.unitPrice) : null)
  const entered = m.rows.filter((r) => vals[r.unitId]?.units.trim() || vals[r.unitId]?.amount.trim()).length
  const totalAmt = m.rows.reduce((s, r) => {
    const v = vals[r.unitId]
    const amt = v?.amount.trim() ? Math.round(Number(v.amount.replace(/,/g, '')) * 100) : calc(v?.units ?? '')
    return s + (amt ?? 0)
  }, 0)
  const Icon = Ic[TYPE_ICON[m.code] ?? 'Receipt']
  return (
    <Card
      title={`${m.name} — units used`}
      sub={m.issued ? `${m.name} bills are issued for this month (${m.billCount} flats, ${money(m.billTotal)})` : m.unitPrice > 0 ? `${money(m.unitPrice)} per ${unit}. Enter each flat’s ${unit}; type an amount only to override.` : `No unit price set — enter each flat’s ${unit} and its bill amount.`}
      pad={false} right={<Icon className="faint" />}
    >
      <div className="tbl-wrap" style={{ maxHeight: 480, overflowY: 'auto' }}>
        <table className="tbl">
          <thead><tr><th>Flat</th><th className="r">{unit} used</th><th className="r">Bill amount</th></tr></thead>
          <tbody>
            {m.rows.map((r) => {
              const v = vals[r.unitId] ?? { units: '', amount: '' }
              const auto = calc(v.units)
              return (
                <tr key={r.unitId} style={!r.occupied ? { opacity: 0.7 } : undefined}>
                  <td><span className="flat-chip">{r.number}</span>{!r.occupied && <span className="faint" style={{ fontSize: 11.5, marginLeft: 6 }}>vacant · optional</span>}</td>
                  <td className="r" style={{ width: 150 }}>
                    <input className="input sm money" inputMode="decimal" placeholder="0" disabled={locked} value={v.units} onChange={(e) => setVals({ ...vals, [r.unitId]: { ...v, units: e.target.value.replace(/[^\d.]/g, '') } })} aria-label={`${unit} used by ${r.number}`} />
                  </td>
                  <td className="r" style={{ width: 170 }}>
                    <input className="input sm money" inputMode="decimal" disabled={locked} value={v.amount} placeholder={auto != null ? takaInput(auto) : m.unitPrice > 0 ? '' : 'amount'} onChange={(e) => setVals({ ...vals, [r.unitId]: { ...v, amount: e.target.value.replace(/[^\d.]/g, '') } })} aria-label={`Bill amount for ${r.number}`} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="card-f row between wrap" style={{ gap: 10 }}>
        <span className="muted">{entered} of {m.rows.length} entered · total {money(totalAmt)}</span>
        {!locked && <button className="btn btn-primary" disabled={a.pending} onClick={() => a.run(p.period.key, m.code, Object.entries(vals).map(([unitId, v]) => ({ unitId, units: v.units, amount: v.amount })))}>{a.pending ? 'Saving…' : 'Save'}</button>}
      </div>
      {m.issues.length > 0 && !m.issued && <div style={{ padding: '0 18px 14px' }}><p className="pill warn" style={{ height: 'auto', padding: '8px 12px' }}><Ic.Alert />{m.issues[0]}{m.issues.length > 1 ? ` (+${m.issues.length - 1} more)` : ''}</p></div>}
    </Card>
  )
}

function Issue(p: Props) {
  const pending = p.modules.filter((m) => !m.issued).map((m) => m.code)
  const [sel, setSel] = useState<string[]>(pending.filter((t) => !p.issues.some((i) => i.type === t)))
  const [open, setOpen] = useState<string | null>(null)
  const issue = useAction(issueBillsAction)
  const byType = useMemo(() => {
    const m = new Map<string, Charge[]>()
    for (const c of p.preview) m.set(c.type, [...(m.get(c.type) ?? []), c])
    return m
  }, [p.preview])
  const selTotal = sel.reduce((s, t) => s + (byType.get(t) ?? []).reduce((x, c) => x + c.amountPaisa, 0), 0)
  const selCount = sel.reduce((s, t) => s + (byType.get(t)?.length ?? 0), 0)
  const locked = p.status === 'CLOSED' || !p.canWrite

  return (
    <div className="grid g-main" style={{ alignItems: 'start' }}>
      <Card title="Bills for this month" sub="Exactly what will be issued — nothing is saved until you click Issue." pad={false}>
        <div className="list">
          {p.modules.map((mod) => {
            const t = mod.code
            const Icon = Ic[TYPE_ICON[t] ?? 'Receipt']
            const done = mod.issued
            const rows = done ? p.billed.filter((b) => b.type === t).map((b) => ({ unit: b.unit, amountPaisa: b.amount, basis: b.status })) : byType.get(t) ?? []
            const issues = p.issues.filter((i) => i.type === t)
            const total = rows.reduce((s, r) => s + r.amountPaisa, 0)
            const blocked = !done && issues.length > 0
            return (
              <div key={t} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 0, padding: 0 }}>
                <div className="row" style={{ padding: '13px 18px', gap: 12 }}>
                  {!done && !locked ? (
                    <input type="checkbox" className="check" style={{ accentColor: 'var(--brand)', width: 16, height: 16 }} disabled={blocked} checked={sel.includes(t)} onChange={(e) => setSel(e.target.checked ? [...sel, t] : sel.filter((x) => x !== t))} aria-label={`Issue ${mod.name}`} />
                  ) : <span style={{ width: 16 }} />}
                  <span className="alert-ico" style={{ background: 'var(--brand-soft)', color: 'var(--brand-ink)' }}><Icon /></span>
                  <span style={{ flex: 1 }}>
                    <b style={{ fontWeight: 600 }}>{mod.name}</b>
                    <span className="muted" style={{ fontSize: 12.5, display: 'block' }}>{MODE_LABEL[mod.mode]}{!isManual(mod) && !done ? ' · issued automatically on the 1st' : ''}</span>
                    <span className="muted" style={{ fontSize: 12.5, display: 'block' }}>{done ? `${rows.length} bills issued` : blocked ? issues[0].message + (issues.length > 1 ? ` (+${issues.length - 1} more)` : '') : `${rows.length} flats`}</span>
                  </span>
                  {done ? <span className="pill ok"><Ic.Check />Issued</span> : blocked ? <span className="pill warn"><Ic.Alert />Needs input</span> : null}
                  <b className="money" style={{ minWidth: 100, textAlign: 'right' }}>{money(total)}</b>
                  <button className="btn btn-ghost btn-sm" onClick={() => setOpen(open === t ? null : t)} aria-expanded={open === t} aria-label="Show flats"><Ic.ChevronDown style={{ transform: open === t ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} /></button>
                </div>
                {open === t && (
                  <div style={{ background: 'var(--surface-2)', borderTop: '1px solid var(--line)', maxHeight: 320, overflowY: 'auto' }}>
                    <table className="tbl">
                      <tbody>
                        {issues.map((i, k) => <tr key={`i${k}`}><td>{i.unit ? <span className="flat-chip">{i.unit}</span> : '—'}</td><td colSpan={2} className="amt-pos">{i.message}</td></tr>)}
                        {rows.map((r, k) => <tr key={k}><td><span className="flat-chip">{r.unit}</span></td><td className="muted">{r.basis}</td><td className="r money">{money(r.amountPaisa)}</td></tr>)}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Card>

      <Card title="Issue">
        {pending.length === 0 ? (
          <Empty icon={<Ic.Check />} title="Everything is issued">All {p.modules.length} bill types are out for {p.period.label}.</Empty>
        ) : (
          <div className="stack" style={{ gap: 14 }}>
            <div className="row between"><span className="muted">Selected</span><b>{selCount} bills</b></div>
            <div className="row between"><span className="muted">Total</span><b className="money" style={{ fontSize: 20 }}>{money(selTotal)}</b></div>
            <p className="muted" style={{ fontSize: 12.5 }}>Advances already paid by a flat settle its new bills automatically. Issuing twice is impossible — each flat gets one bill per type per month.</p>
            {!locked && <button className="btn btn-primary btn-lg" disabled={!sel.length || issue.pending} onClick={() => issue.run(p.period.key, sel)}>{issue.pending ? 'Issuing…' : <>Issue {selCount} bills <Ic.Arrow /></>}</button>}
            {p.issues.length > 0 && <p className="muted" style={{ fontSize: 12.5 }}><Ic.Info size={13} style={{ verticalAlign: -2 }} /> Types that need input are on the Usage &amp; bills step.</p>}
          </div>
        )}
      </Card>
    </div>
  )
}

function Collect(p: Props) {
  const byType = p.modules.map((m) => {
    const rows = p.billed.filter((b) => b.type === m.code)
    const billed = rows.reduce((s, r) => s + r.amount, 0), paid = rows.reduce((s, r) => s + r.paid, 0)
    return { t: m.code, name: m.name, billed, paid, open: rows.filter((r) => r.status !== 'PAID').length, received: p.collectedByDate.find((c) => c.type === m.code)?.amount ?? 0 }
  })
  const receivedTotal = p.collectedByDate.reduce((s, c) => s + c.amount, 0)
  return (
    <div className="grid g-main" style={{ alignItems: 'start' }}>
      <Card title="Collection by bill type" sub={p.period.label} pad={false} right={<Link href={`/dashboard/receivables?p=${p.period.key}`} className="btn btn-secondary btn-sm">Unpaid bills</Link>}>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Type</th><th className="r">Billed</th><th className="r">Paid of these bills</th><th style={{ width: 160 }} className="sm-hide">Rate</th><th className="r sm-hide">Unpaid</th><th className="r">Received this month</th></tr></thead>
          <tbody>
            {byType.map((r) => (
              <tr key={r.t}>
                <td><Link className="link" href={`/dashboard/receivables?t=${r.t}`}>{r.name}</Link></td><td className="r money">{money(r.billed)}</td><td className="r money">{money(r.paid)}</td>
                <td className="sm-hide"><div className="row" style={{ gap: 8 }}><div style={{ flex: 1 }}><Meter value={r.billed ? r.paid / r.billed : null} /></div><span className="num" style={{ fontSize: 12, width: 36 }}>{pct(r.billed ? r.paid / r.billed : null)}</span></div></td>
                <td className="r sm-hide">{r.open ? <span className="pill warn">{r.open} flats</span> : <span className="pill ok"><Ic.Check />Done</span>}</td>
                <td className="r money" style={{ fontWeight: 600 }}>{money(r.received)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td className="r money">{money(p.totals.billed)}</td><td className="r money">{money(p.totals.collected)}</td><td className="sm-hide">{pct(p.totals.rate)}</td><td className="r money sm-hide">{money(p.totals.outstanding)}</td><td className="r money">{money(receivedTotal)}</td></tr></tfoot>
        </table></div>
      </Card>
      <Card title="Next">
        <div className="stack" style={{ gap: 10 }}>
          <Link href="/dashboard/receivables?pay=1" className="btn btn-primary"><Ic.Plus />Record a payment</Link>
          <Link href="/dashboard/expenses?new=1" className="btn btn-secondary"><Ic.Out />Log an expense</Link>
          <p className="muted" style={{ fontSize: 12.5 }}>“Received this month” counts money by the date it was received, whatever month the bill was for. Unpaid bills don’t block closing — they carry forward as dues.</p>
        </div>
      </Card>
    </div>
  )
}

function Close(p: Props) {
  const closeA = useAction(closePeriodAction)
  const reopenA = useAction(reopenPeriodAction)
  const [notes, setNotes] = useState('')
  const [reopen, setReopen] = useState(false)
  const closed = p.status === 'CLOSED'
  return (
    <div className="grid g-main" style={{ alignItems: 'start' }}>
      <Card title={closed ? `${p.period.label} is closed` : `Close ${p.period.label}`} sub={closed ? 'Nothing can be billed, paid, spent or changed in this month until it is reopened.' : 'Closing freezes this month’s report and locks it against changes.'}>
        <div className="stack" style={{ gap: 10 }}>
          {p.checklist.items.map((i) => (
            <div key={i.key} className="row">
              <span className="alert-ico" style={i.ok ? { background: 'var(--ok-bg)', color: 'var(--ok)' } : i.blocking ? undefined : { background: 'var(--warn-bg)', color: 'var(--warn)' }} data-level={i.blocking && !i.ok ? 'high' : ''}>
                {i.ok ? <Ic.Check /> : <Ic.Alert style={i.blocking ? { color: 'var(--bad)' } : undefined} />}
              </span>
              <span style={{ flex: 1, textTransform: 'none' }}>{i.text.charAt(0).toUpperCase() + i.text.slice(1)}</span>
              {!i.ok && <span className={`pill ${i.blocking ? 'bad' : 'warn'}`}>{i.blocking ? 'Required' : 'Optional'}</span>}
            </div>
          ))}
        </div>
        {!closed && p.canWrite && (
          <div className="stack mt-16" style={{ gap: 12 }}>
            <Field label="Note for the committee" hint="optional, shown on the report"><textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Lift repair paid from service charge fund" /></Field>
            <div><button className="btn btn-primary btn-lg" disabled={!p.checklist.canClose || closeA.pending} onClick={() => closeA.run(p.period.key, notes)}><Ic.Lock />{closeA.pending ? 'Closing…' : `Close ${p.period.label}`}</button></div>
          </div>
        )}
        {closed && p.canWrite && (
          <div className="row mt-16" style={{ gap: 8 }}>
            <Link className="btn btn-secondary" href={`/dashboard/reports?p=${p.period.key}`}><Ic.Doc />View report</Link>
            <button className="btn btn-ghost" onClick={() => setReopen(true)}><Ic.Unlock />Reopen</button>
          </div>
        )}
      </Card>
      <Card title="Month in numbers">
        <div className="stack" style={{ gap: 10 }}>
          <div className="row between"><span className="muted">Billed</span><b className="money">{money(p.totals.billed)}</b></div>
          <div className="row between"><span className="muted">Collected</span><b className="money">{money(p.totals.collected)}</b></div>
          <div className="row between"><span className="muted">Still unpaid</span><b className="money">{money(p.totals.outstanding)}</b></div>
          <div className="row between"><span className="muted">Spent</span><b className="money">{money(p.totals.spent)}</b></div>
          <Link className="link mt-8" href={`/dashboard/reports?p=${p.period.key}`}>Full report →</Link>
        </div>
      </Card>
      <ReasonDialog open={reopen} onClose={() => setReopen(false)} title={`Reopen ${p.period.label}?`} body="Reopening unlocks the month so it can be corrected. The frozen report is kept until you close again." confirm="Reopen month" danger={false} pending={reopenA.pending} onConfirm={async (r) => { if (await reopenA.run(p.period.key, r)) setReopen(false) }} />
    </div>
  )
}
