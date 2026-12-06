/** Billing-period arithmetic in Asia/Dhaka. Pure. */
import { getCurrentDhakaPeriod, getDhakaMonthRange } from '@/lib/finance/period'

export interface Period { year: number; month: number }

export const currentPeriod = (now = new Date()): Period => getCurrentDhakaPeriod(now)
export const periodOf = (d: Date): Period => getCurrentDhakaPeriod(d)
export const periodRange = (p: Period) => getDhakaMonthRange(p.year, p.month)
export const periodKey = (p: Period) => `${p.year}-${String(p.month).padStart(2, '0')}`

export function addMonths(p: Period, n: number): Period {
  const i = p.year * 12 + (p.month - 1) + n
  return { year: Math.floor(i / 12), month: (i % 12) + 1 }
}

export const comparePeriods = (a: Period, b: Period) => a.year - b.year || a.month - b.month

export function parsePeriod(s: string | null | undefined): Period | null {
  const m = /^(\d{4})-(\d{2})$/.exec(s ?? '')
  if (!m) return null
  const p = { year: Number(m[1]), month: Number(m[2]) }
  return p.month >= 1 && p.month <= 12 ? p : null
}

/** Due date: `dueDay` of the period month, 23:59:59 Dhaka. Clamped to the month's last day. */
export function dueDateFor(p: Period, dueDay: number): Date {
  const last = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate()
  const d = Math.min(Math.max(1, dueDay), last)
  return new Date(`${p.year}-${String(p.month).padStart(2, '0')}-${String(d).padStart(2, '0')}T23:59:59+06:00`)
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const periodLabel = (p: Period, short = false) => `${short ? MONTHS[p.month - 1].slice(0, 3) : MONTHS[p.month - 1]} ${p.year}`
