import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { periodWorkspace } from '@/server/billing'
import { closeChecklist } from '@/server/close'
import { periodReport } from '@/server/reports'
import { plain } from '@/server/action'
import { addMonths, comparePeriods, currentPeriod, parsePeriod, periodKey, periodLabel } from '@/server/domain/periods'
import { prisma } from '@/lib/prisma'
import { CloseClient } from './CloseClient'

export default async function ClosePage({ searchParams }: { searchParams: { p?: string } }) {
  const actor = await getActor()
  if (!actor?.isCommittee) redirect('/dashboard')
  const cur = currentPeriod()
  let p = parsePeriod(searchParams.p) ?? cur
  if (comparePeriods(p, addMonths(cur, 1)) > 0) p = cur

  const [ws, check, report, closed] = await Promise.all([
    periodWorkspace(actor.buildingId, p),
    closeChecklist(actor.buildingId, p),
    periodReport(actor.buildingId, p),
    prisma.billingPeriod.findMany({ where: { buildingId: actor.buildingId, status: 'CLOSED' }, select: { year: true, month: true } }),
  ])
  const unitNo = Object.fromEntries(ws.units.map((u) => [u.id, u.number]))
  return (
    <CloseClient
      canWrite={actor.canWrite}
      period={{ key: periodKey(p), label: periodLabel(p), prev: periodKey(addMonths(p, -1)), next: comparePeriods(p, cur) < 0 ? periodKey(addMonths(p, 1)) : null, isCurrent: comparePeriods(p, cur) === 0 }}
      status={ws.period.status}
      modules={ws.modules}
      collectedByDate={report.collections}
      preview={plain(ws.preview.map((c) => ({ ...c, unit: unitNo[c.unitId] })))}
      issues={ws.issues.map((i) => ({ ...i, unit: i.unitId ? unitNo[i.unitId] : null }))}
      billed={plain(ws.bills.filter((b) => b.status !== 'VOID').map((b) => ({ id: b.id, type: b.type, unit: unitNo[b.unitId], amount: b.amountPaisa, paid: b.paidPaisa, status: b.status })))}
      checklist={check}
      totals={report.totals}
      closedCount={closed.length}
      occupied={ws.units.filter((u) => u.occupancy === 'OWNER_OCCUPIED' || u.occupancy === 'TENANT_OCCUPIED').length}
    />
  )
}
