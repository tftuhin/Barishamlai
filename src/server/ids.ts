import { randomBytes } from 'node:crypto'

/** Short sortable id for ledger sources that have no table of their own (payouts, transfers…). */
export const createId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${randomBytes(6).toString('hex')}`
