// @ts-nocheck — runs against the LEGACY Prisma client (generated from .devdb/legacy/schema.prisma), not v2.
/**
 * Legacy fixture generator — fills a DEV database (legacy schema) with data shaped like production:
 * a year of bills across all modules, legacy "status=PAID" bills with no ledger rows, ledger-backed
 * payments, a partial payment, a reverted payment, expenses per fund, opening balances, a merged unit,
 * owner-occupied and vacant flats.
 *
 * Run ONLY against the dev DB:  . .devdb/env.sh && npx tsx scripts/redesign/seed-legacy.ts
 * Must be executed with the Prisma client generated from .devdb/legacy.schema.prisma.
 */
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? '')) {
  console.error('Refusing to seed: DATABASE_URL is not a local dev database.')
  process.exit(1)
}

// Deterministic PRNG so every migration test starts from identical data
let seed = 42
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]

const NOW = new Date('2026-12-03T10:00:00+06:00')
const months: { m: number; y: number }[] = []
for (let i = 12; i >= 0; i--) {
  const d = new Date(NOW.getFullYear(), NOW.getMonth() - i, 1)
  months.push({ m: d.getMonth() + 1, y: d.getFullYear() })
}

const FIRST = ['Rahim', 'Karim', 'Farida', 'Sultana', 'Mizanur', 'Nasrin', 'Arif', 'Taslima', 'Jamal', 'Rokeya', 'Shafiq', 'Moushumi', 'Habib', 'Laila', 'Tanvir', 'Shirin']
const LAST = ['Hossain', 'Rahman', 'Islam', 'Ahmed', 'Begum', 'Khan', 'Chowdhury', 'Akter', 'Uddin', 'Sarkar']

async function wipe() {
  // child → parent order
  await prisma.$executeRawUnsafe(`TRUNCATE "PaymentAllocation","Payment","FinancialEvent","Adjustment","PeriodClose","MeterReading","AuditLog","Receipt","Bill","Expense","MonthlySetup","UnitOpeningBalance","FundBalance","MessageRecipient","Message","Invitation","JoinRequest","UserBuilding","MultiPropertyRequest","SubscriptionPayment","Unit","BuildingConfig","User","Building" CASCADE`)
}

type Spec = {
  id: string; name: string; floors: number; perFloor: number
  modules: { sc: boolean; gas: boolean; water: boolean; garbage: boolean; cs: boolean }
  rates: { scOcc: number; scVac: number; garbage: number; cs: number; gasPerM3: number }
}

const BUILDINGS: Spec[] = [
  { id: 'bld-octova', name: 'Octova Tower', floors: 6, perFloor: 4, modules: { sc: true, gas: true, water: true, garbage: true, cs: true }, rates: { scOcc: 3000, scVac: 1500, garbage: 200, cs: 300, gasPerM3: 22.5 } },
  { id: 'bld-greenview', name: 'Green View Residences', floors: 4, perFloor: 2, modules: { sc: true, gas: false, water: false, garbage: false, cs: false }, rates: { scOcc: 2500, scVac: 1000, garbage: 0, cs: 0, gasPerM3: 0 } },
]

async function main() {
  await wipe()
  const pw = await bcrypt.hash('password123', 10)
  let userN = 0
  const mkUser = async (role: 'ADMIN' | 'OWNER' | 'TENANT', buildingId: string) => {
    userN++
    const name = `${pick(FIRST)} ${pick(LAST)}`
    return prisma.user.create({ data: { name, email: `${role.toLowerCase()}${userN}@dev.local`, password: pw, role, buildingId, phone: `+8801${7000000 + userN}` } })
  }

  for (const b of BUILDINGS) {
    await prisma.building.create({ data: { id: b.id, name: b.name, address: 'Dhaka', plan: 'PREMIUM', tier: 'PRO', premiumUntil: new Date('2027-12-31') } })
    await prisma.buildingConfig.create({
      data: {
        id: b.id, onboardingComplete: true,
        featureServiceCharge: b.modules.sc, featureGas: b.modules.gas, featureWater: b.modules.water,
        featureGarbage: b.modules.garbage, featureCommunitySecurity: b.modules.cs,
        serviceChargeOccupied: b.rates.scOcc, serviceChargeVacant: b.rates.scVac, gasUnitRate: b.rates.gasPerM3,
        garbageRate: b.rates.garbage, communitySecurityRate: b.rates.cs,
      },
    })
    const admin = await mkUser('ADMIN', b.id)
    if (b.id === 'bld-octova') {
      await prisma.user.update({ where: { id: admin.id }, data: { email: 'admin@dev.local' } })
    }

    // Units
    const units = []
    for (let f = 1; f <= b.floors; f++) {
      for (let k = 0; k < b.perFloor; k++) {
        const number = `${f}${String.fromCharCode(65 + k)}`
        const r = rand()
        const owner = await mkUser('OWNER', b.id)
        const vacant = r < 0.12
        const ownerOcc = !vacant && r < 0.25
        const tenant = !vacant && !ownerOcc ? await mkUser('TENANT', b.id) : null
        const unit = await prisma.unit.create({
          data: {
            number, floor: f, area: 900 + Math.round(rand() * 6) * 100, buildingId: b.id,
            monthlyRent: ownerOcc ? 0 : 14000 + Math.round(rand() * 12) * 1000,
            status: vacant ? 'VACANT' : 'OCCUPIED',
            isOwnerOccupied: ownerOcc,
            occupancyType: vacant ? 'VACANT' : ownerOcc ? 'OWNER_OCCUPIED' : 'TENANT_OCCUPIED',
            ownerId: owner.id, tenantId: tenant?.id ?? null,
            ownerContactName: owner.name, tenantContactName: tenant?.name ?? null,
            customServiceCharge: f === b.floors && k === 0 ? b.rates.scOcc * 1.5 : null, // penthouse override
          },
        })
        units.push(unit)
      }
    }
    // Merge two flats on floor 2 (2B merged into 2A)
    if (units.length > 6) {
      await prisma.unit.update({ where: { id: units[5].id }, data: { mergedWithUnitId: units[4].id, occupancyType: 'MERGED' } })
    }

    // Opening balances (migration from paper)
    await prisma.fundBalance.create({ data: { buildingId: b.id, fundType: 'SERVICE_CHARGE', amount: 85000, note: 'Cash in hand at migration' } })
    if (b.modules.gas) await prisma.fundBalance.create({ data: { buildingId: b.id, fundType: 'GAS', amount: -4200.5, note: 'Owed to gas supplier' } })
    await prisma.unitOpeningBalance.create({ data: { buildingId: b.id, unitId: units[1].id, billType: 'SERVICE_CHARGE', amount: 6000, note: '2 months arrears' } })
    await prisma.unitOpeningBalance.create({ data: { buildingId: b.id, unitId: units[2].id, billType: 'RENT', amount: -5000, note: 'Advance paid' } })

    const gasReading = new Map(units.map((u) => [u.id, 1000 + Math.round(rand() * 500)]))

    for (let mi = 0; mi < months.length; mi++) {
      const { m, y } = months[mi]
      const isCurrent = mi === months.length - 1
      const recent = mi >= months.length - 4 // last 3 closed months + current → ledger-backed era
      const due = new Date(Date.UTC(y, m - 1, 10, 4))
      const billRows: { unitId: string; type: any; amount: number; meterReading?: number; openingMeterReading?: number }[] = []

      const occupied = units.filter((u) => u.status === 'OCCUPIED' && !u.mergedWithUnitId)
      for (const u of units) {
        if (u.mergedWithUnitId) continue
        if (u.status === 'OCCUPIED' && !u.isOwnerOccupied && u.monthlyRent > 0) billRows.push({ unitId: u.id, type: 'RENT', amount: u.monthlyRent })
        if (b.modules.sc) billRows.push({ unitId: u.id, type: 'SERVICE_CHARGE', amount: u.customServiceCharge ?? (u.status === 'VACANT' ? b.rates.scVac : b.rates.scOcc) })
        if (b.modules.garbage && u.status === 'OCCUPIED') billRows.push({ unitId: u.id, type: 'GARBAGE', amount: b.rates.garbage })
        if (b.modules.cs && u.status === 'OCCUPIED') billRows.push({ unitId: u.id, type: 'COMMUNITY_SECURITY', amount: b.rates.cs })
        if (b.modules.gas && u.status === 'OCCUPIED') {
          const prev = gasReading.get(u.id)!
          const use = 18 + Math.round(rand() * 30)
          gasReading.set(u.id, prev + use)
          billRows.push({ unitId: u.id, type: 'GAS', amount: Math.round(use * b.rates.gasPerM3 * 100) / 100, openingMeterReading: prev, meterReading: prev + use })
        }
      }
      if (b.modules.water) {
        const total = 9000 + Math.round(rand() * 3000) + 0.37
        await prisma.monthlySetup.create({ data: { buildingId: b.id, month: m, year: y, waterBillTotal: total, waterOccupied: occupied.length, waterBillsGenerated: true, scBillsGenerated: true } })
        // Legacy split: rounded to 2 decimals each — remainder intentionally lost, like the old code did
        const share = Math.round((total / occupied.length) * 100) / 100
        for (const u of occupied) billRows.push({ unitId: u.id, type: 'WATER', amount: share })
      }

      for (const row of billRows) {
        const r = rand()
        // Payment behaviour: older months mostly paid; current month mostly open
        const paidChance = isCurrent ? 0.35 : mi > months.length - 3 ? 0.8 : 0.95
        const willPay = r < paidChance
        const bill = await prisma.bill.create({
          data: {
            unitId: row.unitId, buildingId: b.id, type: row.type, amount: row.amount, month: m, year: y, dueDate: due,
            status: willPay ? 'PAID' : due < NOW ? 'OVERDUE' : 'PENDING',
            paidAt: willPay ? new Date(due.getTime() - 86400000 * Math.round(rand() * 8)) : null,
            meterReading: row.meterReading ?? null, openingMeterReading: row.openingMeterReading ?? null,
          },
        })
        if (recent && willPay) {
          // Ledger-era payment
          const paisa = BigInt(Math.round(row.amount * 100))
          const pay = await prisma.payment.create({ data: { buildingId: b.id, amountPaisa: paisa, method: pick(['CASH', 'BKASH', 'NAGAD', 'BANK_TRANSFER'] as const), receivedAt: bill.paidAt!, verificationStatus: 'VERIFIED' } })
          const alloc = await prisma.paymentAllocation.create({ data: { paymentId: pay.id, billId: bill.id, amountPaisa: paisa, effectiveAt: bill.paidAt! } })
          await prisma.financialEvent.create({ data: { buildingId: b.id, fund: row.type === 'RENT' ? 'RENT' : row.type, eventType: 'PAYMENT_ALLOCATED', amountPaisa: paisa, direction: 'INFLOW', effectiveAt: bill.paidAt!, entityType: 'PaymentAllocation', entityId: alloc.id } })
        } else if (recent && !willPay && rand() < 0.15) {
          // Partial payment: half paid, bill still open
          const paisa = BigInt(Math.round(row.amount * 50))
          const pay = await prisma.payment.create({ data: { buildingId: b.id, amountPaisa: paisa, method: 'CASH', receivedAt: due, verificationStatus: 'VERIFIED', notes: 'partial' } })
          await prisma.paymentAllocation.create({ data: { paymentId: pay.id, billId: bill.id, amountPaisa: paisa, effectiveAt: due } })
        } else if (recent && !willPay && rand() < 0.05) {
          // Reverted payment: allocation voided, bill back to open
          const paisa = BigInt(Math.round(row.amount * 100))
          const pay = await prisma.payment.create({ data: { buildingId: b.id, amountPaisa: paisa, method: 'BKASH', receivedAt: due, verificationStatus: 'VERIFIED' } })
          await prisma.paymentAllocation.create({ data: { paymentId: pay.id, billId: bill.id, amountPaisa: paisa, effectiveAt: due, voidedAt: due, voidReason: 'bKash reversal' } })
        }
      }

      // Expenses per fund
      const exp: [string, any, any, number][] = [
        ['Guard salary', 'SECURITY', 'SERVICE_CHARGE', 24000],
        ['Cleaner salary', 'CLEANING', 'SERVICE_CHARGE', 9000],
        ['Common electricity', 'UTILITIES', 'SERVICE_CHARGE', 6000 + Math.round(rand() * 4000)],
      ]
      if (rand() < 0.3) exp.push(['Lift servicing', 'MAINTENANCE', 'SERVICE_CHARGE', 12500])
      if (b.modules.gas) exp.push(['Titas gas bill', 'UTILITIES', 'GAS', 9000 + Math.round(rand() * 3000)])
      if (b.modules.water) exp.push(['WASA bill', 'UTILITIES', 'WATER', 10000 + Math.round(rand() * 2000)])
      if (b.modules.garbage) exp.push(['City corporation garbage', 'OTHER', 'GARBAGE', 3000])
      if (rand() < 0.2) exp.push(['Plumbing repair', 'MAINTENANCE', 'GENERAL', 2750.75])
      if (isCurrent) exp.splice(1) // only one expense logged so far this month
      for (const [title, category, incomeSource, amount] of exp) {
        await prisma.expense.create({ data: { buildingId: b.id, title, category, incomeSource, amount, month: m, year: y, date: new Date(Date.UTC(y, m - 1, 20)) } })
      }
    }
  }

  const counts = {
    buildings: await prisma.building.count(), units: await prisma.unit.count(), bills: await prisma.bill.count(),
    paidBills: await prisma.bill.count({ where: { status: 'PAID' } }), payments: await prisma.payment.count(),
    allocations: await prisma.paymentAllocation.count(), expenses: await prisma.expense.count(),
  }
  console.log('Legacy fixture ready:', counts)
}

main().finally(() => prisma.$disconnect())
