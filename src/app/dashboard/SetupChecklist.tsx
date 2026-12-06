import Link from 'next/link'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { Card, PageHeader } from '@/components/app/kit'
import { Ic } from '@/components/app/icons'
import { FinishSetup } from './FinishSetup'
import { activeModules, getModules } from '@/server/modules'

/** First-run guide for a new building, until setup is marked complete. */
export async function SetupChecklist({ canWrite }: { canWrite: boolean }) {
  const actor = (await getActor())!
  const [b, mods, units, openings] = await Promise.all([
    prisma.building.findUnique({ where: { id: actor.buildingId }, select: { name: true, address: true } }),
    getModules(actor.buildingId),
    prisma.unit.count({ where: { buildingId: actor.buildingId } }),
    prisma.ledgerEntry.count({ where: { buildingId: actor.buildingId, kind: 'OPENING' } }),
  ])
  const steps = [
    { done: !!b?.address, title: 'Building details', text: 'Name and address — printed on receipts and reports.', href: '/dashboard/settings?tab=building' },
    { done: activeModules(mods).some((m) => m.mode === 'RENT' || m.occupiedPaisa > 0n || m.unitPricePaisa > 0n || m.mode === 'SPLIT'), title: 'What you bill', text: 'Choose your bill types — rent, service charge, gas, water or your own — and set the rates.', href: '/dashboard/settings?tab=billing' },
    { done: units > 0, title: 'Add your flats', text: 'Create all flats in one go, then set who lives where and the rent.', href: '/dashboard/flats' },
    { done: openings > 0, title: 'Opening cash (optional)', text: 'Cash each fund already holds, so balances start right.', href: '/dashboard/funds?setup=1' },
  ]
  const done = steps.filter((s) => s.done).length
  return (
    <>
      <PageHeader title={`Let’s set up ${b?.name ?? 'your building'}`} sub="Four short steps. You can change everything later in Settings." />
      <div className="grid g-main">
        <Card pad={false}>
          <div className="list">
            {steps.map((s, i) => (
              <Link key={s.title} href={s.href} style={{ padding: '16px 18px' }}>
                <span className="alert-ico" style={s.done ? { background: 'var(--ok-bg)', color: 'var(--ok)' } : { background: 'var(--surface-2)', color: 'var(--muted)', border: '1px solid var(--line)' }}>{s.done ? <Ic.Check /> : <b style={{ fontSize: 12 }}>{i + 1}</b>}</span>
                <span style={{ flex: 1 }}><b style={{ fontWeight: 600 }}>{s.title}</b><br /><span className="muted" style={{ fontSize: 12.5 }}>{s.text}</span></span>
                <Ic.Chevron className="faint" />
              </Link>
            ))}
          </div>
        </Card>
        <Card title="How Bari Shamlai works">
          <ol className="ink2" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 10, fontSize: 13.5 }}>
            <li><b>Each month</b> you enter the WASA bill and gas readings, preview, and issue all bills in one click.</li>
            <li><b>Record payments</b> as they come in. Money settles the oldest dues first; extra is kept as an advance.</li>
            <li><b>Log expenses</b> against the fund that pays for them.</li>
            <li><b>Close the month</b> to lock it. The report is frozen and shareable with the committee.</li>
          </ol>
          <div className="mt-16 row between">
            <span className="muted">{done} of {steps.length} done</span>
            {canWrite && <FinishSetup disabled={units === 0} />}
          </div>
        </Card>
      </div>
    </>
  )
}
