/**
 * Charge modules — the bill types a building collects. Built-in ones (rent, service charge, gas,
 * water, garbage, security) exist for every building; admins add their own (lift maintenance,
 * generator, parking …). Each module's code is its bill type and its fund.
 */
import type { ChargeMode } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { BUILT_IN, isManualMode } from './domain/charges'
import { audit, fail, type Tx } from './core'

type Db = Tx | typeof prisma

const DEFAULTS: { code: (typeof BUILT_IN)[number]; name: string; mode: ChargeMode; enabled: boolean; unitLabel: string | null; sortOrder: number }[] = [
  { code: 'SERVICE_CHARGE', name: 'Service charge', mode: 'FIXED', enabled: true, unitLabel: null, sortOrder: 10 },
  { code: 'RENT', name: 'Rent', mode: 'RENT', enabled: true, unitLabel: null, sortOrder: 20 },
  { code: 'WATER', name: 'Water', mode: 'SPLIT', enabled: false, unitLabel: null, sortOrder: 30 },
  { code: 'GAS', name: 'Gas', mode: 'METERED', enabled: true, unitLabel: 'm³', sortOrder: 40 },
  { code: 'GARBAGE', name: 'Garbage', mode: 'FIXED', enabled: false, unitLabel: null, sortOrder: 50 },
  { code: 'COMMUNITY_SECURITY', name: 'Security', mode: 'FIXED', enabled: false, unitLabel: null, sortOrder: 60 },
]

/** Funds that always exist, besides one per module. GENERAL is the reserve; RENT belongs to owners. */
export const FIXED_FUNDS = ['GENERAL'] as const

export type ModuleRow = Awaited<ReturnType<typeof loadModules>>[number]

async function loadModules(db: Db, buildingId: string) {
  return db.chargeModule.findMany({ where: { buildingId }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] })
}

/** All modules of a building (archived included), creating the built-in ones if missing. */
export async function getModules(buildingId: string, db: Db = prisma) {
  let rows = await loadModules(db, buildingId)
  const have = new Set(rows.map((r) => r.code))
  const missing = DEFAULTS.filter((d) => !have.has(d.code))
  if (missing.length) {
    await db.chargeModule.createMany({ skipDuplicates: true, data: missing.map((d) => ({ buildingId, builtIn: true, ...d })) })
    rows = await loadModules(db, buildingId)
  }
  return rows
}

/** Modules in use: enabled and not archived. */
export const activeModules = <T extends { enabled: boolean; archivedAt: Date | null }>(rows: T[]) => rows.filter((m) => m.enabled && !m.archivedAt)

/**
 * Codes of bill types that are turned off or archived. These are hidden everywhere in the app
 * (dues, collections, funds, reports, payment forms) but nothing is deleted: turning the type
 * back on shows its bills, payments and fund again.
 */
export const hiddenCodes = (rows: { code: string; enabled: boolean; archivedAt: Date | null }[]) => rows.filter((m) => !m.enabled || m.archivedAt).map((m) => m.code)
export async function hiddenTypes(buildingId: string, db: Db = prisma) {
  return hiddenCodes(await getModules(buildingId, db))
}

/** Plain, client-safe view of modules (no BigInt). */
export function moduleInfo(rows: ModuleRow[]) {
  return rows.map((m) => ({
    id: m.id, code: m.code, name: m.name, builtIn: m.builtIn, enabled: m.enabled, archived: !!m.archivedAt, mode: m.mode,
    occupied: Number(m.occupiedPaisa), vacant: Number(m.vacantPaisa), unitPrice: Number(m.unitPricePaisa), unitLabel: m.unitLabel,
    manual: isManualMode(m.mode),
  }))
}
export type ModuleInfo = ReturnType<typeof moduleInfo>[number]

/** Fund codes of a building: one per module that has ever existed, plus General and Rent. */
export function fundCodes(rows: { code: string; mode: ChargeMode }[]) {
  const mods = rows.filter((m) => m.mode !== 'RENT').map((m) => m.code)
  return [...mods, 'GENERAL', 'RENT']
}

export function fundLabelOf(rows: { code: string; name: string }[], code: string) {
  if (code === 'GENERAL') return 'General'
  if (code === 'RENT') return 'Rent (owners)'
  return rows.find((m) => m.code === code)?.name ?? code
}

export function typeLabelOf(rows: { code: string; name: string }[], code: string) {
  return rows.find((m) => m.code === code)?.name ?? code
}

export interface ModuleInput {
  name: string
  mode: ChargeMode
  enabled: boolean
  occupiedPaisa: bigint
  vacantPaisa: bigint
  unitPricePaisa: bigint
  unitLabel: string | null
}

function validate(i: ModuleInput, builtInCode?: string) {
  const name = i.name.trim()
  if (name.length < 2) fail('Give the bill type a name')
  if (name.length > 40) fail('Keep the name under 40 characters')
  if (builtInCode === 'RENT' && i.mode !== 'RENT') fail('Rent is always billed from each flat’s own rent')
  if (builtInCode !== 'RENT' && i.mode === 'RENT') fail('Choose fixed, metered or split')
  if (i.occupiedPaisa < 0n || i.vacantPaisa < 0n || i.unitPricePaisa < 0n) fail('Amounts cannot be negative')
  return { ...i, name, unitLabel: i.unitLabel?.trim() || null }
}

function codeFor(name: string) {
  const slug = name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18) || 'BILL'
  return `C_${slug}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}

export async function createModule(t: Tx, buildingId: string, i: ModuleInput, actorId: string) {
  const v = validate(i)
  const rows = await getModules(buildingId, t)
  if (rows.some((m) => !m.archivedAt && m.name.toLowerCase() === v.name.toLowerCase())) fail(`There is already a bill type called ${v.name}`, 409)
  const m = await t.chargeModule.create({
    data: { buildingId, code: codeFor(v.name), builtIn: false, sortOrder: 100 + rows.length, ...v },
  })
  await audit(t, { buildingId, actorId, action: 'module.create', entityType: 'ChargeModule', entityId: m.id, meta: { code: m.code, name: m.name, mode: m.mode } })
  return m
}

export async function updateModule(t: Tx, buildingId: string, id: string, i: ModuleInput, actorId: string) {
  const m = await t.chargeModule.findFirst({ where: { id, buildingId } })
  if (!m) fail('Bill type not found', 404)
  if (m!.archivedAt) fail('This bill type is archived. Restore it first.', 409)
  const v = validate(i, m!.builtIn ? m!.code : undefined)
  const clash = await t.chargeModule.findFirst({ where: { buildingId, archivedAt: null, id: { not: id }, name: { equals: v.name, mode: 'insensitive' } } })
  if (clash) fail(`There is already a bill type called ${v.name}`, 409)
  await t.chargeModule.update({ where: { id }, data: v })
  await audit(t, { buildingId, actorId, action: 'module.update', entityType: 'ChargeModule', entityId: id, meta: { name: v.name, code: m!.code, from: { name: m!.name, mode: m!.mode, enabled: m!.enabled, occupiedPaisa: m!.occupiedPaisa, vacantPaisa: m!.vacantPaisa, unitPricePaisa: m!.unitPricePaisa }, to: { name: v.name, mode: v.mode, enabled: v.enabled, occupiedPaisa: v.occupiedPaisa, vacantPaisa: v.vacantPaisa, unitPricePaisa: v.unitPricePaisa } } })
}

/** Custom types are archived, never deleted: their bills, payments and fund history stay. */
export async function archiveModule(t: Tx, buildingId: string, id: string, archived: boolean, actorId: string) {
  const m = await t.chargeModule.findFirst({ where: { id, buildingId } })
  if (!m) fail('Bill type not found', 404)
  if (m!.builtIn) fail('Built-in bill types can be turned off, not archived', 409)
  await t.chargeModule.update({ where: { id }, data: { archivedAt: archived ? new Date() : null, enabled: archived ? false : m!.enabled } })
  await audit(t, { buildingId, actorId, action: archived ? 'module.archive' : 'module.restore', entityType: 'ChargeModule', entityId: id, meta: { name: m!.name, code: m!.code } })
}
