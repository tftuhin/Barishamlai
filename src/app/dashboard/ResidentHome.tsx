import Link from 'next/link'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { unitStatement } from '@/server/reports'
import { Card, Empty, PageHeader } from '@/components/app/kit'
import { Ic } from '@/components/app/icons'
import { date, METHOD_LABEL, money, OCC_LABEL } from '@/components/app/format'

/** Owner / tenant home: what I owe, what I paid, building notices. Read-only. */
export async function ResidentHome() {
  const actor = (await getActor())!
  const units = await prisma.unit.findMany({
    where: { buildingId: actor.buildingId, OR: [{ ownerId: actor.userId }, { tenantId: actor.userId }] },
    select: { id: true, number: true, occupancy: true, tenantId: true }, orderBy: { number: 'asc' },
  })
  const [statements, notices] = await Promise.all([
    Promise.all(units.map((u) => unitStatement(actor.buildingId, u.id))),
    prisma.messageRecipient.findMany({
      where: { userId: actor.userId, message: { buildingId: actor.buildingId } }, orderBy: { createdAt: 'desc' }, take: 4,
      select: { readAt: true, message: { select: { id: true, subject: true, body: true, createdAt: true, sender: { select: { name: true } } } } },
    }),
  ])
  // An owner whose flat is let does not pay the tenant's bills: say "due on your flat", not "you owe"
  const payer = units.some((u) => u.tenantId === actor.userId || u.occupancy !== 'TENANT_OCCUPIED')
  const total = statements.reduce((s, st) => s + (st?.net ?? 0), 0)

  return (
    <>
      <PageHeader title={`Hello, ${actor.name.split(' ')[0]}`} sub={`${actor.buildingName} · ${units.length ? units.map((u) => `Flat ${u.number}`).join(', ') : 'No flat linked yet'}`} />
      {units.length === 0 ? (
        <Card><Empty icon={<Ic.Home />} title="Your flat isn’t linked yet">Ask your building admin to link your account to your flat.</Empty></Card>
      ) : (
        <>
          <div className="grid g-3">
            <div className="card kpi hero">
              <div className="glow" />
              <div className="lbl"><Ic.Inbox />{total > 0 ? (payer ? 'You owe' : 'Due on your flat') : 'Balance'}</div>
              <div className="val money">{money(Math.max(0, total))}</div>
              <div className="foot">{total > 0 ? (payer ? 'Pay your building admin by cash, bKash or bank' : 'Billed to your tenant — shown so you can keep track') : total < 0 ? `${money(-total)} paid in advance` : 'You’re all paid up'}</div>
            </div>
            <div className="card kpi">
              <div className="lbl"><Ic.Receipt />Open bills</div>
              <div className="val">{statements.reduce((s, st) => s + (st?.openBills.length ?? 0), 0)}</div>
              <div className="foot"><Link className="link" href="/dashboard/statement">See full statement →</Link></div>
            </div>
            <div className="card kpi">
              <div className="lbl"><Ic.Check />Last payment</div>
              {(() => {
                const last = statements.flatMap((s) => s?.payments ?? []).filter((p) => p.status === 'VERIFIED').sort((a, b) => +new Date(b.receivedAt) - +new Date(a.receivedAt))[0]
                return last ? (<><div className="val money">{money(last.amount)}</div><div className="foot">{date(last.receivedAt, 'long')} · {METHOD_LABEL[last.method]} · Receipt #{last.receiptNo}</div></>) : <div className="val faint">—</div>
              })()}
            </div>
          </div>

          <div className="grid g-main mt-16">
            <div className="stack">
              {statements.map((st) => st && (
                <Card key={st.unit.id} title={`Flat ${st.unit.number}`} sub={OCC_LABEL[st.unit.occupancy]} pad={false} right={<span className={`pill ${st.net > 0 ? 'warn' : 'ok'}`}>{st.net > 0 ? `${money(st.net)} due` : 'Paid up'}</span>}>
                  {st.openBills.length === 0 ? <Empty icon={<Ic.Check />} title="No unpaid bills" /> : (
                    <div className="tbl-wrap"><table className="tbl">
                      <thead><tr><th>Bill</th><th>Due</th><th className="r">Outstanding</th></tr></thead>
                      <tbody>
                        {st.openBills.map((b) => (
                          <tr key={b.id}><td>{b.label}</td><td className={new Date(b.dueDate) < new Date() ? 'amt-pos' : 'muted'}>{date(b.dueDate)}</td><td className="r money" style={{ fontWeight: 600 }}>{money(b.outstanding)}</td></tr>
                        ))}
                      </tbody>
                      {st.credit > 0 && <tfoot><tr><td colSpan={2}>Advance on account</td><td className="r money amt-neg">−{money(st.credit)}</td></tr></tfoot>}
                    </table></div>
                  )}
                </Card>
              ))}
            </div>
            <Card title="Notices" pad={false} right={<Link className="link" href="/dashboard/notices" style={{ fontSize: 13 }}>All →</Link>}>
              {notices.length === 0 ? <Empty icon={<Ic.Megaphone />} title="No notices yet" /> : (
                <div className="list">
                  {notices.map((n) => (
                    <Link key={n.message.id} href="/dashboard/notices" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontWeight: n.readAt ? 500 : 650 }}>{!n.readAt && <span className="dot" style={{ color: 'var(--brand)', marginRight: 6 }} />}{n.message.subject}</span>
                      <span className="muted" style={{ fontSize: 12 }}>{n.message.sender.name} · {date(n.message.createdAt)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  )
}
