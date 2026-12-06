/**
 * Shared server plumbing for the v2 service layer: errors, the acting user, transactions,
 * the ledger write path and period locks. Every money write in the app goes through here.
 */
import { Prisma, type LedgerKind } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { periodOf, type Period } from './domain/periods'

export type Tx = Prisma.TransactionClient

export class DomainError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}
export const fail = (message: string, status = 400): never => { throw new DomainError(message, status) }

/** Interactive transaction with sane limits for money writes. */
export function tx<T>(fn: (t: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000, maxWait: 10_000 })
}

// ── Periods & ledger ───────────────────────────────────────────────────────
export async function assertPeriodOpen(t: Tx, buildingId: string, p: Period, what = 'post to') {
  const bp = await t.billingPeriod.findUnique({ where: { buildingId_year_month: { buildingId, year: p.year, month: p.month } }, select: { status: true } })
  if (bp?.status === 'CLOSED') fail(`${String(p.month).padStart(2, '0')}/${p.year} is closed. Reopen it before you ${what} it.`, 409)
}

/** The fund a bill's money goes into: every charge module has its own fund, named by its code. */
export function fundOfBill(type: string): string {
  return type === 'ELECTRICITY' ? 'GENERAL' : type
}

export interface LedgerPost {
  buildingId: string
  fund: string
  kind: LedgerKind
  amountPaisa: bigint
  occurredAt: Date
  period?: Period // defaults to the Dhaka month of occurredAt
  unitId?: string | null
  sourceType: string
  sourceId: string
  memo?: string | null
  createdById?: string | null
  reversesId?: string | null
  idempotencyKey?: string | null
}

/** The only function that writes LedgerEntry rows. */
export async function postLedger(t: Tx, e: LedgerPost) {
  if (e.amountPaisa === 0n) return null
  const p = e.period ?? periodOf(e.occurredAt)
  await assertPeriodOpen(t, e.buildingId, p)
  return t.ledgerEntry.create({
    data: {
      buildingId: e.buildingId, fund: e.fund, kind: e.kind, amountPaisa: e.amountPaisa, occurredAt: e.occurredAt,
      periodYear: p.year, periodMonth: p.month, unitId: e.unitId ?? null, sourceType: e.sourceType, sourceId: e.sourceId,
      memo: e.memo ?? null, createdById: e.createdById ?? null, reversesId: e.reversesId ?? null, idempotencyKey: e.idempotencyKey ?? null,
    },
  })
}

/** Posts the exact opposite of an entry. Each entry can be reversed once. */
export async function reverseLedger(t: Tx, entryId: string, actorId: string, memo: string, at = new Date()) {
  const orig = await t.ledgerEntry.findUnique({ where: { id: entryId } })
  if (!orig) return null
  return postLedger(t, {
    buildingId: orig.buildingId, fund: orig.fund, kind: 'REVERSAL', amountPaisa: -orig.amountPaisa, occurredAt: at,
    unitId: orig.unitId, sourceType: orig.sourceType, sourceId: orig.sourceId, memo, createdById: actorId, reversesId: orig.id,
  })
}

/** Writes one entry to the building's activity log. Works inside a transaction or with the plain client. */
export async function audit(t: Pick<Tx, 'auditLog'>, a: { buildingId: string; actorId: string; action: string; entityType: string; entityId: string; reason?: string; meta?: unknown }) {
  await t.auditLog.create({
    data: {
      buildingId: a.buildingId, actorUserId: a.actorId, action: a.action, entityType: a.entityType, entityId: a.entityId,
      reason: a.reason ?? null, metadataRedacted: a.meta === undefined ? null : JSON.stringify(a.meta, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)),
    },
  })
}

/** Parses user-entered taka ("1,250.50") into paisa. Rejects junk and more than 2 decimals. */
export function parseTaka(input: unknown, { allowZero = false, allowNegative = false } = {}): bigint {
  const s = String(input ?? '').replace(/[,\s৳]/g, '')
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) fail('Enter an amount in taka, e.g. 1250 or 1250.50')
  const neg = s.startsWith('-')
  const [i, f = ''] = s.replace('-', '').split('.')
  const v = BigInt(i) * 100n + BigInt((f + '00').slice(0, 2))
  const out = neg ? -v : v
  if (!allowNegative && out < 0n) fail('Amount cannot be negative')
  if (!allowZero && out === 0n) fail('Amount must be more than zero')
  return out
}
