import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { computeCharges, usageAmountPaisa, type ChargeModuleDef, type ChargeUnit } from '../src/server/domain/charges'
import { agingBucket, agingSummary, billStatus, collectionRate, fifoOrder, planAllocation, type OpenBill } from '../src/server/domain/receivables'
import { addMonths, dueDateFor, parsePeriod } from '../src/server/domain/periods'

const mod = (code: string, mode: ChargeModuleDef['mode'], extra: Partial<ChargeModuleDef> = {}): ChargeModuleDef => ({
  code, name: code, mode, occupiedPaisa: 0n, vacantPaisa: 0n, unitPricePaisa: 0n, unitLabel: null, ...extra,
})
const RENT = mod('RENT', 'RENT')
const SC = mod('SERVICE_CHARGE', 'FIXED', { occupiedPaisa: 300000n, vacantPaisa: 150000n })
const WATER = mod('WATER', 'SPLIT', { name: 'Water' })
const GAS = mod('GAS', 'METERED', { unitPricePaisa: 2250n, unitLabel: 'm³' })
const LIFT = mod('C_LIFT_AB12', 'FIXED', { occupiedPaisa: 50000n })
const unit = (id: string, occupancy: ChargeUnit['occupancy'], extra: Partial<ChargeUnit> = {}): ChargeUnit => ({
  id, number: id, floor: Number(id[0]), occupancy, monthlyRentPaisa: 1500000n, serviceChargePaisa: null, rentManaged: true, ...extra,
})
const units = [
  unit('1A', 'TENANT_OCCUPIED'), unit('1B', 'OWNER_OCCUPIED'), unit('2A', 'VACANT'),
  unit('2B', 'MERGED'), unit('3A', 'TENANT_OCCUPIED', { rentManaged: false, serviceChargePaisa: 450000n }),
]
const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n)

describe('charges', () => {
  test('rent only for tenant-occupied flats whose rent is managed', () => {
    const { charges } = computeCharges({ units, modules: [RENT] })
    assert.deepEqual(charges.map((c) => c.unitId), ['1A'])
  })

  test('service charge: override, vacant and occupied rates; merged flats skipped', () => {
    const { charges } = computeCharges({ units, modules: [SC] })
    assert.deepEqual(Object.fromEntries(charges.map((c) => [c.unitId, c.amountPaisa])), { '1A': 300000n, '1B': 300000n, '2A': 150000n, '3A': 450000n })
  })

  test('custom fixed type: occupied rate only, vacant not billed, own code as type', () => {
    const { charges } = computeCharges({ units, modules: [LIFT] })
    assert.deepEqual(charges.map((c) => [c.unitId, c.type, c.amountPaisa]), [['1A', 'C_LIFT_AB12', 50000n], ['1B', 'C_LIFT_AB12', 50000n], ['3A', 'C_LIFT_AB12', 50000n]])
  })

  test('fixed type with no amount set is an issue', () => {
    const { charges, issues } = computeCharges({ units, modules: [mod('GARBAGE', 'FIXED')] })
    assert.equal(charges.length, 0)
    assert.equal(issues.length, 1)
  })

  test('split leaves no paisa behind', () => {
    const { charges } = computeCharges({ units, modules: [WATER], totals: { WATER: 1000037n } })
    assert.equal(charges.length, 3) // 1A, 1B, 3A occupied
    assert.equal(sum(charges.map((c) => c.amountPaisa)), 1000037n)
    assert.deepEqual(charges.map((c) => c.amountPaisa), [333346n, 333346n, 333345n])
  })

  test('split without a total bill is an issue, not a zero bill', () => {
    const { charges, issues } = computeCharges({ units, modules: [WATER] })
    assert.equal(charges.length, 0)
    assert.equal(issues.length, 1)
  })

  test('metered: units × price, typed amount wins, 0 units no bill, missing occupied flat reported', () => {
    const { charges, issues } = computeCharges({
      units, modules: [GAS],
      usage: { GAS: { '1A': { units: 23.5, amountPaisa: null }, '1B': { units: 0, amountPaisa: null }, '2A': { units: 2, amountPaisa: 99900n } } },
    })
    assert.deepEqual(charges.map((c) => [c.unitId, c.amountPaisa, c.usageUnits]), [['1A', 52875n, 23.5], ['2A', 99900n, 2]]) // 23.5 × 22.50
    assert.equal(issues.length, 1) // 3A missing
  })

  test('metered without a unit price needs typed amounts', () => {
    const { charges, issues } = computeCharges({ units: [unit('1A', 'OWNER_OCCUPIED')], modules: [mod('C_GEN_X1', 'METERED')], usage: { C_GEN_X1: { '1A': { units: 4, amountPaisa: null } } } })
    assert.equal(charges.length, 0)
    assert.equal(issues.length, 1)
  })

  test('usage rounding is half-up', () => {
    assert.equal(usageAmountPaisa(0.333, 2250n), 749n) // 749.25
    assert.equal(usageAmountPaisa(1.002, 250n), 251n) // 250.5 → 251
  })

  test('only the modules passed in are billed', () => {
    const { charges } = computeCharges({ units, modules: [] })
    assert.equal(charges.length, 0)
  })
})

const bill = (id: string, month: number, amount: bigint, paid = 0n, extra: Partial<OpenBill> = {}): OpenBill => ({
  id, type: 'SERVICE_CHARGE', kind: 'REGULAR', year: 2026, month, dueDate: new Date(Date.UTC(2026, month - 1, 10)), amountPaisa: amount, paidPaisa: paid, ...extra,
})

describe('receivables', () => {
  test('status from amounts', () => {
    assert.equal(billStatus(100n, 0n), 'OPEN')
    assert.equal(billStatus(100n, 40n), 'PARTIAL')
    assert.equal(billStatus(100n, 100n), 'PAID')
    assert.equal(billStatus(100n, 100n, true), 'VOID')
  })

  test('FIFO: opening arrears first, then oldest period, service before rent', () => {
    const bills = [
      bill('rent-may', 5, 100n, 0n, { type: 'RENT' }), bill('sc-may', 5, 100n), bill('sc-apr', 4, 100n),
      bill('ob', 12, 100n, 0n, { kind: 'OPENING', year: 2025 }),
    ]
    assert.deepEqual(fifoOrder(bills).map((b) => b.id), ['ob', 'sc-apr', 'sc-may', 'rent-may'])
  })

  test('allocation pays oldest first, partials the last, credits the rest', () => {
    const plan = planAllocation(250n, [bill('b', 5, 100n), bill('a', 4, 100n, 30n)])
    assert.deepEqual(plan.allocations, [{ billId: 'a', amountPaisa: 70n }, { billId: 'b', amountPaisa: 100n }])
    assert.equal(plan.creditPaisa, 80n)
  })

  test('allocation restricted to chosen bills', () => {
    const plan = planAllocation(100n, [bill('a', 4, 100n), bill('b', 5, 100n)], ['b'])
    assert.deepEqual(plan.allocations, [{ billId: 'b', amountPaisa: 100n }])
    assert.equal(plan.creditPaisa, 0n)
  })

  test('allocation rejects non-positive amounts', () => {
    assert.throws(() => planAllocation(0n, []))
  })

  test('aging buckets', () => {
    const asOf = new Date(Date.UTC(2026, 6, 1))
    assert.equal(agingBucket(new Date(Date.UTC(2026, 6, 5)), asOf), 'current')
    assert.equal(agingBucket(new Date(Date.UTC(2026, 5, 20)), asOf), 'd1_30')
    assert.equal(agingBucket(new Date(Date.UTC(2026, 0, 1)), asOf), 'd90p')
    const s = agingSummary([bill('a', 6, 100n, 40n), bill('b', 1, 50n)], asOf)
    assert.equal(s.d1_30, 60n)
    assert.equal(s.d90p, 50n)
  })

  test('collection rate', () => {
    assert.equal(collectionRate(0n, 0n), null)
    assert.equal(collectionRate(1000n, 875n), 0.875)
    assert.equal(collectionRate(100n, 150n), 1)
  })
})

describe('periods', () => {
  test('month arithmetic crosses years', () => {
    assert.deepEqual(addMonths({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 })
    assert.deepEqual(addMonths({ year: 2026, month: 1 }, -1), { year: 2025, month: 12 })
  })
  test('due date clamps to month end, Dhaka time', () => {
    assert.equal(dueDateFor({ year: 2026, month: 2 }, 31).toISOString(), '2026-02-28T17:59:59.000Z')
  })
  test('parse', () => {
    assert.deepEqual(parsePeriod('2026-07'), { year: 2026, month: 7 })
    assert.equal(parsePeriod('2026-13'), null)
  })
})
