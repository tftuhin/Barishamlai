/**
 * Monthly charge calculation — pure, deterministic, paisa-exact. No database access.
 *
 * Every bill type is a charge module (built-in or custom). How a module bills is its mode:
 *   • RENT     tenant-occupied flats whose rent the committee manages, the flat's own rent > 0.
 *   • FIXED    every flat: occupied or vacant rate (vacant 0 = vacant flats not billed). Service
 *              charge also honours the flat's own override. Issued automatically on the 1st.
 *   • METERED  units used this month × unit price, half-up to the paisa — or the amount typed for
 *              the flat. Every occupied flat needs an entry (0 = nothing used, no bill).
 *   • SPLIT    the month's total bill divided evenly across occupied flats; remainder paisa go one
 *              each to the first flats, so the parts always add up to the bill exactly.
 * MERGED flats are billed through the flat they are merged into; they get no bills of their own.
 */
import { allocatePaisaEvenly } from '@/lib/finance/money'

export type Occupancy = 'OWNER_OCCUPIED' | 'TENANT_OCCUPIED' | 'VACANT' | 'MERGED'
export type ChargeMode = 'RENT' | 'FIXED' | 'METERED' | 'SPLIT'

/** Built-in module codes. Custom modules use `C_…` codes. Each code is also its fund. */
export const BUILT_IN = ['SERVICE_CHARGE', 'RENT', 'WATER', 'GAS', 'GARBAGE', 'COMMUNITY_SECURITY'] as const

/** Modes that need the admin to enter something each month (the rest are issued automatically). */
export const isManualMode = (m: ChargeMode) => m === 'METERED' || m === 'SPLIT'

export interface ChargeUnit {
  id: string
  number: string
  floor: number
  occupancy: Occupancy
  monthlyRentPaisa: bigint
  serviceChargePaisa: bigint | null
  rentManaged: boolean
}

export interface ChargeModuleDef {
  code: string
  name: string
  mode: ChargeMode
  occupiedPaisa: bigint
  vacantPaisa: bigint
  unitPricePaisa: bigint
  unitLabel: string | null
}

/** One flat's monthly input for a METERED module. `amountPaisa` (if set) is billed as typed. */
export interface UsageEntry { units: number | null; amountPaisa: bigint | null }

export interface ChargeInput {
  units: ChargeUnit[]
  modules: ChargeModuleDef[]
  /** METERED input: code → unitId → entry */
  usage?: Record<string, Record<string, UsageEntry>>
  /** SPLIT input: code → the month's total bill */
  totals?: Record<string, bigint | null>
}

export interface Charge {
  unitId: string
  type: string
  amountPaisa: bigint
  usageUnits?: number
  basis: string // human explanation shown in the preview
}

export interface ChargeIssue { unitId: string | null; type: string; message: string }

export const isOccupied = (o: Occupancy) => o === 'OWNER_OCCUPIED' || o === 'TENANT_OCCUPIED'

/** Natural flat order: floor, then number (1A, 1B, 2A…). Keeps split remainders stable. */
export function sortUnits<T extends { floor: number; number: string }>(units: T[]): T[] {
  return [...units].sort((a, b) => a.floor - b.floor || a.number.localeCompare(b.number, 'en', { numeric: true }))
}

/** Half-up rounding of a decimal unit count × integer paisa price. Units have ≤ 3 decimals. */
export function usageAmountPaisa(units: number, pricePaisa: bigint): bigint {
  const milli = BigInt(Math.round(units * 1000))
  const raw = milli * pricePaisa
  const q = raw / 1000n, r = raw % 1000n
  return r * 2n >= 1000n ? q + 1n : q
}
/** @deprecated name kept for older callers */
export const gasAmountPaisa = usageAmountPaisa

const fmtUnits = (u: number) => String(Math.round(u * 1000) / 1000)

export function computeCharges(input: ChargeInput): { charges: Charge[]; issues: ChargeIssue[] } {
  const units = sortUnits(input.units.filter((u) => u.occupancy !== 'MERGED'))
  const occupied = units.filter((u) => isOccupied(u.occupancy))
  const charges: Charge[] = []
  const issues: ChargeIssue[] = []

  for (const m of input.modules) {
    const type = m.code
    switch (m.mode) {
      case 'RENT':
        for (const u of units) {
          if (u.occupancy !== 'TENANT_OCCUPIED' || !u.rentManaged || u.monthlyRentPaisa <= 0n) continue
          charges.push({ unitId: u.id, type, amountPaisa: u.monthlyRentPaisa, basis: 'Monthly rent' })
        }
        break

      case 'FIXED': {
        const useOverride = type === 'SERVICE_CHARGE'
        const anyOverride = useOverride && units.some((u) => u.serviceChargePaisa != null && u.serviceChargePaisa > 0n)
        if (m.occupiedPaisa <= 0n && m.vacantPaisa <= 0n && !anyOverride) { issues.push({ unitId: null, type, message: 'Amount per flat is not set' }); break }
        for (const u of units) {
          const vacant = u.occupancy === 'VACANT'
          const own = useOverride ? u.serviceChargePaisa : null
          const amt = own ?? (vacant ? m.vacantPaisa : m.occupiedPaisa)
          if (amt <= 0n) continue
          charges.push({ unitId: u.id, type, amountPaisa: amt, basis: own != null ? 'Flat-specific amount' : vacant ? 'Vacant flat rate' : 'Occupied flat rate' })
        }
        break
      }

      case 'METERED': {
        const entries = input.usage?.[type] ?? {}
        const unitWord = m.unitLabel || 'units'
        // Occupied flats must have an entry; vacant flats are billed only if something was entered
        const billable = units.filter((u) => isOccupied(u.occupancy) || entries[u.id])
        for (const u of billable) {
          const e = entries[u.id]
          if (!e || (e.units == null && e.amountPaisa == null)) { issues.push({ unitId: u.id, type, message: `Units used missing for flat ${u.number}` }); continue }
          if (e.units != null && (!Number.isFinite(e.units) || e.units < 0)) { issues.push({ unitId: u.id, type, message: `Units for flat ${u.number} must be 0 or more` }); continue }
          if (e.amountPaisa != null) {
            if (e.amountPaisa < 0n) { issues.push({ unitId: u.id, type, message: `Amount for flat ${u.number} cannot be negative` }); continue }
            if (e.amountPaisa === 0n) continue
            charges.push({ unitId: u.id, type, amountPaisa: e.amountPaisa, usageUnits: e.units ?? undefined, basis: e.units != null ? `${fmtUnits(e.units)} ${unitWord} · amount entered` : 'Amount entered' })
            continue
          }
          const used = Math.round(e.units! * 1000) / 1000
          if (used === 0) continue // nothing used: no bill
          if (m.unitPricePaisa <= 0n) { issues.push({ unitId: null, type, message: 'Unit price is not set — set it, or type each flat’s amount' }); break }
          charges.push({ unitId: u.id, type, amountPaisa: usageAmountPaisa(used, m.unitPricePaisa), usageUnits: used, basis: `${fmtUnits(used)} ${unitWord} × unit price` })
        }
        break
      }

      case 'SPLIT': {
        const total = input.totals?.[type] ?? null
        if (total == null || total <= 0n) { issues.push({ unitId: null, type, message: `Enter this month’s total ${m.name.toLowerCase()} bill to split it` }); break }
        if (occupied.length === 0) { issues.push({ unitId: null, type, message: 'No occupied flats to share the bill' }); break }
        const parts = allocatePaisaEvenly(total, occupied.length)
        occupied.forEach((u, i) => charges.push({ unitId: u.id, type, amountPaisa: parts[i], basis: `Total bill ÷ ${occupied.length} occupied flats` }))
        break
      }
    }
  }
  return { charges, issues }
}
