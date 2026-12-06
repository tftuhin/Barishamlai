# App v2 — production migration runbook

v2 replaces the v1 billing tables with a ledger: one `LedgerEntry` table holds every fund movement, bills track
`paidPaisa` / `status`, and money is stored as paisa (`BigInt`). Two migrations do the conversion:

| Migration | What it does |
|---|---|
| `20261203000000_v2_prepare` | Idempotent. Adds the enum values and tables that some databases are missing. Safe to re-run. |
| `20261203000100_v2_ledger` | One transaction. First copies every table it touches into schema `v1_archive`. Then it converts the data, builds the ledger and drops the retired tables. At the end it runs invariant checks; **any failure rolls the whole migration back**. |

The Vercel build runs `scripts/migrate.mjs`. That script **refuses to apply pending migrations** unless the
`V2_MIGRATION_APPROVED=true` environment variable is set, so a deploy can't migrate production by accident.

## Before you start

- Merge only when the migration has been rehearsed on a copy of production (steps 1–4).
- Pick a quiet time and tell committees the app will be read-only for about 15 minutes.
- Shell rule: in a terminal, set `DATABASE_URL` / `DIRECT_URL` explicitly before **every** Prisma or script
  command. The repo's `.env` points at the live database.

## 1. Back up production

```sh
pg_dump "$PROD_DIRECT_URL" -Fc -f prod-$(date +%Y%m%d-%H%M).dump
```

Also take a Supabase point-in-time snapshot from the dashboard. Keep both until v2 has run a full month.

## 2. Rehearse on a copy

```sh
createdb barishamlai_rehearsal            # any Postgres 15+
pg_restore -d barishamlai_rehearsal --no-owner prod-*.dump
export DATABASE_URL=postgresql://…/barishamlai_rehearsal DIRECT_URL=$DATABASE_URL
```

## 3. Snapshot v1 numbers, migrate, verify

```sh
node node_modules/tsx/dist/cli.mjs scripts/redesign/reconcile.ts snapshot snapshot-v1.json
node node_modules/prisma/build/index.js migrate deploy
node node_modules/tsx/dist/cli.mjs scripts/redesign/reconcile.ts verify snapshot-v1.json reconciliation.md
```

`verify` must print **"All balances reconcile to the paisa"** and exit 0. The report explains every difference
from what v1 showed. Every one of them is money that v1 recorded but did not display: partial payments on unpaid
bills, and overpayments. That money is now visible as payments and advances.

Then:

```sh
node node_modules/prisma/build/index.js migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
```

The command must report no difference (exit 0). Open the app against the rehearsal DB and check a few flats you know.

If anything fails, stop. The production database has not been touched yet.

## 4. Production

1. Put the app in maintenance mode, or ask the committees not to record payments.
2. Take a fresh backup (step 1).
3. Run step 3 against production (`DATABASE_URL` / `DIRECT_URL` = production direct connection).
4. Set `V2_MIGRATION_APPROVED=true` in Vercel → redeploy. `migrate.mjs` now sees the schema is up to date.
5. Remove `V2_MIGRATION_APPROVED` after the deploy, so that any future migration needs a fresh approval.
6. Make sure `CRON_SECRET` is set. On the 1st of each month `/api/cron/monthly-bills` issues the fixed charges
   (rent, service charge, garbage, security). Water and gas still wait for the committee to enter the WASA bill
   and the meter readings under **Run the month**.
7. Sign-in and email (see `.env.example`): `NEXTAUTH_URL=https://app.barishamlai.com`, `GOOGLE_CLIENT_ID` /
   `GOOGLE_CLIENT_SECRET` for Google sign-in, and `RESEND_API_KEY` (or `BREVO_API_KEY`) with a verified sender domain for invitation emails.

## Rollback

- If the migration fails: nothing changes, because it runs in a single transaction.
- After a successful migration: restore the backup with `pg_restore --clean`, then redeploy the previous commit.
  The `v1_archive` schema also keeps the pre-migration rows, for checking individual records.
- Once v2 has run a full month and the committees are happy: `DROP SCHEMA v1_archive CASCADE;`.

## Local development

```sh
node .devdb/server.js                   # embedded Postgres on :54329 (gitignored)
. .devdb/env.sh                         # ALWAYS before prisma / tsx
NODE_ENV=test node node_modules/tsx/dist/cli.mjs --test tests/domain.test.ts tests/services.test.ts
```

`seed-legacy.ts` builds a realistic v1 database (from `.devdb/legacy/schema.prisma`) for rehearsing the migration.
It refuses to run against a non-local database.
