import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { buildingGrid, dashboard } from '@/server/reports'
import { prisma } from '@/lib/prisma'
import { Card, Empty, Meter, PageHeader } from '@/components/app/kit'
import { BarList, BilledCollectedChart, CashFlowChart, Legend } from '@/components/app/charts'
import { Ic } from '@/components/app/icons'
import { date, METHOD_LABEL, money, pct } from '@/components/app/format'
import { BuildingGrid } from '@/components/app/BuildingGrid'
import { ResidentHome } from './ResidentHome'
import { SetupChecklist } from './SetupChecklist'

const AGING_COLORS = ['var(--seq-2)', 'var(--seq-3)', 'var(--seq-4)', 'var(--seq-5)', 'var(--bad)']

export default async function DashboardPage() {
  const actor = await getActor()
  if (!actor) redirect('/login')
  if (!actor.isCommittee) return <ResidentHome />

  const config = await prisma.buildingConfig.findUnique({ where: { id: actor.buildingId }, select: { onboardingComplete: true } })
  if (!config?.onboardingComplete) return <SetupChecklist canWrite={actor.canWrite} />

  const [d, grid] = await Promise.all([dashboard(actor.buildingId), buildingGrid(actor.buildingId)])
  const hour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', hour: 'numeric', hour12: false }))
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const wf = d.workflow
  const steps = [
    { label: 'Bills issued', done: wf.enabled.length > 0 && wf.enabled.every((t) => wf.issued.includes(t)), detail: `${wf.issued.length}/${wf.enabled.length} types` },
    { label: 'Collection', done: (d.month.rate ?? 0) >= 0.95, detail: pct(d.month.rate) + ' of bills paid' },
    { label: 'Previous month closed', done: wf.previousClosed, detail: wf.previousClosed ? 'Locked' : 'Open' },
  ]

  return (
    <>
      <PageHeader
        title={`${greet}, ${actor.name.split(' ')[0]}`}
        sub={<>Here’s where <b className="ink2">{actor.buildingName}</b> stands for {d.periodLabel}.</>}
        actions={actor.canWrite && (
          <>
            <Link href="/dashboard/close" className="btn btn-secondary"><Ic.CalendarCheck />Run the month</Link>
            <Link href="/dashboard/receivables?pay=1" className="btn btn-primary"><Ic.Plus />Record payment</Link>
          </>
        )}
      />

      {/* KPI row */}
      <div className="grid g-4">
        <div className="card kpi hero">
          <div className="glow" />
          <div className="lbl"><Ic.Wallet />Operating cash</div>
          <div className="val money">{money(d.cash.operating)}</div>
          <div className="foot">Across {d.cash.byFund.filter((f) => f.fund !== 'RENT' && f.balance !== 0).length} funds · excludes owners’ rent</div>
        </div>
        <div className="card kpi">
          <div className="lbl"><Ic.Inbox />Dues outstanding</div>
          <div className="val money">{money(d.receivables.total)}</div>
          <div className="foot">
            {d.receivables.overdue > 0 ? <span className="pill bad"><Ic.Clock />{money(d.receivables.overdue)} overdue</span> : <span className="pill ok"><Ic.Check />Nothing overdue</span>}
            <span>{d.receivables.flatsWithDues} flats</span>
          </div>
        </div>
        <div className="card kpi">
          <div className="lbl"><Ic.Gauge />Collected in {d.periodLabel.split(' ')[0]}</div>
          {/* money received this month, whichever month's bills it paid */}
          <div className="val money">{money(d.month.collected)}</div>
          <Meter value={d.month.rate} />
          <div className="foot"><span>{d.periodLabel.split(' ')[0]} bills {pct(d.month.rate)} paid</span></div>
          {d.month.byType.length > 1 && (
            <div className="kpi-types">
              {d.month.byType.map((t) => <span key={t.type} className={t.rate === 1 ? 'done' : ''}>{t.label} <b>{pct(t.rate)}</b></span>)}
            </div>
          )}
        </div>
        <div className="card kpi">
          <div className="lbl"><Ic.Key />Rent held for owners</div>
          <div className="val money">{money(d.cash.rentHeld)}</div>
          <div className="foot">{d.receivables.credits > 0 ? <>Plus {money(d.receivables.credits)} in advances</> : 'Fiduciary — kept separate'}</div>
        </div>
      </div>

      {grid.flats.length > 0 && <div className="mt-16"><BuildingGrid data={grid} canWrite={actor.canWrite} /></div>}

      <div className="grid g-main mt-16">
        <div className="stack">
          <Card title="Billed vs collected" sub="Last 12 months, by billing month" right={<Legend items={[{ label: 'Billed', color: 'var(--seq-1)' }, { label: 'Collected', color: 'var(--seq-4)' }]} />}>
            <BilledCollectedChart data={d.trend} />
          </Card>
          <Card title="Money in vs money spent" sub="Operating funds, by month the cash moved" right={<Legend items={[{ label: 'Collected', color: 'var(--series-in)' }, { label: 'Spent', color: 'var(--series-out)' }]} />}>
            <CashFlowChart data={d.trend} />
            <div className="row mt-8 wrap" style={{ gap: 18, fontSize: 12.5 }}>
              <span className="muted">This month: in <b className="money ink2">{money(d.month.collected)}</b></span>
              <span className="muted">spent <b className="money ink2">{money(d.month.spent)}</b></span>
              <span className="muted">net <b className="money ink2">{money(d.month.collected - d.month.spent, { sign: true })}</b></span>
            </div>
          </Card>
          <Card title="Who owes the most" sub="Open dues by flat" pad={false} right={<Link className="link" href="/dashboard/receivables" style={{ fontSize: 13 }}>All dues →</Link>}>
            {d.receivables.debtors.length === 0 ? <Empty icon={<Ic.Check />} title="Everyone is paid up">No open dues right now.</Empty> : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr><th>Flat</th><th>Resident</th><th className="r sm-hide">Oldest due</th><th className="r">Amount</th><th /></tr></thead>
                  <tbody>
                    {d.receivables.debtors.map((x) => (
                      <tr key={x.unitId}>
                        <td><span className="flat-chip">{x.number}</span></td>
                        <td className="ink2">{x.name ?? <span className="faint">—</span>}</td>
                        <td className="r sm-hide">{x.oldestDays > 60 ? <span className="pill bad">{x.oldestDays} days</span> : x.oldestDays > 0 ? <span className="pill warn">{x.oldestDays} days</span> : <span className="pill neutral">Not due</span>}</td>
                        <td className="r money" style={{ fontWeight: 600 }}>{money(x.due)}</td>
                        <td className="r"><Link href={`/dashboard/flats/${x.unitId}`} className="btn btn-ghost btn-sm" aria-label={`Open flat ${x.number}`}><span className="sm-hide">Open</span> <Ic.Chevron /></Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Funds" sub="Cash per fund, from the ledger" pad={false} right={<Link className="link" href="/dashboard/funds" style={{ fontSize: 13 }}>Ledger →</Link>}>
            <div className="list">
              {d.cash.byFund.filter((f) => f.balance !== 0 || f.fund === 'SERVICE_CHARGE').map((f) => (
                <Link key={f.fund} href={`/dashboard/funds?fund=${f.fund}`}>
                  <span style={{ flex: 1 }}>{f.label}{f.fund === 'RENT' && <span className="pill neutral" style={{ marginLeft: 8 }}>Owners</span>}</span>
                  <b className={`money${f.balance < 0 ? ' amt-pos' : ''}`}>{money(f.balance)}</b>
                </Link>
              ))}
            </div>
          </Card>

        </div>

        <div className="stack">
          <Card title={d.periodLabel} sub="This month’s cycle" right={<Link href="/dashboard/close" className="btn btn-secondary btn-sm">Open</Link>}>
            <div className="stack" style={{ gap: 12 }}>
              {steps.map((s) => (
                <div key={s.label} className="row">
                  <span className={`alert-ico ${s.done ? '' : 'medium'}`} style={s.done ? { background: 'var(--ok-bg)', color: 'var(--ok)' } : undefined}>{s.done ? <Ic.Check /> : <Ic.Clock />}</span>
                  <div style={{ flex: 1 }}><div style={{ fontWeight: 550 }}>{s.label}</div><div className="muted" style={{ fontSize: 12.5 }}>{s.detail}</div></div>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Needs attention" pad={false}>
            {d.alerts.length === 0 ? <Empty icon={<Ic.Check />} title="All clear">Nothing needs you right now.</Empty> : (
              <div className="list">
                {d.alerts.map((a) => (
                  <Link key={a.text} href={a.href}>
                    <span className={`alert-ico ${a.level}`}>{a.level === 'low' ? <Ic.Info /> : <Ic.Alert />}</span>
                    <span style={{ flex: 1 }}>{a.text}</span><Ic.Chevron size={14} className="faint" />
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card title="Dues by age" sub={`${money(d.receivables.total)} outstanding`}>
            <BarList items={d.receivables.aging.map((a, i) => ({ label: a.label, amount: a.amount, color: AGING_COLORS[i], href: `/dashboard/receivables?age=${a.key}` }))} total={d.receivables.total} />
          </Card>

          <Card title="Latest receipts" pad={false} right={<Link className="link" href="/dashboard/log?c=payments" style={{ fontSize: 13 }}>All →</Link>}>
            {d.recent.length === 0 ? <Empty title="No payments yet" /> : (
              <div className="list">
                {d.recent.map((r) => (
                  <Link key={r.id} href={`/dashboard/payments/${r.id}`}>
                    <span className="flat-chip">{r.unit?.number ?? '—'}</span>
                    <span style={{ flex: 1 }}><span className="ink2">#{r.receiptNo}</span> <span className="muted">· {METHOD_LABEL[r.method]} · {date(r.receivedAt)}</span></span>
                    <b className="money" style={r.verificationStatus === 'REVERSED' ? { textDecoration: 'line-through', color: 'var(--faint)' } : undefined}>{money(r.amountPaisa)}</b>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card title="Occupancy">
            <div className="row between"><span className="muted">Occupied</span><b>{d.occupancy.occupied} / {d.occupancy.total}</b></div>
            <Meter value={d.occupancy.total ? d.occupancy.occupied / d.occupancy.total : 0} />
            <div className="row mt-8 wrap" style={{ gap: 14, fontSize: 12.5 }}>
              <span className="muted">{d.occupancy.tenant} tenant</span><span className="muted">{d.occupancy.owner} owner</span><span className="muted">{d.occupancy.vacant} vacant</span>
            </div>
          </Card>
        </div>
      </div>
      <p className="faint mt-24" style={{ fontSize: 12 }}>All figures come from the building ledger. Billing: {d.workflow.enabledNames.join(', ')}.</p>
    </>
  )
}
