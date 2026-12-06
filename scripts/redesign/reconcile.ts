/**
 * v1 → v2 money reconciliation.
 *
 *   BEFORE the migration:  tsx scripts/redesign/reconcile.ts snapshot <file.json>
 *   AFTER  the migration:  tsx scripts/redesign/reconcile.ts verify   <file.json> [report.md]
 *
 * `snapshot` computes, with the v1 app's own formulas, every number a user could see:
 *   • fund balance per building/fund = FundBalance + Σ PAID bills of that type − Σ expenses of that source
 *   • due per unit                   = Σ unpaid (PENDING/OVERDUE) bills + Σ unit opening balances
 * plus the money v1 *ignored*: active payment allocations on bills it still showed as unpaid
 * (partial payments), and allocations above the bill amount on paid bills.
 *
 * `verify` recomputes the same numbers from the v2 ledger and checks, to the paisa:
 *   v2 fund  = v1 fund + money v1 ignored (for that fund)
 *   v2 due   = v1 due  − partial payments v1 ignored (for that unit)
 * Any other difference fails the run (exit code 1).
 *
 * Uses raw SQL only, so it works with whichever Prisma client is generated.
 */
import { PrismaClient } from '@prisma/client'
import { readFileSync, writeFileSync } from 'node:fs'

const prisma = new PrismaClient()
const FUNDS = ['SERVICE_CHARGE', 'GAS', 'WATER', 'GARBAGE', 'COMMUNITY_SECURITY', 'RENT', 'GENERAL'] as const
const FUND_OF_BILL = `CASE b.type::text WHEN 'RENT' THEN 'RENT' WHEN 'SERVICE_CHARGE' THEN 'SERVICE_CHARGE' WHEN 'GAS' THEN 'GAS'
  WHEN 'WATER' THEN 'WATER' WHEN 'GARBAGE' THEN 'GARBAGE' WHEN 'COMMUNITY_SECURITY' THEN 'COMMUNITY_SECURITY' ELSE 'GENERAL' END`

type Snapshot = {
  takenAt: string
  totals: { bills: number; billPaisa: string; paidBills: number; expenses: number; expensePaisa: string }
  funds: Record<string, Record<string, string>> // building → fund → paisa
  ignoredByFund: Record<string, Record<string, string>> // building → fund → paisa v1 did not count
  dues: Record<string, { building: string; unit: string; due: string; ignoredPartial: string }>
}

const q = <T = any>(sql: string) => prisma.$queryRawUnsafe<T[]>(sql)
const key = (o: Record<string, any>, ...k: string[]) => k.map((x) => o[x]).join('|')

async function snapshot(file: string) {
  const [tot] = await q(`SELECT count(*)::int bills, COALESCE(sum(ROUND(amount::numeric*100)),0)::text "billPaisa",
      count(*) FILTER (WHERE status='PAID')::int "paidBills",
      (SELECT count(*)::int FROM "Expense") expenses,
      (SELECT COALESCE(sum(ROUND(amount::numeric*100)),0)::text FROM "Expense") "expensePaisa" FROM "Bill"`)

  // v1 formula (src/app/api/dashboard/fund-data): FundBalance + paid bills − expenses, per fund
  const fundRows = await q(`
    WITH parts AS (
      SELECT "buildingId" b, "fundType"::text f, ROUND(amount::numeric*100) p FROM "FundBalance"
      UNION ALL SELECT COALESCE(b."buildingId", u."buildingId"), ${FUND_OF_BILL}, ROUND(b.amount::numeric*100)
        FROM "Bill" b JOIN "Unit" u ON u.id=b."unitId" WHERE b.status='PAID'
      UNION ALL SELECT "buildingId", "incomeSource"::text, -ROUND(amount::numeric*100) FROM "Expense")
    SELECT b, f, sum(p)::text p FROM parts GROUP BY b, f`)

  // Money v1 did not count: active allocations on unpaid bills; allocations above amount on paid bills
  const activeAlloc = `SELECT a."billId", sum(a."amountPaisa") s FROM "PaymentAllocation" a JOIN "Payment" p ON p.id=a."paymentId"
      WHERE a."voidedAt" IS NULL AND p."verificationStatus" NOT IN ('REJECTED','REVERSED') GROUP BY 1`
  // Databases that never got the v1 ledger tables have no allocations, so nothing was ignored.
  const [{ has }] = await q<{ has: boolean }>(
    `SELECT to_regclass('"PaymentAllocation"') IS NOT NULL AND to_regclass('"Payment"') IS NOT NULL has`)
  const ignoredRows = !has ? [] : await q(`
    SELECT COALESCE(b."buildingId", u."buildingId") b, ${FUND_OF_BILL} f, b."unitId" unit,
      CASE WHEN b.status='PAID' THEN GREATEST(a.s - ROUND(b.amount::numeric*100), 0) ELSE a.s END::text p,
      CASE WHEN b.status='PAID' THEN 0 ELSE a.s END::text partial
    FROM (${activeAlloc}) a JOIN "Bill" b ON b.id=a."billId" JOIN "Unit" u ON u.id=b."unitId"`)

  // v1 unit due: unpaid bills + opening balances
  const dueRows = await q(`
    SELECT u.id, u."buildingId" b, u.number,
      (COALESCE((SELECT sum(ROUND(amount::numeric*100)) FROM "Bill" WHERE "unitId"=u.id AND status<>'PAID'),0)
     + COALESCE((SELECT sum(ROUND(amount::numeric*100)) FROM "UnitOpeningBalance" WHERE "unitId"=u.id),0))::text due
    FROM "Unit" u`)

  const snap: Snapshot = {
    takenAt: new Date().toISOString(),
    totals: tot, funds: {}, ignoredByFund: {}, dues: {},
  }
  for (const r of fundRows) (snap.funds[r.b] ??= {})[r.f] = r.p
  for (const u of dueRows) snap.dues[u.id] = { building: u.b, unit: u.number, due: u.due, ignoredPartial: '0' }
  for (const r of ignoredRows) {
    const m = (snap.ignoredByFund[r.b] ??= {})
    m[r.f] = String(BigInt(m[r.f] ?? '0') + BigInt(r.p))
    const d = snap.dues[r.unit]
    if (d) d.ignoredPartial = String(BigInt(d.ignoredPartial) + BigInt(r.partial))
  }
  writeFileSync(file, JSON.stringify(snap, null, 2))
  console.log(`Snapshot written: ${file}`, tot)
}

const taka = (p: bigint) => {
  const neg = p < 0n, a = neg ? -p : p
  return `${neg ? '−' : ''}৳${(a / 100n).toLocaleString('en-IN')}.${String(a % 100n).padStart(2, '0')}`
}

async function verify(file: string, reportFile?: string) {
  const snap: Snapshot = JSON.parse(readFileSync(file, 'utf8'))
  const failures: string[] = []
  const lines: string[] = []
  const names = Object.fromEntries((await q(`SELECT id, name FROM "Building"`)).map((b) => [b.id, b.name]))

  const ledger = await q(`SELECT "buildingId" b, fund::text f, sum("amountPaisa")::text p FROM "LedgerEntry" GROUP BY 1,2`)
  const v2funds: Record<string, Record<string, bigint>> = {}
  for (const r of ledger) (v2funds[r.b] ??= {})[r.f] = BigInt(r.p)

  lines.push(`# v1 → v2 reconciliation`, '', `Snapshot taken ${snap.takenAt}; verified ${new Date().toISOString()}.`, '')
  lines.push(`## Fund balances`, '', `Expected v2 = v1 balance + money v1 never counted (partial payments, overpayments).`, '')
  lines.push(`| Building | Fund | v1 balance | Not counted by v1 | Expected v2 | v2 ledger | Result |`, `|---|---|---:|---:|---:|---:|---|`)
  const buildings = new Set([...Object.keys(snap.funds), ...Object.keys(v2funds)])
  for (const b of buildings) {
    for (const f of FUNDS) {
      const v1 = BigInt(snap.funds[b]?.[f] ?? '0')
      const ign = BigInt(snap.ignoredByFund[b]?.[f] ?? '0')
      const v2 = v2funds[b]?.[f] ?? 0n
      if (v1 === 0n && ign === 0n && v2 === 0n) continue
      const ok = v1 + ign === v2
      if (!ok) failures.push(`Fund ${names[b] ?? b}/${f}: expected ${v1 + ign}, ledger ${v2}`)
      lines.push(`| ${names[b] ?? b} | ${f} | ${taka(v1)} | ${taka(ign)} | ${taka(v1 + ign)} | ${taka(v2)} | ${ok ? '✅ match' : '❌ MISMATCH'} |`)
    }
  }

  // v2 unit due = Σ outstanding on non-void bills − unapplied credit on verified payments
  const dueRows = await q(`
    SELECT u.id,
      COALESCE((SELECT sum(GREATEST("amountPaisa"-"paidPaisa",0)) FROM "Bill" WHERE "unitId"=u.id AND status<>'VOID'),0)::text owed,
      COALESCE((SELECT sum(p."amountPaisa" - COALESCE((SELECT sum(a."amountPaisa") FROM "PaymentAllocation" a
                 WHERE a."paymentId"=p.id AND a."voidedAt" IS NULL),0))
               FROM "Payment" p WHERE p."unitId"=u.id AND p."verificationStatus"='VERIFIED'),0)::text credit
    FROM "Unit" u`)
  let matched = 0, explained = 0
  const unitLines: string[] = []
  for (const r of dueRows) {
    const s = snap.dues[r.id]
    if (!s) { failures.push(`Unit ${r.id} not in snapshot`); continue }
    const v2 = BigInt(r.owed) - BigInt(r.credit)
    const expected = BigInt(s.due) - BigInt(s.ignoredPartial)
    if (v2 !== expected) failures.push(`Unit ${names[s.building]}/${s.unit}: expected due ${expected}, v2 ${v2}`)
    if (BigInt(s.ignoredPartial) !== 0n) {
      explained++
      unitLines.push(`| ${names[s.building] ?? s.building} | ${s.unit} | ${taka(BigInt(s.due))} | ${taka(BigInt(s.ignoredPartial))} | ${taka(v2)} | ${v2 === expected ? '✅' : '❌'} |`)
    } else if (v2 === expected) matched++
  }
  lines.push('', `## Unit dues`, '', `${matched} unit(s) match v1 exactly. ${explained} unit(s) had partial payments v1 ignored:`, '')
  lines.push(`| Building | Unit | v1 due | Partial payments v1 ignored | v2 due | Result |`, `|---|---|---:|---:|---:|---|`, ...unitLines)

  const [tot] = await q(`SELECT (SELECT count(*)::int FROM "Bill" WHERE kind='REGULAR') bills,
      (SELECT COALESCE(sum("amountPaisa"),0)::text FROM "Bill" WHERE kind='REGULAR') "billPaisa",
      (SELECT count(*)::int FROM "Expense") expenses, (SELECT COALESCE(sum("amountPaisa"),0)::text FROM "Expense") "expensePaisa"`)
  lines.push('', `## Totals`, '', `| | v1 | v2 | Result |`, `|---|---:|---:|---|`)
  for (const k of ['bills', 'billPaisa', 'expenses', 'expensePaisa'] as const) {
    const a = String((snap.totals as any)[k]), b = String(tot[k])
    if (a !== b) failures.push(`Total ${k}: v1 ${a}, v2 ${b}`)
    lines.push(`| ${k} | ${a} | ${b} | ${a === b ? '✅' : '❌'} |`)
  }

  lines.push('', failures.length ? `## ❌ ${failures.length} failure(s)\n\n${failures.map((f) => `- ${f}`).join('\n')}` : `## ✅ All balances reconcile to the paisa.`)
  const md = lines.join('\n')
  if (reportFile) writeFileSync(reportFile, md)
  console.log(md)
  if (failures.length) process.exitCode = 1
}

const [mode, file, report] = process.argv.slice(2)
;(mode === 'snapshot' ? snapshot(file) : mode === 'verify' ? verify(file, report) : Promise.reject(new Error('usage: reconcile.ts snapshot|verify <file.json> [report.md]')))
  .catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
