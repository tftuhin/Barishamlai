/**
 * Smart Prisma migration runner for Vercel deployments.
 *
 * Handles three scenarios without extra dependencies:
 *  1. Existing DB set up by `prisma db push` (tables exist, no _prisma_migrations)
 *     → `migrate deploy` throws P3005 → we baseline then retry deploy.
 *  2. Fresh DB with no tables
 *     → `migrate deploy` succeeds and creates everything.
 *  3. DB already under migration management
 *     → `migrate deploy` applies any pending migrations normally.
 */

import { execSync, spawnSync } from 'child_process'

const MIGRATION_NAME = '20240422120000_init_full_schema'

function attempt(cmd) {
  return spawnSync(cmd, { shell: true, stdio: ['inherit', 'inherit', 'pipe'] })
}

// ── v2 money migration gate ───────────────────────────────────────────────
// The v2 ledger migration rewrites every bill, payment and expense. It must never
// run from an automatic build (preview deploys share the production database).
// Run it deliberately — see scripts/redesign/README.md — or set V2_MIGRATION_APPROVED=true
// on the one deployment that should apply it.
{
  const status = spawnSync('npx prisma migrate status', { shell: true, encoding: 'utf8' })
  const out = `${status.stdout ?? ''}${status.stderr ?? ''}`
  // Fail closed: anything other than "up to date" (pending migrations, un-baselined DB,
  // status error) may lead to the v2 migration being applied.
  const upToDate = /Database schema is up to date/i.test(out)
  if (!upToDate && process.env.V2_MIGRATION_APPROVED !== 'true') {
    console.error(
      '\n[migrate] ✋ The v2 ledger migration is pending on this database and has not been approved.' +
      '\n[migrate] Build stopped so production money data is not migrated by accident.' +
      '\n[migrate] Follow scripts/redesign/README.md, or set V2_MIGRATION_APPROVED=true for this deploy.\n'
    )
    process.exit(1)
  }
}

// First attempt at migrate deploy
const first = attempt('npx prisma migrate deploy')

if (first.status === 0) {
  process.exit(0)
}

const stderr = (first.stderr ?? Buffer.alloc(0)).toString()

if (stderr.includes('P3005') || stderr.includes('not empty')) {
  console.log(
    '\n[migrate] Existing schema detected (P3005).' +
    '\n[migrate] Marking migration as already applied (baselining)…\n'
  )
  // P3008 means it was already marked as applied by a previous build — safe to ignore.
  try {
    execSync(`npx prisma migrate resolve --applied ${MIGRATION_NAME}`, { stdio: 'inherit' })
    console.log('\n[migrate] Baseline complete.')
  } catch {
    console.log('\n[migrate] Migration already recorded (P3008) — skipping baseline.')
  }
  console.log('\n[migrate] Running migrate deploy…\n')
  execSync('npx prisma migrate deploy', { stdio: 'inherit' })
} else if (stderr.includes('P3009')) {
  // A previously failed migration is blocking deploys.
  // Extract the migration name and mark it rolled-back so we can retry.
  const match = stderr.match(/The `(\S+)` migration started at .* failed/)
  if (match) {
    const failedMigration = match[1]
    console.log(`\n[migrate] Failed migration detected: ${failedMigration}`)
    console.log('[migrate] Marking as rolled-back and retrying deploy…\n')
    try {
      execSync(`npx prisma migrate resolve --rolled-back ${failedMigration}`, { stdio: 'inherit' })
    } catch {
      console.log('[migrate] Could not resolve — may already be resolved.')
    }
    execSync('npx prisma migrate deploy', { stdio: 'inherit' })
  } else {
    process.stderr.write(stderr)
    process.exit(first.status ?? 1)
  }
} else {
  // Some other error — surface it and fail the build
  process.stderr.write(stderr)
  process.exit(first.status ?? 1)
}
