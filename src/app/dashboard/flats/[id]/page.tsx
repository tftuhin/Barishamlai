import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { unitStatement } from '@/server/reports'
import { prisma } from '@/lib/prisma'
import { Card, PageHeader } from '@/components/app/kit'
import { StatementTable } from '@/components/app/Statement'
import { Ic } from '@/components/app/icons'
import { date, money, OCC_LABEL } from '@/components/app/format'
import { FlatActions, OpenBills } from './FlatDetailClient'

export default async function FlatPage({ params, searchParams }: { params: { id: string }; searchParams: { all?: string } }) {
  const actor = await getActor()
  if (!actor?.isCommittee) redirect('/dashboard')
  const [s, accounts, units] = await Promise.all([
    unitStatement(actor.buildingId, params.id),
    prisma.user.findMany({ where: { buildingId: actor.buildingId, role: { in: ['OWNER', 'TENANT'] } }, select: { id: true, name: true, email: true, role: true }, orderBy: { name: 'asc' } }),
    prisma.unit.findMany({ where: { buildingId: actor.buildingId }, select: { id: true, number: true }, orderBy: { number: 'asc' } }),
  ])
  if (!s) notFound()
  const u = s.unit
  const who = u.tenantContactName ?? u.ownerContactName
  const now = Date.now()
  const flatRow = {
    id: u.id, number: u.number, floor: u.floor, area: u.area, occupancy: u.occupancy, rent: u.monthlyRentPaisa, serviceCharge: u.serviceChargePaisa, rentManaged: u.rentManaged,
    ownerContactName: u.ownerContactName, ownerPhone: u.ownerPhone, ownerEmail: u.ownerEmail, tenantContactName: u.tenantContactName, tenantPhone: u.tenantPhone,
    tenantEmail: u.tenantEmail, tenantNid: u.tenantNid, tenantMoveInDate: u.tenantMoveInDate?.toISOString() ?? null, mergedWithUnitId: u.mergedWithUnitId,
    mergedWith: u.mergedWith?.number ?? null, ownerId: u.ownerId, tenantId: u.tenantId, ownerAccount: u.owner?.name ?? null, tenantAccount: u.tenant?.name ?? null,
    due: s.due, overdue: s.openBills.some((b) => b.dueDate.getTime() < now),
  }
  const since = Date.now() - 365 * 86400000
  const lines = searchParams.all ? s.lines : s.lines.filter((l) => new Date(l.at).getTime() >= since)
  const hidden = s.lines.length - lines.length
  const payBills = s.openBills.map((b) => ({ ...b, unitId: u.id, periodLabel: b.label.split(' · ')[1] ?? '', dueDate: b.dueDate.toISOString() }))

  return (
    <>
      <div className="no-print" style={{ marginBottom: 6 }}><Link href="/dashboard/flats" className="link" style={{ fontSize: 13 }}>← All flats</Link></div>
      <PageHeader
        title={<>Flat {u.number}</>}
        sub={<>{OCC_LABEL[u.occupancy]} · floor {u.floor}{who ? ` · ${who}` : ''}{u.mergedWith ? ` · merged into ${u.mergedWith.number}` : ''}</>}
        actions={<FlatActions canWrite={actor.canWrite} flat={flatRow} units={units} accounts={accounts} bills={payBills} credit={s.credit} />}
      />

      <div className="grid g-4">
        <div className="card kpi hero">
          <div className="glow" />
          <div className="lbl"><Ic.Inbox />{s.net > 0 ? 'Owes' : s.net < 0 ? 'In credit' : 'Balance'}</div>
          <div className="val money">{money(Math.abs(s.net))}</div>
          <div className="foot">{s.openBills.length ? `${s.openBills.length} unpaid bill${s.openBills.length > 1 ? 's' : ''}${flatRow.overdue ? ' · overdue' : ''}` : 'All bills paid'}</div>
        </div>
        <div className="card kpi"><div className="lbl"><Ic.Wallet />Advance on account</div><div className="val money">{money(s.credit)}</div><div className="foot">Used automatically on the next bills</div></div>
        <div className="card kpi"><div className="lbl"><Ic.Home />Monthly rent</div><div className="val money">{u.monthlyRentPaisa ? money(u.monthlyRentPaisa) : '—'}</div><div className="foot">{u.rentManaged ? 'Collected by the committee' : 'Paid to the owner directly'}</div></div>
        <div className="card kpi"><div className="lbl"><Ic.Key />Rent held for owner</div><div className="val money">{money(s.rentHeld)}</div><div className="foot">{s.rentHeld > 0 ? <Link className="link" href="/dashboard/funds">Pay out from Funds</Link> : 'Nothing to pay out'}</div></div>
      </div>

      <div className="grid g-main mt-16">
        <div className="stack" style={{ gap: 16 }}>
          {s.openBills.length > 0 && (
            <Card title="Unpaid bills" pad={false}>
              <OpenBills canWrite={actor.canWrite} unit={u.number} bills={s.openBills.map((b) => ({ ...b, dueDate: b.dueDate.toISOString() }))} />
            </Card>
          )}
          <Card title="Statement" sub={hidden ? "Last 12 months, newest first" : "Every charge and payment, newest first"} pad={false}
            right={hidden > 0 ? <Link className="link no-print" style={{ fontSize: 13 }} href="?all=1">Show all {s.lines.length} entries</Link> : searchParams.all ? <Link className="link no-print" style={{ fontSize: 13 }} href="?">Last 12 months</Link> : undefined}>
            <StatementTable lines={lines} />
          </Card>
        </div>
        <div className="stack" style={{ gap: 16 }}>
          <Card title="People">
            <dl className="dl">
              <dt>Owner</dt><dd>{u.ownerContactName ?? '—'}{u.ownerPhone && <div className="muted">{u.ownerPhone}</div>}{u.ownerEmail && <div className="muted">{u.ownerEmail}</div>}</dd>
              <dt>Owner account</dt><dd>{u.owner ? <span className="pill ok"><Ic.Check />{u.owner.name}</span> : <span className="faint">Not linked</span>}</dd>
              {u.occupancy === 'TENANT_OCCUPIED' && (<>
                <dt>Tenant</dt><dd>{u.tenantContactName ?? '—'}{u.tenantPhone && <div className="muted">{u.tenantPhone}</div>}{u.tenantEmail && <div className="muted">{u.tenantEmail}</div>}</dd>
                {u.tenantMoveInDate && (<><dt>Moved in</dt><dd>{date(u.tenantMoveInDate, 'long')}</dd></>)}
                <dt>Tenant account</dt><dd>{u.tenant ? <span className="pill ok"><Ic.Check />{u.tenant.name}</span> : <span className="faint">Not linked</span>}</dd>
              </>)}
            </dl>
          </Card>
          <Card title="Recent payments" pad={false}>
            {s.payments.length === 0 ? <p className="muted" style={{ padding: 16, fontSize: 13 }}>No payments recorded in the app yet.</p> : (
              <div className="list">
                {s.payments.slice(0, 8).map((p) => (
                  <Link key={p.id} href={`/dashboard/payments/${p.id}`} className="li">
                    <div style={{ flex: 1 }}><div style={{ fontWeight: 550 }}>Receipt #{p.receiptNo}</div><div className="muted" style={{ fontSize: 12 }}>{date(p.receivedAt)} · {p.method.replace('_', ' ').toLowerCase()}</div></div>
                    <div className="money" style={{ fontWeight: 600, textDecoration: p.status === 'REVERSED' ? 'line-through' : undefined }}>{money(p.amount)}</div>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
