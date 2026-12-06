/** The signed-in user acting on the app, and the role gates for pages and actions. */
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/api'
import { fail } from './core'

// ── Actor ──────────────────────────────────────────────────────────────────
export const WRITE_ROLES = ['ADMIN'] as const
export const COMMITTEE_ROLES = ['ADMIN', 'PRESIDENT', 'SECRETARY', 'MEMBER'] as const

export interface Actor {
  userId: string
  name: string
  role: string
  buildingId: string
  buildingName: string
  isCommittee: boolean
  canWrite: boolean // ADMIN on an ACTIVE building
}

export async function getActor(): Promise<Actor | null> {
  const s = await getSession()
  if (!s?.user?.id || !s.user.buildingId) return null
  const isCommittee = (COMMITTEE_ROLES as readonly string[]).includes(s.user.role)
  let canWrite = s.user.role === 'ADMIN'
  if (canWrite) {
    const b = await prisma.building.findUnique({ where: { id: s.user.buildingId }, select: { status: true } })
    canWrite = b?.status === 'ACTIVE'
  }
  return {
    userId: s.user.id, name: s.user.name, role: s.user.role, buildingId: s.user.buildingId,
    buildingName: s.user.buildingName ?? '', isCommittee, canWrite,
  }
}

export async function requireCommittee(): Promise<Actor> {
  const a = await getActor()
  if (!a) fail('Please sign in again.', 401)
  if (!a!.isCommittee) fail('Only the building committee can see this.', 403)
  return a!
}

export async function requireWriter(): Promise<Actor> {
  const a = await requireCommittee()
  if (!a.canWrite) fail(a.role === 'ADMIN' ? 'This building is read-only right now.' : 'Only the building admin can make changes.', 403)
  return a
}
