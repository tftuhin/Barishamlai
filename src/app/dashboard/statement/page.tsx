import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { unitStatement } from '@/server/reports'
import { Card, Empty, PageHeader } from '@/components/app/kit'
import { StatementTable } from '@/components/app/Statement'
import { Ic } from '@/components/app/icons'
import { date, money, OCC_LABEL } from '@/components/app/format'
import { PrintButton } from '../reports/PrintButton'

/** Resident account statement for each flat linked to the signed-in owner / tenant. */
export default async function StatementPage() {
  const actor = await getActor()
  if (!actor) redirect('/login')
  if (actor.isCommittee) redirect('/dashboard/flats')
  const units = await prisma.unit.findMany({
    where: { buildingId: actor.buildingId, OR: [{ ownerId: actor.userId }, { tenantId: actor.userId }] },
    select: { id: true }, orderBy: { number: 'asc' },
  })
  const statements = (await Promise.all(units.map((u) => unitStatement(actor.buildingId, u.id)))).filter((s): s is NonNullable<typeof s> => !!s)

  return (
    <>
      <PageHeader title="My statement" sub={`${actor.buildingName} · every bill and payment on your account`} actions={statements.length > 0 && <div className="no-print"><PrintButton /></div>} />
      {statements.length === 0 && <Card><Empty icon={<Ic.Home />} title="Your flat isn’t linked yet">Ask your building admin to link your account to your flat.</Empty></Card>}
      <div className="stack" style={{ gap: 16 }}>
        {statements.map((s) => (
          <Card key={s.unit.id} pad={false} title={`Flat ${s.unit.number}`} sub={`${OCC_LABEL[s.unit.occupancy]} · as of ${date(new Date(), 'long')}`}
            right={<span className={`pill ${s.net > 0 ? 'warn' : 'ok'}`}>{s.net > 0 ? `${money(s.net)} due` : s.net < 0 ? `${money(-s.net)} in advance` : 'Paid up'}</span>}>
            <StatementTable lines={s.lines} />
          </Card>
        ))}
      </div>
    </>
  )
}
