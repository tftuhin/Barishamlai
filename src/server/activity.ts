/**
 * The activity log: every transaction and change in a building, newest first, in plain words.
 * Reads AuditLog (written by every write path through `audit()`); nothing here changes data.
 */
import { prisma } from '@/lib/prisma'
import { money } from '@/components/app/format'
import { periodLabel } from './domain/periods'
import { getModules, fundLabelOf, typeLabelOf } from './modules'

export const LOG_CATEGORIES = {
  payments: { label: 'Payments', prefixes: ['payment.', 'credit.'] },
  bills: { label: 'Bills', prefixes: ['bill.', 'bills.', 'usage.', 'total.'] },
  expenses: { label: 'Expenses', prefixes: ['expense.'] },
  funds: { label: 'Funds', prefixes: ['fund.', 'rent.'] },
  month: { label: 'Month close', prefixes: ['period.'] },
  flats: { label: 'Flats', prefixes: ['flat.'] },
  settings: { label: 'Settings', prefixes: ['module.', 'settings.', 'building.', 'setup.'] },
  people: { label: 'People', prefixes: ['user.', 'invite.', 'join.'] },
  notices: { label: 'Notices', prefixes: ['notice.'] },
} as const
export type LogCategory = keyof typeof LOG_CATEGORIES

const categoryOf = (action: string): LogCategory | 'other' =>
  (Object.entries(LOG_CATEGORIES).find(([, c]) => c.prefixes.some((p) => action.startsWith(p)))?.[0] as LogCategory) ?? 'other'

type Meta = Record<string, unknown>
const num = (v: unknown) => (v == null || v === '' ? null : Number(v))
const tk = (v: unknown) => { const n = num(v); return n == null || Number.isNaN(n) ? '' : money(n) }
const METHOD: Record<string, string> = { CASH: 'cash', BKASH: 'bKash', NAGAD: 'Nagad', ROCKET: 'Rocket', BANK_TRANSFER: 'bank transfer', CHEQUE: 'cheque', LEGACY_IMPORT: 'imported', ADJUSTMENT: 'adjustment', BANK: 'bank' }
const MODE: Record<string, string> = { RENT: 'each flat’s rent', FIXED: 'fixed per flat', METERED: 'units × price', SPLIT: 'split total' }
const per = (m: Meta) => {
  const p = m.period as { year?: number; month?: number } | undefined
  return p?.year && p?.month ? periodLabel({ year: p.year, month: p.month }) : ''
}

export interface LogFilter { category?: string; actor?: string; from?: string; to?: string; q?: string; page?: number }
const PAGE = 50

export async function activityLog(buildingId: string, f: LogFilter = {}) {
  const cat = f.category && f.category in LOG_CATEGORIES ? LOG_CATEGORIES[f.category as LogCategory] : null
  const from = f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from) ? new Date(`${f.from}T00:00:00+06:00`) : null
  const to = f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to) ? new Date(new Date(`${f.to}T00:00:00+06:00`).getTime() + 86_400_000) : null
  const q = f.q?.trim()
  const where = {
    buildingId,
    ...(cat ? { OR: cat.prefixes.map((p) => ({ action: { startsWith: p } })) } : {}),
    ...(f.actor ? { actorUserId: f.actor } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
    ...(q ? { AND: [{ OR: [{ metadataRedacted: { contains: q, mode: 'insensitive' as const } }, { reason: { contains: q, mode: 'insensitive' as const } }] }] } : {}),
  }
  const page = Math.max(1, f.page ?? 1)
  const [rows, count, modules, units, actors] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE, take: PAGE }),
    prisma.auditLog.count({ where }),
    getModules(buildingId),
    prisma.unit.findMany({ where: { buildingId }, select: { id: true, number: true } }),
    prisma.auditLog.groupBy({ by: ['actorUserId'], where: { buildingId } }),
  ])
  const actorIds = Array.from(new Set([...actors.map((a) => a.actorUserId), ...rows.map((r) => r.actorUserId)].filter(Boolean))) as string[]
  const users = await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, role: true } })
  const userName = new Map(users.map((u) => [u.id, u.name ?? 'Unknown']))
  const unitNo = new Map(units.map((u) => [u.id, u.number]))
  const type = (c: unknown) => (c ? typeLabelOf(modules, String(c)) : '')
  const fund = (c: unknown) => (c ? fundLabelOf(modules, String(c)) : '')

  const entries = rows.map((r) => {
    let m: Meta = {}
    try { m = r.metadataRedacted ? JSON.parse(r.metadataRedacted) : {} } catch { /* keep empty */ }
    const flat = (m.unit as string) ?? (m.unitId ? unitNo.get(String(m.unitId)) : undefined) ?? (r.entityType === 'Unit' ? unitNo.get(r.entityId) : undefined)
    const unitId = (m.unitId as string) ?? (r.entityType === 'Unit' ? r.entityId : undefined)
    const d = describe(r.action, m, { type, fund, flat })
    return {
      id: r.id, at: r.createdAt.toISOString(), action: r.action, category: categoryOf(r.action),
      who: m.auto ? 'Automatic (1st of the month)' : r.actorUserId ? userName.get(r.actorUserId) ?? 'Removed user' : 'System',
      title: d.title.replace(/( · )+$/, '').replace(/ · ( · )+/g, ' · ').trim(), detail: d.detail ?? null, amount: d.amount ?? null, tone: d.tone ?? 'neutral', reason: r.reason,
      flat: flat ?? null, unitId: unitId && unitNo.has(unitId) ? unitId : null,
      href: r.entityType === 'Payment' ? `/dashboard/payments/${r.entityId}` : r.entityType === 'Expense' ? '/dashboard/expenses' : null,
    }
  })
  return {
    entries, count, page, pages: Math.max(1, Math.ceil(count / PAGE)),
    actors: actorIds.map((id) => ({ id, name: userName.get(id) ?? 'Removed user' })).sort((a, b) => a.name.localeCompare(b.name)),
  }
}
export type ActivityLog = Awaited<ReturnType<typeof activityLog>>

type Helpers = { type: (c: unknown) => string; fund: (c: unknown) => string; flat?: string }
type Desc = { title: string; detail?: string; amount?: number | null; tone?: 'ok' | 'bad' | 'warn' | 'info' | 'neutral' }

function describe(action: string, m: Meta, h: Helpers): Desc {
  const f = h.flat ? `flat ${h.flat}` : ''
  const changes = (xs: unknown) => Array.isArray(xs) ? (xs as { field: string; from: unknown; to: unknown; key?: string }[])
    .map((c) => `${c.field}: ${fmt(c.key, c.from)} → ${fmt(c.key, c.to)}`).join(' · ') : ''
  switch (action) {
    case 'payment.record': return { title: `${h.type(m.type) || 'Payment'} payment received${f ? ` · ${f}` : ''}`, detail: [`Receipt #${m.receiptNo}`, METHOD[String(m.method)] ?? m.method, m.bills ? `paid ${m.bills} bill${m.bills === 1 ? '' : 's'}` : null, num(m.advancePaisa) ? `${tk(m.advancePaisa)} kept as advance` : null, m.note].filter(Boolean).join(' · '), amount: num(m.amountPaisa), tone: 'ok' }
    case 'payment.reverse': return { title: `Payment reversed${f ? ` · ${f}` : ''}`, detail: [m.receiptNo ? `Receipt #${m.receiptNo}` : null, h.type(m.type) || null].filter(Boolean).join(' · '), amount: num(m.amountPaisa) != null ? -num(m.amountPaisa)! : null, tone: 'bad' }
    case 'credit.apply': return { title: `Advance used on new bills${f ? ` · ${f}` : ''}`, detail: [`From receipt #${m.receiptNo}`, h.type(m.type) || null].filter(Boolean).join(' · '), amount: num(m.amountPaisa), tone: 'info' }
    case 'bills.issue': return { title: `${m.auto ? 'Bills issued automatically' : 'Bills issued'} · ${per(m)}`, detail: [Array.isArray(m.types) ? (m.types as string[]).map(h.type).join(', ') : null, m.count != null ? `${m.count} bills` : null, num(m.creditPaisa) ? `${tk(m.creditPaisa)} paid from advances` : null].filter(Boolean).join(' · '), amount: num(m.totalPaisa), tone: 'info' }
    case 'bill.void': return { title: `${h.type(m.type)} bill cancelled${f ? ` · ${f}` : ''}`, detail: per(m), amount: num(m.amountPaisa) != null ? -num(m.amountPaisa)! : null, tone: 'bad' }
    case 'bill.amend': return { title: `${h.type(m.type) || 'Bill'} amount changed${f ? ` · ${f}` : ''}`, detail: [per(m), `${tk(m.from)} → ${tk(m.to)}`].filter(Boolean).join(' · '), tone: 'warn' }
    case 'bill.adhoc': return { title: `One-off ${h.type(m.type).toLowerCase() || ''} charge added${f ? ` · ${f}` : ''}`, detail: [per(m), m.note].filter(Boolean).join(' · '), amount: num(m.amountPaisa) }
    case 'bill.opening': return { title: `Old dues added${f ? ` · ${f}` : ''}`, detail: [h.type(m.type), m.note].filter(Boolean).join(' · '), amount: num(m.amountPaisa) }
    case 'usage.save': return { title: `${h.type(m.type)} units entered · ${per(m)}`, detail: m.rows != null ? `${m.rows} flats` : undefined }
    case 'total.save': return { title: `${h.type(m.type)} total bill entered · ${per(m)}`, amount: num(m.totalPaisa) }
    case 'expense.create': return { title: `Expense: ${m.title ?? ''}`, detail: [h.fund(m.fund) ? `from ${h.fund(m.fund)}` : null, m.payee ? `paid to ${m.payee}` : null].filter(Boolean).join(' · '), amount: num(m.amountPaisa) != null ? -num(m.amountPaisa)! : null, tone: 'warn' }
    case 'expense.void': return { title: `Expense removed${m.title ? `: ${m.title}` : ''}`, detail: h.fund(m.fund) ? `back to ${h.fund(m.fund)}` : undefined, amount: num(m.amountPaisa), tone: 'bad' }
    case 'fund.transfer': return { title: `Moved money ${h.fund(m.from)} → ${h.fund(m.to)}`, amount: num(m.amountPaisa), tone: 'info' }
    case 'fund.adjust': return { title: `${h.fund(m.fund)} fund adjusted`, amount: num(m.amountPaisa), tone: 'warn' }
    case 'fund.opening': return { title: `Opening balance ${m.replaced ? 'changed' : 'set'} · ${h.fund(m.fund)}`, amount: num(m.amountPaisa) }
    case 'rent.payout': return { title: `Rent paid to owner${f ? ` · ${f}` : ''}`, detail: [METHOD[String(m.method)] ?? m.method, m.note].filter(Boolean).join(' · '), amount: num(m.amountPaisa) != null ? -num(m.amountPaisa)! : null, tone: 'info' }
    case 'period.close': return { title: `${per(m) || 'Month'} closed`, tone: 'ok' }
    case 'period.reopen': return { title: `${per(m) || 'Month'} reopened`, tone: 'warn' }
    case 'flat.create': return { title: `Flat ${h.flat ?? ''} added` }
    case 'flat.bulk_create': return { title: `${m.count} flats added`, detail: m.from ? `${m.from} … ${m.to}` : undefined }
    case 'flat.update': return { title: `Flat ${h.flat ?? ''} updated`, detail: changes(m.changes) }
    case 'flat.delete': return { title: `Flat ${h.flat ?? ''} deleted`, tone: 'bad' }
    case 'module.create': return { title: `Bill type added: ${m.name}`, detail: MODE[String(m.mode)] }
    case 'module.update': {
      const a = (m.from ?? {}) as Meta, b = (m.to ?? {}) as Meta
      const diffs = [
        a.name !== b.name ? `name: ${a.name} → ${b.name}` : null,
        a.enabled !== b.enabled ? (b.enabled ? 'turned on' : 'turned off') : null,
        a.mode !== b.mode ? `billing: ${MODE[String(a.mode)]} → ${MODE[String(b.mode)]}` : null,
        a.occupiedPaisa !== undefined && String(a.occupiedPaisa) !== String(b.occupiedPaisa) ? `occupied: ${tk(a.occupiedPaisa)} → ${tk(b.occupiedPaisa)}` : null,
        a.vacantPaisa !== undefined && String(a.vacantPaisa) !== String(b.vacantPaisa) ? `vacant: ${tk(a.vacantPaisa)} → ${tk(b.vacantPaisa)}` : null,
        a.unitPricePaisa !== undefined && String(a.unitPricePaisa) !== String(b.unitPricePaisa) ? `unit price: ${tk(a.unitPricePaisa)} → ${tk(b.unitPricePaisa)}` : null,
      ].filter(Boolean)
      return { title: `Bill type changed: ${m.name ?? h.type(m.code)}`, detail: diffs.join(' · ') || 'No visible change', tone: a.enabled !== b.enabled && !b.enabled ? 'warn' : 'neutral' }
    }
    case 'module.archive': return { title: `Bill type archived: ${m.name ?? ''}`, tone: 'warn' }
    case 'module.restore': return { title: `Bill type restored: ${m.name ?? ''}` }
    case 'settings.due_day': return { title: 'Due day changed', detail: `${m.from ?? '—'} → ${m.to}` }
    case 'building.update': { const a = (m.from ?? {}) as Meta, b = (m.to ?? {}) as Meta; return { title: 'Building details changed', detail: [a.name !== b.name ? `name: ${a.name} → ${b.name}` : null, a.address !== b.address ? `address: ${a.address ?? '—'} → ${b.address ?? '—'}` : null].filter(Boolean).join(' · ') } }
    case 'setup.complete': return { title: 'Setup completed', tone: 'ok' }
    case 'user.create': return { title: `Account created: ${m.name}`, detail: [m.email, role(m.role)].filter(Boolean).join(' · ') }
    case 'user.update': return { title: `Account changed: ${m.name}`, detail: changes(m.changes) }
    case 'user.remove': return { title: `Account removed: ${m.name}`, detail: [m.email, role(m.role)].filter(Boolean).join(' · '), tone: 'bad' }
    case 'invite.create': return { title: `Invitation sent to ${m.email}`, detail: role(m.role) }
    case 'invite.resend': return { title: `Invitation re-sent to ${m.email}`, detail: role(m.role) }
    case 'invite.cancel': return { title: `Invitation cancelled for ${m.email}`, tone: 'warn' }
    case 'join.approve': return { title: `Join request approved: ${m.name ?? m.email}`, detail: role(m.role), tone: 'ok' }
    case 'join.reject': return { title: `Join request declined: ${m.name ?? m.email}`, tone: 'warn' }
    case 'notice.send': return { title: `Notice sent: ${m.subject}`, detail: m.everyone ? `to all residents (${m.recipients})` : `to ${m.recipients} resident${m.recipients === 1 ? '' : 's'}` }
    default: return { title: action.replace(/[._]/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) }
  }
}

const role = (r: unknown) => (r ? String(r).charAt(0) + String(r).slice(1).toLowerCase() : undefined)
function fmt(key: string | undefined, v: unknown) {
  if (v == null || v === '') return '—'
  if (key && /Paisa$/.test(key)) return money(Number(v))
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  if (key === 'occupancy') return String(v).replace('_', ' ').toLowerCase()
  return String(v)
}
