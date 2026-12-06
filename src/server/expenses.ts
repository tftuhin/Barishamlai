/** Expenses — money spent from a fund. Never edited in place: void and re-enter, so the ledger stays honest. */
import type { ExpenseCategory, ServiceExpenseCategory } from '@prisma/client'
import { periodOf } from './domain/periods'
import { audit, fail, postLedger, reverseLedger, type Tx } from './core'
import { buildingFunds } from './funds'

export interface ExpenseInput {
  buildingId: string
  title: string
  amountPaisa: bigint
  fund: string // any fund except RENT
  category: ExpenseCategory
  serviceCategory?: ServiceExpenseCategory | null
  date: Date
  payee?: string | null
  description?: string | null
  actorId: string
}

export async function createExpense(t: Tx, i: ExpenseInput) {
  if (!i.title.trim()) fail('Give the expense a short title')
  if (i.amountPaisa <= 0n) fail('Amount must be more than zero')
  if (i.date.getTime() > Date.now() + 86_400_000) fail('The expense date cannot be in the future')
  if (i.fund === 'RENT' || !(await buildingFunds(i.buildingId, t)).includes(i.fund)) fail('Choose the fund the money comes from')
  const p = periodOf(i.date)
  const e = await t.expense.create({
    data: {
      buildingId: i.buildingId, title: i.title.trim(), amountPaisa: i.amountPaisa, fund: i.fund, category: i.category,
      serviceCategory: i.serviceCategory ?? null, date: i.date, month: p.month, year: p.year,
      payee: i.payee?.trim() || null, description: i.description?.trim() || null, createdById: i.actorId,
    },
  })
  await postLedger(t, {
    buildingId: i.buildingId, fund: i.fund, kind: 'EXPENSE', amountPaisa: -i.amountPaisa, occurredAt: i.date, period: p,
    sourceType: 'Expense', sourceId: e.id, memo: e.title, createdById: i.actorId, idempotencyKey: `expense:${e.id}`,
  })
  await audit(t, { buildingId: i.buildingId, actorId: i.actorId, action: 'expense.create', entityType: 'Expense', entityId: e.id, meta: { title: e.title, amountPaisa: i.amountPaisa, fund: i.fund, category: i.category, payee: e.payee ?? undefined, date: i.date } })
  return e
}

export async function voidExpense(t: Tx, buildingId: string, expenseId: string, reason: string, actorId: string) {
  if (reason.trim().length < 3) fail('Say why this expense is being removed')
  const e = await t.expense.findFirst({ where: { id: expenseId, buildingId } })
  if (!e) fail('Expense not found', 404)
  if (e!.voidedAt) fail('Already removed', 409)
  const entry = await t.ledgerEntry.findFirst({ where: { sourceType: 'Expense', sourceId: e!.id, kind: 'EXPENSE' } })
  if (entry) await reverseLedger(t, entry.id, actorId, `Expense removed: ${reason.trim()}`)
  await t.expense.update({ where: { id: e!.id }, data: { voidedAt: new Date(), voidReason: reason.trim() } })
  await audit(t, { buildingId, actorId, action: 'expense.void', entityType: 'Expense', entityId: e!.id, reason, meta: { amountPaisa: e!.amountPaisa, title: e!.title, fund: e!.fund } })
}
