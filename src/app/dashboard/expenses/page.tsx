import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { buildingFunds, fundBalances } from '@/server/funds'
import { hiddenTypes } from '@/server/modules'
import { tx } from '@/server/core'
import { addMonths, comparePeriods, currentPeriod, parsePeriod, periodKey, periodLabel } from '@/server/domain/periods'
import { ExpensesClient } from './ExpensesClient'

export default async function ExpensesPage({ searchParams }: { searchParams: { p?: string; new?: string } }) {
  const actor = await getActor()
  if (!actor?.isCommittee) redirect('/dashboard')
  const cur = currentPeriod()
  const p = parsePeriod(searchParams.p) ?? cur
  const hidden = await hiddenTypes(actor.buildingId)
  const [rows, balances, closed, funds] = await Promise.all([
    prisma.expense.findMany({ where: { buildingId: actor.buildingId, fund: { notIn: hidden }, year: p.year, month: p.month }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] }),
    tx((t) => fundBalances(t, actor.buildingId)),
    prisma.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId: actor.buildingId, year: p.year, month: p.month } }, select: { status: true } }),
    buildingFunds(actor.buildingId),
  ])
  return (
    <ExpensesClient
      canWrite={actor.canWrite}
      openNew={searchParams.new === '1'}
      period={{ key: periodKey(p), label: periodLabel(p), prev: periodKey(addMonths(p, -1)), next: comparePeriods(p, cur) < 0 ? periodKey(addMonths(p, 1)) : null, closed: closed?.status === 'CLOSED' }}
      funds={funds.filter((f) => f !== 'RENT')}
      balances={Object.fromEntries(Object.entries(balances).map(([k, v]) => [k, Number(v)]))}
      rows={rows.map((e) => ({ id: e.id, title: e.title, amount: Number(e.amountPaisa), fund: e.fund, category: e.category, date: e.date.toISOString(), payee: e.payee, description: e.description, voidedAt: e.voidedAt?.toISOString() ?? null, voidReason: e.voidReason }))}
    />
  )
}
