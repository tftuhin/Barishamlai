import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { hiddenTypes } from '@/server/modules'
import { collectionRate } from '@/server/domain/receivables'
import { periodReport, periodsList } from '@/server/reports'
import { prisma } from '@/lib/prisma'
import { addMonths, comparePeriods, currentPeriod, parsePeriod, periodKey } from '@/server/domain/periods'
import { Card, Empty, Meter, PageHeader } from '@/components/app/kit'
import { BrandLogo } from '@/components/ui/BrandLogo'
import { Ic } from '@/components/app/icons'
import { date, FUND_LABEL, money, pct } from '@/components/app/format'
import { PrintButton } from './PrintButton'

type Report = Awaited<ReturnType<typeof periodReport>>

/** The snapshot frozen at close holds every bill type; turned-off ones are left out when shown. */
function hideTypes(r: Report, hidden: string[]): Report {
  if (!hidden.length) return r
  const billing = r.billing.filter((b) => !hidden.includes(b.type))
  const expenses = r.expenses.filter((e) => !hidden.includes(e.fund))
  const billed = billing.reduce((s, b) => s + b.billed, 0), collected = billing.reduce((s, b) => s + b.collected, 0)
  return {
    ...r, billing, expenses,
    funds: r.funds.filter((f) => !hidden.includes(f.fund)),
    collections: r.collections?.filter((c) => !hidden.includes(c.type)),
    totals: { billed, collected, spent: expenses.reduce((s, e) => s + e.amountPaisa, 0), outstanding: billed - collected, rate: collectionRate(BigInt(billed), BigInt(collected)) },
  }
}

/** Monthly committee report. Closed months show the snapshot frozen at close. */
export default async function ReportsPage({ searchParams }: { searchParams: { p?: string; live?: string } }) {
  const actor = await getActor()
  if (!actor?.isCommittee) redirect('/dashboard')
  const cur = currentPeriod()
  const p = parsePeriod(searchParams.p) ?? cur
  const [live, periods, bp] = await Promise.all([
    periodReport(actor.buildingId, p),
    periodsList(actor.buildingId),
    prisma.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId: actor.buildingId, year: p.year, month: p.month } }, select: { snapshot: true, status: true, notes: true, closedAt: true } }),
  ])
  const frozen = bp?.status === 'CLOSED' && bp.snapshot && !searchParams.live
  const r: Report = frozen ? hideTypes(bp!.snapshot as unknown as Report, await hiddenTypes(actor.buildingId)) : live
  const op = r.funds.filter((f) => f.fund !== 'RENT')
  const rent = r.funds.find((f) => f.fund === 'RENT')
  const sum = (k: 'opening' | 'inflow' | 'outflow' | 'closing') => op.reduce((s, f) => s + f[k], 0)
  const next = comparePeriods(p, cur) < 0 ? periodKey(addMonths(p, 1)) : null

  return (
    <>
      <PageHeader
        title="Monthly report"
        sub="Fund movements, billing and collection, and spending — ready to share with the committee."
        actions={
          <div className="row wrap no-print" style={{ gap: 6 }}>
            <Link className="btn btn-secondary btn-sm" href={`?p=${periodKey(addMonths(p, -1))}`} aria-label="Previous month"><Ic.Chevron style={{ transform: 'rotate(180deg)' }} /></Link>
            <form action="/dashboard/reports">
              <select name="p" className="select input sm" style={{ width: 170, maxWidth: '44vw' }} defaultValue={periodKey(p)} aria-label="Month">
                {!periods.some((x) => x.key === periodKey(p)) && <option value={periodKey(p)}>{r.label}</option>}
                {periods.map((x) => <option key={x.key} value={x.key}>{x.label}{x.status === 'CLOSED' ? ' 🔒' : ''}</option>)}
              </select>
              <noscript><button className="btn btn-sm">Go</button></noscript>
            </form>
            <Link className="btn btn-secondary btn-sm" href={next ? `?p=${next}` : '#'} style={!next ? { opacity: 0.4, pointerEvents: 'none' } : undefined} aria-label="Next month"><Ic.Chevron /></Link>
            <PrintButton />
          </div>
        }
      />

      <Card pad={false}>
        <div style={{ padding: '22px 26px', borderBottom: '1px solid var(--line)' }} className="row wrap report-head">
          <BrandLogo height={56} />
          <div style={{ flex: '1 1 220px' }}>
            <h2 style={{ fontSize: 19 }}>{r.building?.name} — {r.label}</h2>
            <p className="muted" style={{ fontSize: 13 }}>{r.building?.address}</p>
          </div>
          {frozen ? <span className="pill neutral"><Ic.Lock />Closed {date(bp!.closedAt, 'long')} · frozen</span> : <span className="pill warn"><Ic.Clock />Open month · live figures</span>}
          {frozen && <Link className="link no-print" style={{ fontSize: 12.5 }} href={`?p=${periodKey(p)}&live=1`}>Compare with live</Link>}
        </div>

        <div className="grid g-4" style={{ padding: 18 }}>
          <div><div className="muted" style={{ fontSize: 12.5 }}>Billed</div><div className="money" style={{ fontSize: 20, fontWeight: 650 }}>{money(r.totals.billed)}</div></div>
          <div><div className="muted" style={{ fontSize: 12.5 }}>Paid on these bills</div><div className="money" style={{ fontSize: 20, fontWeight: 650 }}>{money(r.totals.collected)}</div><Meter value={r.totals.rate} /></div>
          <div><div className="muted" style={{ fontSize: 12.5 }}>Spent</div><div className="money" style={{ fontSize: 20, fontWeight: 650 }}>{money(r.totals.spent)}</div></div>
          <div><div className="muted" style={{ fontSize: 12.5 }}>Operating cash at month end</div><div className="money" style={{ fontSize: 20, fontWeight: 650 }}>{money(sum('closing'))}</div></div>
        </div>
        {bp?.notes && <div style={{ padding: '0 26px 16px' }}><p className="pill info" style={{ height: 'auto', padding: '8px 12px' }}><Ic.Info />{bp.notes}</p></div>}

        <h3 style={{ padding: '10px 18px', fontSize: 14 }}>1. Funds</h3>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Fund</th><th className="r">Opening</th><th className="r">Money in</th><th className="r">Money out</th><th className="r">Closing</th></tr></thead>
          <tbody>
            {op.map((f) => (
              <tr key={f.fund}><td>{f.label ?? FUND_LABEL[f.fund] ?? f.fund}</td><td className="r money">{money(f.opening)}</td><td className="r money">{f.inflow ? money(f.inflow) : '—'}</td><td className="r money">{f.outflow ? money(-f.outflow) : '—'}</td><td className={`r money${f.closing < 0 ? ' amt-pos' : ''}`} style={{ fontWeight: 600 }}>{money(f.closing)}</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td>Operating total</td><td className="r money">{money(sum('opening'))}</td><td className="r money">{money(sum('inflow'))}</td><td className="r money">{money(-sum('outflow'))}</td><td className="r money">{money(sum('closing'))}</td></tr>
            {rent && <tr><td>Rent held for owners</td><td className="r money">{money(rent.opening)}</td><td className="r money">{money(rent.inflow)}</td><td className="r money">{money(-rent.outflow)}</td><td className="r money">{money(rent.closing)}</td></tr>}
          </tfoot>
        </table></div>

        <h3 style={{ padding: '22px 18px 10px', fontSize: 14 }}>2. Billing & collection for {r.label}</h3>
        {r.billing.length === 0 ? <Empty title="No bills issued for this month" /> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Bill type</th><th className="r">Bills</th><th className="r">Billed</th><th className="r">Paid so far</th><th className="r">Unpaid</th><th className="r">Rate</th></tr></thead>
            <tbody>
              {r.billing.map((b) => (
                <tr key={b.type}><td>{b.label}</td><td className="r num">{b.count}</td><td className="r money">{money(b.billed)}</td><td className="r money">{money(b.collected)}</td><td className="r money">{money(b.outstanding)}</td><td className="r num">{pct(b.rate)}</td></tr>
              ))}
            </tbody>
            <tfoot><tr><td>Total</td><td /><td className="r money">{money(r.totals.billed)}</td><td className="r money">{money(r.totals.collected)}</td><td className="r money">{money(r.totals.outstanding)}</td><td className="r num">{pct(r.totals.rate)}</td></tr></tfoot>
          </table></div>
        )}
        {(r.collections?.length ?? 0) > 0 && (
          <>
            <h3 style={{ padding: '22px 18px 10px', fontSize: 14 }}>Money received in {r.label}, by bill type</h3>
            <p className="muted" style={{ padding: '0 18px 8px', fontSize: 12.5 }}>By the date each payment was received, whatever month its bills were for.</p>
            <div className="tbl-wrap"><table className="tbl">
              <thead><tr><th>Bill type</th><th className="r">Receipts</th><th className="r">Received</th></tr></thead>
              <tbody>{r.collections!.map((c) => <tr key={c.type}><td>{c.label}</td><td className="r num">{c.receipts}</td><td className="r money">{money(c.amount)}</td></tr>)}</tbody>
              <tfoot><tr><td>Total</td><td className="r num">{r.collections!.reduce((s, c) => s + c.receipts, 0)}</td><td className="r money">{money(r.collections!.reduce((s, c) => s + c.amount, 0))}</td></tr></tfoot>
            </table></div>
          </>
        )}

        <h3 style={{ padding: '22px 18px 10px', fontSize: 14 }}>3. Expenses</h3>
        {r.expenses.length === 0 ? <Empty title="No expenses this month" /> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Date</th><th>Expense</th><th>Fund</th><th className="r">Amount</th></tr></thead>
            <tbody>{r.expenses.map((e) => <tr key={e.id}><td className="muted">{date(e.date)}</td><td>{e.title}{e.payee && <span className="muted"> · {e.payee}</span>}</td><td className="ink2">{e.fundLabel ?? FUND_LABEL[e.fund] ?? e.fund}</td><td className="r money">{money(e.amountPaisa)}</td></tr>)}</tbody>
            <tfoot><tr><td colSpan={3}>Total spent</td><td className="r money">{money(r.totals.spent)}</td></tr></tfoot>
          </table></div>
        )}
        <div style={{ padding: '16px 18px' }} className="faint row between wrap"><span style={{ fontSize: 12 }}>Prepared with Bari Shamlai · figures from the building ledger</span><span style={{ fontSize: 12 }}>Printed {date(new Date(), 'long')}</span></div>
      </Card>
    </>
  )
}
