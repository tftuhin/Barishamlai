import '../app.css'
import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { AuthProvider } from '@/components/layout/AuthProvider'
import { gravatarUrl } from '@/lib/gravatar'
import { Shell } from '@/components/app/Shell'
import { Ic } from '@/components/app/icons'
import { ModulesProvider } from '@/components/app/modules'
import { activeModules, getModules, hiddenCodes } from '@/server/modules'
import { currentPeriod } from '@/server/domain/periods'

export const dynamic = 'force-dynamic'

const BLOCKED: Record<string, { title: string; message: string }> = {
  BLOCKED: { title: 'Access paused', message: 'Access to this building has been paused pending review. Please contact support.' },
  BANNED: { title: 'Account closed', message: 'This building account has been closed for a policy violation.' },
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (session.user.role === 'DEVELOPER') redirect('/developer')
  if (!session.user.buildingId) redirect('/pending-approval')
  const bId = session.user.buildingId
  const committee = ['ADMIN', 'PRESIDENT', 'SECRETARY', 'MEMBER'].includes(session.user.role)
  const p = currentPeriod()

  const modules = await getModules(bId)
  const hidden = hiddenCodes(modules)
  const [building, config, flats, period, overdueFlats] = await Promise.all([
    prisma.building.findUnique({ where: { id: bId }, select: { name: true, status: true, statusNote: true } }),
    prisma.buildingConfig.findUnique({ where: { id: bId } }),
    committee ? prisma.unit.findMany({ where: { buildingId: bId }, select: { id: true, number: true, floor: true, tenantContactName: true, ownerContactName: true }, orderBy: [{ floor: 'asc' }, { number: 'asc' }] }) : [],
    committee ? prisma.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId: bId, year: p.year, month: p.month } }, select: { issued: true } }) : null,
    committee ? prisma.bill.groupBy({ by: ['unitId'], where: { buildingId: bId, type: { notIn: hidden }, status: { in: ['OPEN', 'PARTIAL'] }, dueDate: { lt: new Date() } } }) : [],
  ])

  const status = building?.status ?? 'ACTIVE'
  if (status === 'BLOCKED' || status === 'BANNED') {
    const c = BLOCKED[status]
    return (
      <div className="app" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
        <div className="card" style={{ maxWidth: 460, padding: 32, textAlign: 'center' }}>
          <Ic.Lock size={34} style={{ color: 'var(--bad)' }} />
          <h1 style={{ fontSize: 22, marginTop: 12 }}>{c.title}</h1>
          <p className="muted mt-8">{c.message}</p>
          {building?.statusNote && <p className="pill bad mt-16" style={{ height: 'auto', padding: '8px 12px' }}>{building.statusNote}</p>}
        </div>
      </div>
    )
  }

  const unissued = activeModules(modules).filter((m) => !(period?.issued ?? []).includes(m.code)).length

  return (
    <AuthProvider>
      <Shell
        user={{ name: session.user.name ?? 'User', email: session.user.email ?? '', role: session.user.role, avatar: gravatarUrl(session.user.email ?? '', 64) }}
        buildingName={building?.name ?? session.user.buildingName ?? 'Building'}
        flats={flats.map((f) => ({ id: f.id, number: f.number, who: f.tenantContactName ?? f.ownerContactName }))}
        badges={{ close: config?.onboardingComplete ? unissued : 0, dues: overdueFlats.length }}
        banner={status === 'LOCKED' ? (
          <div className="banner warn"><Ic.Lock size={15} />This building is read-only for now. {building?.statusNote ?? 'Contact support to unlock changes.'}</div>
        ) : undefined}
      >
        <ModulesProvider modules={modules.map((m) => ({ code: m.code, name: m.name, mode: m.mode, enabled: m.enabled, archived: !!m.archivedAt, builtIn: m.builtIn, unitLabel: m.unitLabel }))}>
          {children}
        </ModulesProvider>
      </Shell>
    </AuthProvider>
  )
}
