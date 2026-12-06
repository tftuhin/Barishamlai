'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Card, Empty, PageHeader } from '@/components/app/kit'
import { Drawer, Field, MoneyInput, Seg, useAction } from '@/components/app/ui'
import { Ic } from '@/components/app/icons'
import { date, money, takaInput } from '@/components/app/format'
import { useLabels } from '@/components/app/modules'
import { adjustAction, payoutRentAction, setOpeningBalanceAction, transferAction } from '../actions'

type Fund = { fund: string; balance: number; month: number }
type Entry = { id: string; fund: string; kind: string; amount: number; at: string; memo: string | null; unit: { id: string; number: string } | null; sourceType: string; sourceId: string }
type Held = { unitId: string; number: string; owner: string | null; held: number }

const KIND: Record<string, [string, string]> = {
  OPENING: ['neutral', 'Opening'], COLLECTION: ['ok', 'Collection'], EXPENSE: ['warn', 'Expense'], PAYOUT: ['info', 'Owner payout'],
  TRANSFER: ['neutral', 'Transfer'], REVERSAL: ['bad', 'Reversal'], ADJUSTMENT: ['neutral', 'Adjustment'],
}
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })

export function FundsClient(p: { canWrite: boolean; fund: string | null; showSetup: boolean; page: number; pages: number; count: number; funds: Fund[]; openings: Record<string, number>; entries: Entry[]; rentHeld: Held[] }) {
  const label = useLabels()
  const [drawer, setDrawer] = useState<null | 'transfer' | 'adjust' | 'opening' | 'payout'>(p.showSetup && p.canWrite ? 'opening' : null)
  const [payUnit, setPayUnit] = useState<Held | null>(null)
  const operating = p.funds.filter((f) => f.fund !== 'RENT')
  const rent = p.funds.find((f) => f.fund === 'RENT')
  const opTotal = operating.reduce((s, f) => s + f.balance, 0)
  const href = (o: Record<string, string | null>) => '?' + new URLSearchParams(Object.entries({ fund: p.fund, page: String(p.page), ...o }).filter(([, v]) => v && v !== '1') as [string, string][]).toString()

  return (
    <>
      <PageHeader
        title="Funds & ledger"
        sub="Every taka in or out is a ledger entry. Balances are simply the sum — nothing is stored separately."
        actions={p.canWrite && (
          <>
            <button className="btn btn-secondary" onClick={() => setDrawer('opening')}><Ic.Coins />Opening balances</button>
            <button className="btn btn-secondary" onClick={() => setDrawer('adjust')}><Ic.Edit />Adjust</button>
            <button className="btn btn-secondary" onClick={() => setDrawer('transfer')}><Ic.Transfer />Transfer</button>
          </>
        )}
      />

      <div className="grid g-4">
        <div className="card kpi hero"><div className="glow" /><div className="lbl"><Ic.Wallet />Operating cash</div><div className="val money">{money(opTotal)}</div><div className="foot">{operating.filter((f) => f.balance < 0).length ? `${operating.filter((f) => f.balance < 0).length} fund(s) overdrawn` : 'All funds positive'}</div></div>
        {operating.filter((f) => f.balance !== 0 || f.fund === 'SERVICE_CHARGE').slice(0, 2).map((f) => (
          <Link key={f.fund} href={href({ fund: f.fund, page: null })} className="card kpi"><div className="lbl">{label.fund(f.fund)}</div><div className={`val money${f.balance < 0 ? ' amt-pos' : ''}`}>{money(f.balance)}</div><div className="foot">{money(f.month, { sign: true })} this month</div></Link>
        ))}
        {rent && <Link href={href({ fund: 'RENT', page: null })} className="card kpi"><div className="lbl"><Ic.Key />Rent held for owners</div><div className="val money">{money(rent.balance)}</div><div className="foot">{p.rentHeld.length} flats awaiting payout</div></Link>}
      </div>

      <div className="grid g-main mt-16" style={{ alignItems: 'start' }}>
        <Card pad={false} title={p.fund ? `${label.fund(p.fund)} ledger` : 'All ledger entries'} sub={`${p.count} entries`}
          right={<select className="select input sm" style={{ width: 180 }} value={p.fund ?? ''} onChange={(e) => { window.location.search = href({ fund: e.target.value || null, page: null }) }} aria-label="Fund">
            <option value="">All funds</option>{p.funds.map((f) => <option key={f.fund} value={f.fund}>{label.fund(f.fund)}</option>)}
          </select>}>
          {p.entries.length === 0 ? <Empty icon={<Ic.Wallet />} title="No entries yet" /> : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Date</th><th>Type</th>{!p.fund && <th>Fund</th>}<th>Details</th><th className="r">Amount</th></tr></thead>
                <tbody>
                  {p.entries.map((e) => {
                    const [tone, kindLabel] = KIND[e.kind] ?? ['neutral', e.kind]
                    return (
                      <tr key={e.id}>
                        <td className="muted">{date(e.at)}</td>
                        <td><span className={`pill ${tone}`}>{kindLabel}</span></td>
                        {!p.fund && <td className="ink2">{label.fund(e.fund)}</td>}
                        <td>
                          {e.unit && <Link href={`/dashboard/flats/${e.unit.id}`} className="flat-chip" style={{ marginRight: 8 }}>{e.unit.number}</Link>}
                          <span className="ink2">{e.memo ?? (e.sourceType === 'PaymentAllocation' ? 'Bill payment' : '')}</span>
                        </td>
                        <td className="r money" style={{ fontWeight: 600, color: e.amount < 0 ? 'var(--bad)' : 'var(--ok)' }}>{money(e.amount, { sign: true })}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {p.pages > 1 && (
            <div className="card-f row between"><span className="muted">Page {p.page} of {p.pages}</span>
              <div className="row" style={{ gap: 6 }}>
                {p.page > 1 && <Link className="btn btn-secondary btn-sm" href={href({ page: String(p.page - 1) })}>Newer</Link>}
                {p.page < p.pages && <Link className="btn btn-secondary btn-sm" href={href({ page: String(p.page + 1) })}>Older</Link>}
              </div>
            </div>
          )}
        </Card>

        <div className="stack">
          <Card title="Balances" pad={false}>
            <div className="list">
              {p.funds.map((f) => (
                <Link key={f.fund} href={href({ fund: f.fund, page: null })} style={p.fund === f.fund ? { background: 'var(--brand-soft)' } : undefined}>
                  <span style={{ flex: 1 }}>{label.fund(f.fund)}</span>
                  <b className={`money${f.balance < 0 ? ' amt-pos' : ''}`}>{money(f.balance)}</b>
                </Link>
              ))}
            </div>
          </Card>
          {rent && <Card title="Rent to pay out" sub="Collected from tenants, owed to flat owners" pad={false}>
            {p.rentHeld.length === 0 ? <Empty icon={<Ic.Check />} title="Nothing held" /> : (
              <div className="list">
                {p.rentHeld.map((h) => (
                  <div key={h.unitId}>
                    <span className="flat-chip">{h.number}</span>
                    <span style={{ flex: 1 }} className="ink2">{h.owner ?? 'Owner'}</span>
                    <b className="money">{money(h.held)}</b>
                    {p.canWrite && <button className="btn btn-secondary btn-sm" onClick={() => { setPayUnit(h); setDrawer('payout') }}>Pay out</button>}
                  </div>
                ))}
              </div>
            )}
          </Card>}
        </div>
      </div>

      <TransferDrawer open={drawer === 'transfer'} onClose={() => setDrawer(null)} funds={p.funds} />
      <AdjustDrawer open={drawer === 'adjust'} onClose={() => setDrawer(null)} funds={p.funds} />
      <OpeningDrawer open={drawer === 'opening'} onClose={() => setDrawer(null)} openings={p.openings} funds={p.funds} />
      <PayoutDrawer key={payUnit?.unitId ?? "none"} open={drawer === 'payout'} onClose={() => setDrawer(null)} held={payUnit} />
    </>
  )
}

function TransferDrawer({ open, onClose, funds }: { open: boolean; onClose: () => void; funds: Fund[] }) {
  const label = useLabels()
  const OPERATING = funds.map((x) => x.fund).filter((k) => k !== 'RENT')
  const [f, setF] = useState({ from: 'SERVICE_CHARGE', to: 'GENERAL', amount: '', memo: '' })
  const a = useAction(transferAction, { onDone: onClose })
  const bal = (k: string) => funds.find((x) => x.fund === k)?.balance ?? 0
  return (
    <Drawer open={open} onClose={onClose} title="Move money between funds" sub="Both sides are recorded. Owners’ rent can’t be moved."
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={a.pending || !f.amount || !f.memo} onClick={() => a.run(f)}>{a.pending ? 'Saving…' : 'Transfer'}</button></>}>
      <div className="form-grid">
        <Field label="From"><select className="select" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}>{OPERATING.map((k) => <option key={k} value={k}>{label.fund(k)} ({money(bal(k))})</option>)}</select></Field>
        <Field label="To"><select className="select" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })}>{OPERATING.map((k) => <option key={k} value={k}>{label.fund(k)} ({money(bal(k))})</option>)}</select></Field>
        <Field label="Amount" className="full"><MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field>
        <Field label="Why" className="full"><input className="input" value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} placeholder="e.g. Cover water fund shortfall (committee decision 12 Nov)" /></Field>
      </div>
    </Drawer>
  )
}

function AdjustDrawer({ open, onClose, funds }: { open: boolean; onClose: () => void; funds: Fund[] }) {
  const label = useLabels()
  const [f, setF] = useState({ fund: 'SERVICE_CHARGE', amount: '', direction: 'out' as 'in' | 'out', reason: '' })
  const a = useAction(adjustAction, { onDone: onClose })
  return (
    <Drawer open={open} onClose={onClose} title="Adjust a fund" sub="For bank charges, cash-count differences and other corrections. Always explain why."
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={a.pending || !f.amount || f.reason.trim().length < 5} onClick={() => a.run(f)}>{a.pending ? 'Saving…' : 'Record adjustment'}</button></>}>
      <div className="stack" style={{ gap: 16 }}>
        <Field label="Fund"><select className="select" value={f.fund} onChange={(e) => setF({ ...f, fund: e.target.value })}>{funds.map((x) => <option key={x.fund} value={x.fund}>{label.fund(x.fund)} ({money(x.balance)})</option>)}</select></Field>
        <Field label="Direction"><Seg value={f.direction} onChange={(v) => setF({ ...f, direction: v })} options={[{ value: 'out', label: 'Money out (−)' }, { value: 'in', label: 'Money in (+)' }]} /></Field>
        <Field label="Amount"><MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field>
        <Field label="Reason"><textarea className="textarea" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. Bank service charge, October statement" /></Field>
      </div>
    </Drawer>
  )
}

function OpeningDrawer({ open, onClose, openings, funds }: { open: boolean; onClose: () => void; openings: Record<string, number>; funds: Fund[] }) {
  const label = useLabels()
  const OPERATING = funds.map((x) => x.fund).filter((k) => k !== 'RENT')
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(OPERATING.map((k) => [k, takaInput(openings[k] ?? null)])))
  const [day, setDay] = useState(today())
  const a = useAction(setOpeningBalanceAction)
  const save = async () => {
    for (const [fund, amount] of Object.entries(vals)) {
      if (amount.trim() === '' || Math.round(Number(amount.replace(/,/g, '')) * 100) === (openings[fund] ?? 0)) continue
      if (!(await a.run({ fund, amount, date: day }))) return
    }
    onClose()
  }
  return (
    <Drawer open={open} onClose={onClose} title="Opening balances" sub="Cash each fund held when you started using Bari Shamlai. Can be changed until money starts moving."
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={a.pending} onClick={save}>{a.pending ? 'Saving…' : 'Save balances'}</button></>}>
      <div className="stack" style={{ gap: 14 }}>
        <Field label="As of"><input type="date" className="input" value={day} max={today()} onChange={(e) => setDay(e.target.value)} /></Field>
        {OPERATING.map((k) => (
          <Field key={k} label={label.fund(k)} hint={k === 'GENERAL' ? 'reserve / misc.' : undefined}><MoneyInput value={vals[k]} onChange={(v) => setVals({ ...vals, [k]: v })} /></Field>
        ))}
        <p className="muted" style={{ fontSize: 12.5 }}>Money already owed by individual flats goes on each flat’s page as an opening due, not here.</p>
      </div>
    </Drawer>
  )
}

function PayoutDrawer({ open, onClose, held }: { open: boolean; onClose: () => void; held: Held | null }) {
  const [f, setF] = useState({ amount: '', date: today(), method: 'Bank transfer', note: '' })
  const a = useAction(payoutRentAction, { onDone: onClose })
  const amount = f.amount || (held ? takaInput(held.held) : '')
  return (
    <Drawer open={open} onClose={onClose} title={`Pay rent to owner of ${held?.number ?? ''}`} sub={held ? `${money(held.held)} collected and held for ${held.owner ?? 'the owner'}` : ''}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={a.pending || !held} onClick={() => held && a.run({ unitId: held.unitId, amount, date: f.date, method: f.method, note: f.note })}>{a.pending ? 'Saving…' : 'Record payout'}</button></>}>
      <div className="form-grid">
        <Field label="Amount" className="full"><MoneyInput value={amount} onChange={(v) => setF({ ...f, amount: v })} /></Field>
        <Field label="Date"><input type="date" className="input" value={f.date} max={today()} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="How"><select className="select" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{['Bank transfer', 'Cash', 'bKash', 'Cheque'].map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Note" hint="optional" className="full"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Cheque #004512" /></Field>
      </div>
    </Drawer>
  )
}
