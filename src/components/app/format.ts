/** Display formatting for the app. Amounts arrive as Number paisa. */

const group = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

/** ৳1,23,456 — shows paisa only when there are some (or when `exact`). */
export function money(paisa: number | null | undefined, opts: { exact?: boolean; sign?: boolean; compact?: boolean } = {}) {
  const p = Math.round(paisa ?? 0)
  const neg = p < 0
  const abs = Math.abs(p)
  const taka = Math.floor(abs / 100)
  const ps = abs % 100
  let body: string
  if (opts.compact && taka >= 100000) {
    body = taka >= 10000000 ? `${(taka / 10000000).toFixed(taka >= 100000000 ? 0 : 1)} Cr` : `${(taka / 100000).toFixed(taka >= 1000000 ? 0 : 1)} L`
  } else {
    body = group.format(taka) + (ps || opts.exact ? `.${String(ps).padStart(2, '0')}` : '')
  }
  const sign = neg ? '−' : opts.sign && p > 0 ? '+' : ''
  return `${sign}৳${body}`
}

/** Paisa → editable taka string ("1250.5" → "1250.50"). */
export const takaInput = (paisa: number | null | undefined) => (paisa == null ? '' : (paisa / 100).toFixed(paisa % 100 ? 2 : 0))

export const pct = (r: number | null | undefined, digits = 0) => (r == null ? '—' : `${(r * 100).toFixed(digits)}%`)

export function date(d: Date | string | null | undefined, style: 'short' | 'long' = 'short') {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-GB', {
    timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', ...(style === 'long' || new Date(d).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  })
}

export function relDays(d: Date | string) {
  const days = Math.round((Date.now() - new Date(d).getTime()) / 86_400_000)
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days > 0) return `${days}d ago`
  return `in ${-days}d`
}

export const METHOD_LABEL: Record<string, string> = {
  CASH: 'Cash', BKASH: 'bKash', NAGAD: 'Nagad', BANK_TRANSFER: 'Bank transfer', CARD: 'Card', ADJUSTMENT: 'Adjustment', LEGACY_IMPORT: 'Imported',
}
export const TYPE_LABEL: Record<string, string> = {
  RENT: 'Rent', SERVICE_CHARGE: 'Service charge', WATER: 'Water', GAS: 'Gas', GARBAGE: 'Garbage', COMMUNITY_SECURITY: 'Security', ELECTRICITY: 'Electricity',
}
export const FUND_LABEL: Record<string, string> = {
  SERVICE_CHARGE: 'Service charge', WATER: 'Water', GAS: 'Gas', GARBAGE: 'Garbage', COMMUNITY_SECURITY: 'Security', GENERAL: 'General', RENT: 'Rent (owners)',
}
export const OCC_LABEL: Record<string, string> = {
  TENANT_OCCUPIED: 'Tenant', OWNER_OCCUPIED: 'Owner lives here', VACANT: 'Vacant', MERGED: 'Merged',
}

/** Flat-number order: floor first, then natural order of the number ("2A" < "2B" < "10A"). */
export const byFlatNo = (a: { unit?: string; number?: string; floor?: number }, b: { unit?: string; number?: string; floor?: number }) =>
  (a.floor ?? 0) - (b.floor ?? 0) || String(a.unit ?? a.number).localeCompare(String(b.unit ?? b.number), 'en', { numeric: true })
