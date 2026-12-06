-- ════════════════════════════════════════════════════════════════════════════
-- v2 LEDGER — converts the building money model to the v2 ledger. ONE transaction:
-- if any step or invariant check fails, nothing changes.
--
--  0. Archive every table this touches into schema v1_archive (untouched copies).
--  1. Units: occupancy becomes one field; money → paisa.
--  2. Payments: unit + receipt number; reverted legacy payments marked REVERSED.
--  3. Bills: money → paisa. Bills marked PAID with no (or short) payment records get an
--     imported LEGACY_IMPORT payment + allocation, so every paid taka has a payment trail.
--     Status is recomputed from allocations: OPEN / PARTIAL / PAID.
--  4. Unit opening balances: dues → OPENING bills; advances → unit credit payments.
--  5. Expenses: money → paisa; incomeSource → fund.
--  6. BuildingConfig rates → paisa.
--  7. LedgerEntry: fund openings, one COLLECTION per active allocation, one EXPENSE per expense.
--  8. BillingPeriod from MonthlySetup + PeriodClose + periods that have bills.
--  9. Drop retired tables, columns and enums. 10. Invariant checks.
--
-- Run the reconciliation (scripts/redesign/reconcile.ts) against a copy first. See
-- scripts/redesign/README.md.
-- ════════════════════════════════════════════════════════════════════════════
BEGIN;

-- Guard: legacy rows that can't be attributed to a building would be lost. Stop instead.
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM "Unit" WHERE "buildingId" IS NULL;
  IF n > 0 THEN RAISE EXCEPTION 'v2_ledger: % unit(s) have no buildingId. Assign or delete them first.', n; END IF;
  SELECT count(*) INTO n FROM "Expense" WHERE "buildingId" IS NULL;
  IF n > 0 THEN RAISE EXCEPTION 'v2_ledger: % expense(s) have no buildingId. Assign or delete them first.', n; END IF;
END $$;

-- ── 0. Archive ─────────────────────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS v1_archive;
CREATE TABLE v1_archive."Unit"               AS TABLE "Unit";
CREATE TABLE v1_archive."Bill"               AS TABLE "Bill";
CREATE TABLE v1_archive."Receipt"            AS TABLE "Receipt";
CREATE TABLE v1_archive."Expense"            AS TABLE "Expense";
CREATE TABLE v1_archive."BuildingConfig"     AS TABLE "BuildingConfig";
CREATE TABLE v1_archive."MonthlySetup"       AS TABLE "MonthlySetup";
CREATE TABLE v1_archive."FundBalance"        AS TABLE "FundBalance";
CREATE TABLE v1_archive."UnitOpeningBalance" AS TABLE "UnitOpeningBalance";
CREATE TABLE v1_archive."Payment"            AS TABLE "Payment";
CREATE TABLE v1_archive."PaymentAllocation"  AS TABLE "PaymentAllocation";
CREATE TABLE v1_archive."FinancialEvent"     AS TABLE "FinancialEvent";
CREATE TABLE v1_archive."Adjustment"         AS TABLE "Adjustment";
CREATE TABLE v1_archive."PeriodClose"        AS TABLE "PeriodClose";
-- Archive columns as text so retired enum types can be dropped.
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT table_name, column_name FROM information_schema.columns
           WHERE table_schema = 'v1_archive' AND data_type IN ('USER-DEFINED', 'ARRAY')
  LOOP
    EXECUTE format('ALTER TABLE v1_archive.%I ALTER COLUMN %I TYPE text USING %I::text', c.table_name, c.column_name, c.column_name);
  END LOOP;
END $$;

-- Asia/Dhaka calendar month of a UTC timestamp(3)
CREATE OR REPLACE FUNCTION pg_temp.dhaka(ts timestamp) RETURNS timestamp LANGUAGE sql IMMUTABLE AS
$$ SELECT (ts AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dhaka' $$;
CREATE OR REPLACE FUNCTION pg_temp.paisa(v double precision) RETURNS bigint LANGUAGE sql IMMUTABLE AS
$$ SELECT ROUND(v::numeric * 100)::bigint $$;
CREATE OR REPLACE FUNCTION pg_temp.fund_of(t "BillType") RETURNS "FundType" LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE t::text
    WHEN 'RENT' THEN 'RENT' WHEN 'SERVICE_CHARGE' THEN 'SERVICE_CHARGE' WHEN 'GAS' THEN 'GAS'
    WHEN 'WATER' THEN 'WATER' WHEN 'GARBAGE' THEN 'GARBAGE' WHEN 'COMMUNITY_SECURITY' THEN 'COMMUNITY_SECURITY'
    ELSE 'GENERAL' END::"FundType" $$;

-- ── 1. Units ───────────────────────────────────────────────────────────────
ALTER TABLE "Unit"
  ADD COLUMN "occupancy"          "OccupancyType" NOT NULL DEFAULT 'TENANT_OCCUPIED',
  ADD COLUMN "monthlyRentPaisa"   BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "serviceChargePaisa" BIGINT,
  ADD COLUMN "rentManaged"        BOOLEAN NOT NULL DEFAULT true;

UPDATE "Unit" SET
  "occupancy" = (CASE
      WHEN "mergedWithUnitId" IS NOT NULL OR "occupancyType" = 'MERGED' THEN 'MERGED'
      WHEN "status" = 'VACANT' OR "occupancyType" = 'VACANT'            THEN 'VACANT'
      WHEN "isOwnerOccupied" OR "occupancyType" = 'OWNER_OCCUPIED'      THEN 'OWNER_OCCUPIED'
      ELSE 'TENANT_OCCUPIED' END)::"OccupancyType",
  "monthlyRentPaisa"   = pg_temp.paisa("monthlyRent"),
  "serviceChargePaisa" = CASE WHEN "customServiceCharge" IS NULL THEN NULL ELSE pg_temp.paisa("customServiceCharge") END,
  "rentManaged"        = NOT "skipRentModule";

ALTER TABLE "Unit" DROP CONSTRAINT IF EXISTS "Unit_buildingId_fkey";
ALTER TABLE "Unit"
  DROP COLUMN "status", DROP COLUMN "isOwnerOccupied", DROP COLUMN "occupancyType",
  DROP COLUMN "monthlyRent", DROP COLUMN "customServiceCharge", DROP COLUMN "serviceChargeType",
  DROP COLUMN "skipRentModule",
  ALTER COLUMN "buildingId" SET NOT NULL;
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── 2. Payments ────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS "Payment_buildingId_verificationStatus_idx";
ALTER TABLE "Payment"
  ADD COLUMN "receiptNo"      INTEGER,
  ADD COLUMN "unitId"         TEXT,
  ADD COLUMN "payerName"      TEXT,
  ADD COLUMN "reversedAt"     TIMESTAMP(3),
  ADD COLUMN "reversalReason" TEXT,
  DROP COLUMN "proofAttachmentId",
  ALTER COLUMN "verificationStatus" SET DEFAULT 'VERIFIED';

-- Unit of an existing payment = unit of the bills it paid
UPDATE "Payment" p SET "unitId" = x."unitId"
FROM (SELECT DISTINCT ON (a."paymentId") a."paymentId", b."unitId"
      FROM "PaymentAllocation" a JOIN "Bill" b ON b.id = a."billId"
      ORDER BY a."paymentId", a."effectiveAt") x
WHERE p.id = x."paymentId";

-- A legacy payment whose allocations were all voided was reverted (money returned / bounced).
UPDATE "Payment" p SET "verificationStatus" = 'REVERSED',
       "reversedAt" = x.at, "reversalReason" = COALESCE(x.reason, 'Reverted before v2')
FROM (SELECT "paymentId", max("voidedAt") AS at, max("voidReason") AS reason,
             bool_and("voidedAt" IS NOT NULL) AS all_void
      FROM "PaymentAllocation" GROUP BY "paymentId") x
WHERE p.id = x."paymentId" AND x.all_void AND p."verificationStatus" NOT IN ('REJECTED', 'REVERSED');

-- Legacy treated any allocated payment as received money.
UPDATE "Payment" SET "verificationStatus" = 'VERIFIED' WHERE "verificationStatus" = 'PENDING_REVIEW'
  AND EXISTS (SELECT 1 FROM "PaymentAllocation" a WHERE a."paymentId" = "Payment".id AND a."voidedAt" IS NULL);

-- Allocations on rejected/reversed payments are not money: void them explicitly.
UPDATE "PaymentAllocation" a SET "voidedAt" = COALESCE(p."reversedAt", p."updatedAt"),
       "voidReason" = COALESCE(a."voidReason", 'Payment ' || p."verificationStatus"::text)
FROM "Payment" p WHERE p.id = a."paymentId" AND a."voidedAt" IS NULL
  AND p."verificationStatus" IN ('REJECTED', 'REVERSED');

-- ── 3. Bills ───────────────────────────────────────────────────────────────
UPDATE "Bill" b SET "buildingId" = u."buildingId" FROM "Unit" u WHERE b."unitId" = u.id AND b."buildingId" IS NULL;

DROP INDEX IF EXISTS "Bill_unitId_type_month_year_key";
DROP INDEX IF EXISTS "Bill_buildingId_month_year_idx";
ALTER TABLE "Bill" DROP CONSTRAINT IF EXISTS "Bill_buildingId_fkey";
ALTER TABLE "Bill"
  ADD COLUMN "amountPaisa" BIGINT,
  ADD COLUMN "paidPaisa"   BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "kind"        "BillKind" NOT NULL DEFAULT 'REGULAR',
  ADD COLUMN "issuedById"  TEXT,
  ADD COLUMN "voidedAt"    TIMESTAMP(3),
  ADD COLUMN "voidReason"  TEXT,
  ADD COLUMN "status_v2"   "BillStatus" NOT NULL DEFAULT 'OPEN';
UPDATE "Bill" SET "amountPaisa" = pg_temp.paisa("amount");

-- Legacy "PAID" with no / insufficient payment record → imported payment for the gap.
INSERT INTO "Payment" ("id", "buildingId", "unitId", "amountPaisa", "currency", "method", "receivedAt",
                       "verificationStatus", "notes", "createdAt", "updatedAt")
SELECT 'v1pay_' || b.id, b."buildingId", b."unitId", b."amountPaisa" - COALESCE(a.s, 0), 'BDT', 'LEGACY_IMPORT',
       COALESCE(b."paidAt", b."updatedAt"), 'VERIFIED', 'Imported: bill was marked paid before v2', now(), now()
FROM "Bill" b
LEFT JOIN (SELECT "billId", sum("amountPaisa") s FROM "PaymentAllocation" WHERE "voidedAt" IS NULL GROUP BY 1) a ON a."billId" = b.id
WHERE b."status" = 'PAID' AND b."amountPaisa" - COALESCE(a.s, 0) > 0;

INSERT INTO "PaymentAllocation" ("id", "paymentId", "billId", "amountPaisa", "effectiveAt")
SELECT 'v1alc_' || substr(p.id, 7), p.id, substr(p.id, 7), p."amountPaisa", p."receivedAt"
FROM "Payment" p WHERE p.id LIKE 'v1pay\_%';

-- Recompute paid / status from allocations
UPDATE "Bill" b SET "paidPaisa" = COALESCE(a.s, 0)
FROM (SELECT "billId", sum("amountPaisa") s FROM "PaymentAllocation" WHERE "voidedAt" IS NULL GROUP BY 1) a
WHERE a."billId" = b.id;
UPDATE "Bill" SET "status_v2" = (CASE
    WHEN "paidPaisa" >= "amountPaisa" THEN 'PAID'
    WHEN "paidPaisa" > 0 THEN 'PARTIAL'
    ELSE 'OPEN' END)::"BillStatus";
UPDATE "Bill" b SET "paidAt" = CASE WHEN b."status_v2" = 'PAID'
    THEN COALESCE(b."paidAt", (SELECT max("effectiveAt") FROM "PaymentAllocation" a WHERE a."billId" = b.id AND a."voidedAt" IS NULL))
    ELSE NULL END;

ALTER TABLE "Bill" DROP COLUMN "amount", DROP COLUMN "status";
ALTER TABLE "Bill" RENAME COLUMN "status_v2" TO "status";
ALTER TABLE "Bill" ALTER COLUMN "amountPaisa" SET NOT NULL, ALTER COLUMN "buildingId" SET NOT NULL;

-- ── 4. Unit opening balances ───────────────────────────────────────────────
INSERT INTO "Bill" ("id", "buildingId", "unitId", "type", "kind", "month", "year", "amountPaisa", "paidPaisa",
                    "status", "dueDate", "note", "createdAt", "updatedAt")
SELECT 'v1ob_' || o.id, u."buildingId", o."unitId", o."billType", 'OPENING',
       EXTRACT(MONTH FROM pg_temp.dhaka(o."setAt"))::int, EXTRACT(YEAR FROM pg_temp.dhaka(o."setAt"))::int,
       pg_temp.paisa(o."amount"), 0, 'OPEN', o."setAt",
       COALESCE(NULLIF(o."note", ''), 'Opening balance carried in'), o."setAt", now()
FROM "UnitOpeningBalance" o JOIN "Unit" u ON u.id = o."unitId"
WHERE pg_temp.paisa(o."amount") > 0;

INSERT INTO "Payment" ("id", "buildingId", "unitId", "amountPaisa", "currency", "method", "receivedAt",
                       "verificationStatus", "notes", "createdAt", "updatedAt")
SELECT 'v1cr_' || o.id, u."buildingId", o."unitId", -pg_temp.paisa(o."amount"), 'BDT', 'LEGACY_IMPORT', o."setAt", 'VERIFIED',
       'Opening advance (' || o."billType"::text || ')' || COALESCE(': ' || NULLIF(o."note", ''), ''), now(), now()
FROM "UnitOpeningBalance" o JOIN "Unit" u ON u.id = o."unitId"
WHERE pg_temp.paisa(o."amount") < 0;

ALTER TABLE "Bill" ADD CONSTRAINT "Bill_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Bill_unitId_type_kind_month_year_key" ON "Bill"("unitId", "type", "kind", "month", "year");
CREATE INDEX "Bill_buildingId_year_month_idx" ON "Bill"("buildingId", "year", "month");
CREATE INDEX "Bill_buildingId_status_idx" ON "Bill"("buildingId", "status");

-- Receipt numbers in the order money arrived
UPDATE "Payment" p SET "receiptNo" = r.n
FROM (SELECT id, row_number() OVER (ORDER BY "receivedAt", "createdAt", id) AS n FROM "Payment") r WHERE r.id = p.id;
CREATE SEQUENCE "Payment_receiptNo_seq" OWNED BY "Payment"."receiptNo";
SELECT setval('"Payment_receiptNo_seq"', COALESCE((SELECT max("receiptNo") FROM "Payment"), 0) + 1, false);
ALTER TABLE "Payment" ALTER COLUMN "receiptNo" SET DEFAULT nextval('"Payment_receiptNo_seq"'), ALTER COLUMN "receiptNo" SET NOT NULL;
CREATE UNIQUE INDEX "Payment_receiptNo_key" ON "Payment"("receiptNo");
CREATE INDEX "Payment_unitId_idx" ON "Payment"("unitId");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── 5. Expenses ────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS "Expense_buildingId_month_year_idx";
ALTER TABLE "Expense" DROP CONSTRAINT IF EXISTS "Expense_buildingId_fkey";
ALTER TABLE "Expense"
  ADD COLUMN "amountPaisa" BIGINT,
  ADD COLUMN "fund"        "FundType" NOT NULL DEFAULT 'SERVICE_CHARGE',
  ADD COLUMN "payee"       TEXT,
  ADD COLUMN "createdById" TEXT,
  ADD COLUMN "voidedAt"    TIMESTAMP(3),
  ADD COLUMN "voidReason"  TEXT;
UPDATE "Expense" SET "amountPaisa" = pg_temp.paisa("amount"), "fund" = "incomeSource"::text::"FundType";
ALTER TABLE "Expense" DROP COLUMN "amount", DROP COLUMN "incomeSource",
  ALTER COLUMN "amountPaisa" SET NOT NULL, ALTER COLUMN "buildingId" SET NOT NULL;
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Expense_buildingId_year_month_idx" ON "Expense"("buildingId", "year", "month");

-- ── 6. Building config ─────────────────────────────────────────────────────
ALTER TABLE "BuildingConfig"
  ADD COLUMN "serviceChargeOccupiedPaisa" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "serviceChargeVacantPaisa"   BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "gasRatePaisaPerUnit"        BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "garbagePaisa"               BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "communitySecurityPaisa"     BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "dueDay"                     INTEGER NOT NULL DEFAULT 10;
UPDATE "BuildingConfig" SET
  "serviceChargeOccupiedPaisa" = pg_temp.paisa("serviceChargeOccupied"),
  "serviceChargeVacantPaisa"   = pg_temp.paisa("serviceChargeVacant"),
  "gasRatePaisaPerUnit"        = pg_temp.paisa("gasUnitRate"),
  "garbagePaisa"               = pg_temp.paisa("garbageRate"),
  "communitySecurityPaisa"     = pg_temp.paisa("communitySecurityRate");
ALTER TABLE "BuildingConfig"
  DROP COLUMN "serviceChargeOccupied", DROP COLUMN "serviceChargeVacant", DROP COLUMN "gasUnitRate",
  DROP COLUMN "garbageRate", DROP COLUMN "communitySecurityRate",
  DROP COLUMN "featureElectricity", DROP COLUMN "featureLift", DROP COLUMN "featureSecurityGuard";

-- ── 7. Ledger ──────────────────────────────────────────────────────────────
CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "fund" "FundType" NOT NULL,
    "kind" "LedgerKind" NOT NULL,
    "amountPaisa" BIGINT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "unitId" TEXT,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "memo" TEXT,
    "createdById" TEXT,
    "reversesId" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

INSERT INTO "LedgerEntry" ("id", "buildingId", "fund", "kind", "amountPaisa", "occurredAt", "periodYear", "periodMonth",
                           "sourceType", "sourceId", "memo", "idempotencyKey")
SELECT 'v1le_open_' || f.id, f."buildingId", f."fundType", 'OPENING', pg_temp.paisa(f."amount"), f."setAt",
       EXTRACT(YEAR FROM pg_temp.dhaka(f."setAt"))::int, EXTRACT(MONTH FROM pg_temp.dhaka(f."setAt"))::int,
       'Opening', f.id, COALESCE(NULLIF(f."note", ''), 'Opening fund balance'), 'opening:' || f.id
FROM "FundBalance" f WHERE pg_temp.paisa(f."amount") <> 0;

INSERT INTO "LedgerEntry" ("id", "buildingId", "fund", "kind", "amountPaisa", "occurredAt", "periodYear", "periodMonth",
                           "unitId", "sourceType", "sourceId", "memo", "idempotencyKey")
SELECT 'v1le_col_' || a.id, b."buildingId", pg_temp.fund_of(b."type"), 'COLLECTION', a."amountPaisa", a."effectiveAt",
       EXTRACT(YEAR FROM pg_temp.dhaka(a."effectiveAt"))::int, EXTRACT(MONTH FROM pg_temp.dhaka(a."effectiveAt"))::int,
       b."unitId", 'PaymentAllocation', a.id, NULL, 'alloc:' || a.id
FROM "PaymentAllocation" a JOIN "Bill" b ON b.id = a."billId"
WHERE a."voidedAt" IS NULL;

INSERT INTO "LedgerEntry" ("id", "buildingId", "fund", "kind", "amountPaisa", "occurredAt", "periodYear", "periodMonth",
                           "sourceType", "sourceId", "memo", "idempotencyKey")
SELECT 'v1le_exp_' || e.id, e."buildingId", e."fund", 'EXPENSE', -e."amountPaisa", e."date", e."year", e."month",
       'Expense', e.id, e."title", 'expense:' || e.id
FROM "Expense" e;

CREATE UNIQUE INDEX "LedgerEntry_reversesId_key" ON "LedgerEntry"("reversesId");
CREATE INDEX "LedgerEntry_buildingId_fund_occurredAt_idx" ON "LedgerEntry"("buildingId", "fund", "occurredAt");
CREATE INDEX "LedgerEntry_buildingId_periodYear_periodMonth_idx" ON "LedgerEntry"("buildingId", "periodYear", "periodMonth");
CREATE INDEX "LedgerEntry_sourceType_sourceId_idx" ON "LedgerEntry"("sourceType", "sourceId");
CREATE UNIQUE INDEX "LedgerEntry_buildingId_idempotencyKey_key" ON "LedgerEntry"("buildingId", "idempotencyKey");
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── 8. Billing periods ─────────────────────────────────────────────────────
CREATE TABLE "BillingPeriod" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "PeriodStatus" NOT NULL DEFAULT 'OPEN',
    "waterBillPaisa" BIGINT,
    "issued" "BillType"[] DEFAULT ARRAY[]::"BillType"[],
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "snapshot" JSONB,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BillingPeriod_pkey" PRIMARY KEY ("id")
);

INSERT INTO "BillingPeriod" ("id", "buildingId", "year", "month", "status", "waterBillPaisa", "issued", "closedAt",
                             "closedById", "notes", "updatedAt")
SELECT 'v1bp_' || md5(k."buildingId" || ':' || k.y || ':' || k.m), k."buildingId", k.y, k.m,
       COALESCE(pc."status", 'OPEN'),
       CASE WHEN ms."waterBillTotal" IS NULL THEN NULL ELSE pg_temp.paisa(ms."waterBillTotal") END,
       COALESCE((SELECT array_agg(DISTINCT b."type") FROM "Bill" b
                 WHERE b."buildingId" = k."buildingId" AND b."year" = k.y AND b."month" = k.m AND b."kind" = 'REGULAR'),
                ARRAY[]::"BillType"[]),
       pc."closedAt", pc."approvedByUserId", pc."notes", now()
FROM (
  SELECT "buildingId", "year" AS y, "month" AS m FROM "Bill" WHERE "kind" = 'REGULAR'
  UNION SELECT "buildingId", "year", "month" FROM "MonthlySetup"
  UNION SELECT "buildingId", "periodYear", "periodMonth" FROM "PeriodClose"
) k
LEFT JOIN "MonthlySetup" ms ON ms."buildingId" = k."buildingId" AND ms."year" = k.y AND ms."month" = k.m
LEFT JOIN "PeriodClose"  pc ON pc."buildingId" = k."buildingId" AND pc."periodYear" = k.y AND pc."periodMonth" = k.m;

CREATE UNIQUE INDEX "BillingPeriod_buildingId_year_month_key" ON "BillingPeriod"("buildingId", "year", "month");
ALTER TABLE "BillingPeriod" ADD CONSTRAINT "BillingPeriod_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── 9. Retire v1 objects (copies remain in v1_archive) ─────────────────────
DROP TABLE "Receipt";
DROP TABLE "MonthlySetup";
DROP TABLE "FundBalance";
DROP TABLE "UnitOpeningBalance";
DROP TABLE "FinancialEvent";
DROP TABLE "Adjustment";
DROP TABLE "PeriodClose";
DROP TYPE "PaymentStatus";
DROP TYPE "UnitStatus";
DROP TYPE "ServiceChargeType";
DROP TYPE "ExpenseSource";
DROP TYPE "FinancialEventType";
DROP TYPE "FinancialDirection";
DROP TYPE "AdjustmentKind";

-- ── 10. Invariants — any failure rolls back the whole migration ────────────
DO $$
DECLARE n bigint;
BEGIN
  -- every bill's cached paid amount equals its active allocations
  SELECT count(*) INTO n FROM "Bill" b
  WHERE b."paidPaisa" <> COALESCE((SELECT sum(a."amountPaisa") FROM "PaymentAllocation" a WHERE a."billId" = b.id AND a."voidedAt" IS NULL), 0);
  IF n > 0 THEN RAISE EXCEPTION 'v2_ledger invariant: % bill(s) with paidPaisa <> allocations', n; END IF;

  -- no payment allocates more than it received
  SELECT count(*) INTO n FROM "Payment" p
  WHERE (SELECT COALESCE(sum(a."amountPaisa"), 0) FROM "PaymentAllocation" a WHERE a."paymentId" = p.id AND a."voidedAt" IS NULL) > p."amountPaisa";
  IF n > 0 THEN RAISE EXCEPTION 'v2_ledger invariant: % payment(s) over-allocated', n; END IF;

  -- every active allocation has exactly one COLLECTION ledger entry of the same amount
  SELECT count(*) INTO n FROM "PaymentAllocation" a
  LEFT JOIN "LedgerEntry" l ON l."sourceType" = 'PaymentAllocation' AND l."sourceId" = a.id
  WHERE a."voidedAt" IS NULL AND (l.id IS NULL OR l."amountPaisa" <> a."amountPaisa");
  IF n > 0 THEN RAISE EXCEPTION 'v2_ledger invariant: % allocation(s) without matching ledger entry', n; END IF;

  -- every legacy PAID bill is PAID now
  SELECT count(*) INTO n FROM v1_archive."Bill" o JOIN "Bill" b ON b.id = o.id WHERE o."status" = 'PAID' AND b."status" <> 'PAID';
  IF n > 0 THEN RAISE EXCEPTION 'v2_ledger invariant: % previously-paid bill(s) not PAID', n; END IF;

  -- totals preserved
  IF (SELECT sum(pg_temp.paisa(amount)) FROM v1_archive."Bill") IS DISTINCT FROM
     (SELECT sum("amountPaisa") FROM "Bill" WHERE "kind" = 'REGULAR') THEN
    RAISE EXCEPTION 'v2_ledger invariant: bill totals changed';
  END IF;
  IF (SELECT COALESCE(sum(pg_temp.paisa(amount)), 0) FROM v1_archive."Expense") <>
     (SELECT COALESCE(sum("amountPaisa"), 0) FROM "Expense") THEN
    RAISE EXCEPTION 'v2_ledger invariant: expense totals changed';
  END IF;
END $$;

COMMIT;
