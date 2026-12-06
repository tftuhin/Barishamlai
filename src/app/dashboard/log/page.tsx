import { redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { activityLog, LOG_CATEGORIES } from '@/server/activity'
import { LogClient } from './LogClient'

/** Activity log: every transaction and change in the building, newest first. Committee only. */
export default async function LogPage({ searchParams }: { searchParams: { c?: string; u?: string; from?: string; to?: string; q?: string; page?: string } }) {
  const actor = await getActor()
  if (!actor?.isCommittee) redirect('/dashboard')
  const log = await activityLog(actor.buildingId, {
    category: searchParams.c, actor: searchParams.u, from: searchParams.from, to: searchParams.to, q: searchParams.q, page: Number(searchParams.page) || 1,
  })
  return (
    <LogClient
      log={log}
      categories={Object.entries(LOG_CATEGORIES).map(([value, c]) => ({ value, label: c.label }))}
      filter={{ c: searchParams.c ?? '', u: searchParams.u ?? '', from: searchParams.from ?? '', to: searchParams.to ?? '', q: searchParams.q ?? '' }}
    />
  )
}
