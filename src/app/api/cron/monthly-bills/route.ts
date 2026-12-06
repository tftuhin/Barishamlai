export const dynamic = 'force-dynamic'

import { timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { tx } from '@/server/core'
import { autoIssuableCodes, ensurePeriod, issueBills } from '@/server/billing'
import { currentPeriod, periodKey } from '@/server/domain/periods'

// Fixed bill types (rent and every FIXED module, custom ones included) are issued here. Metered and
// split types need the month's units or total bill, so the committee issues those from Run the month.

function authorised(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false // fail closed
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const a = Buffer.from(token), b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** 1st of each month (vercel.json): issue this month's fixed bills for every active, set-up building. Idempotent. */
export async function GET(req: NextRequest) {
  if (!authorised(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const p = currentPeriod()
  const buildings = await prisma.building.findMany({
    where: { status: 'ACTIVE', config: { onboardingComplete: true } },
    select: { id: true, users: { where: { role: 'ADMIN' }, select: { id: true }, orderBy: { createdAt: 'asc' }, take: 1 } },
  })
  const results: { buildingId: string; issued?: string[]; count?: number; skipped?: string }[] = []
  for (const b of buildings) {
    const actorId = b.users[0]?.id
    if (!actorId) { results.push({ buildingId: b.id, skipped: 'no admin' }); continue }
    try {
      const bp = await ensurePeriod(prisma, b.id, p)
      if (bp.status === 'CLOSED') { results.push({ buildingId: b.id, skipped: 'month closed' }); continue }
      const types = await autoIssuableCodes(b.id, p)
      if (!types.length) { results.push({ buildingId: b.id, skipped: 'nothing pending' }); continue }
      const r = await tx((t) => issueBills(t, b.id, p, types, actorId, { auto: true }))
      results.push({ buildingId: b.id, issued: types, count: r.count })
    } catch (e) {
      results.push({ buildingId: b.id, skipped: e instanceof Error ? e.message : 'error' })
    }
  }
  return NextResponse.json({ period: periodKey(p), buildings: results.length, results })
}
