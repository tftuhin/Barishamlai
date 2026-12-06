/**
 * Read-only check that the Bills page's "Earlier" figures add up. For every building and bill type:
 *  - each bill's paidPaisa equals its live payment allocations, and its status matches what is owed
 *  - per flat: Earlier = what is still owed on opening balances and bills of earlier years
 *  - Earlier + Due this year + later years = everything the flat owes for that type
 */
import { prisma } from '@/lib/prisma'
import { billYear } from '@/server/billgrid'
import { getModules, hiddenCodes } from '@/server/modules'

const year = Number(process.argv[2]) || new Date().getFullYear()
const problems: string[] = []
const tk = (p: number) => (p / 100).toFixed(2)

async function main() {
  // 1. Bill paid amounts against allocations
  const bills = await prisma.bill.findMany({ select: { id: true, buildingId: true, unitId: true, type: true, kind: true, year: true, month: true, status: true, amountPaisa: true, paidPaisa: true } })
  const allocs = await prisma.paymentAllocation.groupBy({ by: ['billId'], where: { voidedAt: null, payment: { verificationStatus: 'VERIFIED' } }, _sum: { amountPaisa: true } })
  const allocBy = new Map(allocs.map((a) => [a.billId, a._sum.amountPaisa ?? 0n]))
  for (const b of bills) {
    if (b.status === 'VOID') continue
    const a = allocBy.get(b.id) ?? 0n
    if (a !== b.paidPaisa) problems.push(`bill ${b.id} (${b.type} ${b.year}-${b.month}) paid ${tk(Number(b.paidPaisa))} but allocations ${tk(Number(a))}`)
    const owed = b.amountPaisa - b.paidPaisa
    const want = owed <= 0n ? 'PAID' : b.paidPaisa > 0n ? 'PARTIAL' : 'OPEN'
    if (b.status !== want) problems.push(`bill ${b.id} (${b.type} ${b.year}-${b.month}) status ${b.status}, expected ${want}`)
    if (b.paidPaisa > b.amountPaisa) problems.push(`bill ${b.id} overpaid by ${tk(Number(-owed))}`)
  }

  // 2. Earlier column per building × type
  const buildings = await prisma.building.findMany({ select: { id: true, name: true } })
  let checked = 0
  for (const bld of buildings) {
    const mods = await getModules(bld.id)
    const hidden = hiddenCodes(mods)
    for (const m of mods.filter((x) => !hidden.includes(x.code))) {
      const g = await billYear(bld.id, m.code, year)
      const mine = bills.filter((b) => b.buildingId === bld.id && b.type === m.code && b.status !== 'VOID')
      for (const f of g.flats) {
        const fb = mine.filter((b) => b.unitId === f.id)
        const owe = (b: (typeof fb)[number]) => Number(b.amountPaisa > b.paidPaisa ? b.amountPaisa - b.paidPaisa : 0n)
        const earlier = fb.filter((b) => b.kind === 'OPENING' || b.year < year).reduce((s, b) => s + owe(b), 0)
        const thisYear = fb.filter((b) => b.kind !== 'OPENING' && b.year === year).reduce((s, b) => s + owe(b), 0)
        const later = fb.filter((b) => b.kind !== 'OPENING' && b.year > year).reduce((s, b) => s + owe(b), 0)
        const all = fb.reduce((s, b) => s + owe(b), 0)
        if (f.earlier !== earlier) problems.push(`${bld.name} ${m.code} flat ${f.number}: Earlier shows ${tk(f.earlier)}, should be ${tk(earlier)}`)
        if (f.yearOwed !== thisYear) problems.push(`${bld.name} ${m.code} flat ${f.number}: Due ${year} shows ${tk(f.yearOwed)}, should be ${tk(thisYear)}`)
        if (earlier + thisYear + later !== all) problems.push(`${bld.name} ${m.code} flat ${f.number}: parts don't add up`)
        checked++
      }
      const shown = new Set(g.flats.map((f) => f.id))
      const lost = mine.filter((b) => !shown.has(b.unitId) && b.amountPaisa > b.paidPaisa && (b.kind === 'OPENING' || b.year <= year))
      if (lost.length) problems.push(`${bld.name} ${m.code}: ${lost.length} unpaid bill(s) on flats missing from the Bills page`)
    }
  }
  console.log(`Checked ${bills.length} bills and ${checked} flat rows for ${year}.`)
  console.log(problems.length ? `${problems.length} problem(s):\n` + problems.slice(0, 60).join('\n') : 'All Earlier and Due figures add up.')
  await prisma.$disconnect()
}
main().catch((e) => { console.error(e); process.exit(1) })
