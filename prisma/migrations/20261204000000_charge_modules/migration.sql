-- ════════════════════════════════════════════════════════════════════════════
-- Charge modules. Every bill type becomes a configurable module per building
-- (built-in or custom), each with its own fund, dues and collections.
--
--   • Bill.type, Expense.fund, LedgerEntry.fund, BillingPeriod.issued: enum → text, so custom
--     module codes (C_…) can be used. Existing values keep their exact text.
--   • Payment.billType: the type a payment was collected for (null on older payments).
--   • ChargeModule rows are created for every building from its BuildingConfig.
--   • Gas changes from meter readings to units entered per month (METERED, same rate).
--   • Water's WASA bill per month moves to ChargeEntry (SPLIT).
-- No amounts are changed.
-- ════════════════════════════════════════════════════════════════════════════

DO $$ BEGIN CREATE TYPE "ChargeMode" AS ENUM ('RENT','FIXED','METERED','SPLIT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Enum columns → text
ALTER TABLE "Bill" ALTER COLUMN "type" TYPE TEXT USING "type"::text;
ALTER TABLE "Bill" ADD COLUMN IF NOT EXISTS "usageUnits" DOUBLE PRECISION;

ALTER TABLE "Expense" ALTER COLUMN "fund" DROP DEFAULT;
ALTER TABLE "Expense" ALTER COLUMN "fund" TYPE TEXT USING "fund"::text;
ALTER TABLE "Expense" ALTER COLUMN "fund" SET DEFAULT 'SERVICE_CHARGE';

ALTER TABLE "LedgerEntry" ALTER COLUMN "fund" TYPE TEXT USING "fund"::text;

ALTER TABLE "BillingPeriod" ALTER COLUMN "issued" DROP DEFAULT;
ALTER TABLE "BillingPeriod" ALTER COLUMN "issued" TYPE TEXT[] USING "issued"::text[];
ALTER TABLE "BillingPeriod" ALTER COLUMN "issued" SET DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "billType" TEXT;
CREATE INDEX IF NOT EXISTS "Payment_buildingId_billType_receivedAt_idx" ON "Payment"("buildingId", "billType", "receivedAt");

-- Modules
CREATE TABLE IF NOT EXISTS "ChargeModule" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "builtIn" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "mode" "ChargeMode" NOT NULL,
    "occupiedPaisa" BIGINT NOT NULL DEFAULT 0,
    "vacantPaisa" BIGINT NOT NULL DEFAULT 0,
    "unitPricePaisa" BIGINT NOT NULL DEFAULT 0,
    "unitLabel" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ChargeModule_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ChargeModule_buildingId_code_key" ON "ChargeModule"("buildingId", "code");
DO $$ BEGIN
  ALTER TABLE "ChargeModule" ADD CONSTRAINT "ChargeModule_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ChargeEntry" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "unitId" TEXT,
    "units" DOUBLE PRECISION,
    "amountPaisa" BIGINT,
    "enteredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChargeEntry_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ChargeEntry_buildingId_code_year_month_idx" ON "ChargeEntry"("buildingId", "code", "year", "month");
DO $$ BEGIN
  ALTER TABLE "ChargeEntry" ADD CONSTRAINT "ChargeEntry_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Built-in modules for every building, from its current billing settings
INSERT INTO "ChargeModule" ("id","buildingId","code","name","builtIn","enabled","mode","occupiedPaisa","vacantPaisa","unitPricePaisa","unitLabel","sortOrder","updatedAt")
SELECT 'cm_' || md5(b.id || ':' || m.code), b.id, m.code, m.name, true, m.enabled, m.mode::"ChargeMode", m.occ, m.vac, m.price, m.label, m.ord, CURRENT_TIMESTAMP
FROM "Building" b
LEFT JOIN "BuildingConfig" c ON c.id = b.id
CROSS JOIN LATERAL (VALUES
  ('SERVICE_CHARGE',     'Service charge', COALESCE(c."featureServiceCharge", true),      'FIXED',   COALESCE(c."serviceChargeOccupiedPaisa", 0), COALESCE(c."serviceChargeVacantPaisa", 0), 0::bigint, NULL, 10),
  ('RENT',               'Rent',           COALESCE(c."featureRent", true),               'RENT',    0::bigint, 0::bigint, 0::bigint, NULL, 20),
  ('WATER',              'Water',          COALESCE(c."featureWater", false),             'SPLIT',   0::bigint, 0::bigint, 0::bigint, NULL, 30),
  ('GAS',                'Gas',            COALESCE(c."featureGas", true),                'METERED', 0::bigint, 0::bigint, COALESCE(c."gasRatePaisaPerUnit", 0), 'm³', 40),
  ('GARBAGE',            'Garbage',        COALESCE(c."featureGarbage", false),           'FIXED',   COALESCE(c."garbagePaisa", 0), 0::bigint, 0::bigint, NULL, 50),
  ('COMMUNITY_SECURITY', 'Security',       COALESCE(c."featureCommunitySecurity", false), 'FIXED',   COALESCE(c."communitySecurityPaisa", 0), 0::bigint, 0::bigint, NULL, 60)
) AS m(code, name, enabled, mode, occ, vac, price, label, ord)
ON CONFLICT ("buildingId", "code") DO NOTHING;

-- Buildings with old electricity bills keep them under a (disabled) Electricity module
INSERT INTO "ChargeModule" ("id","buildingId","code","name","builtIn","enabled","mode","unitLabel","sortOrder","updatedAt")
SELECT DISTINCT 'cm_' || md5(b."buildingId" || ':ELECTRICITY'), b."buildingId", 'ELECTRICITY', 'Electricity', true, false, 'METERED'::"ChargeMode", 'kWh', 70, CURRENT_TIMESTAMP
FROM "Bill" b WHERE b.type = 'ELECTRICITY'
ON CONFLICT ("buildingId", "code") DO NOTHING;

-- WASA bills already entered for a month
INSERT INTO "ChargeEntry" ("id","buildingId","code","year","month","unitId","amountPaisa")
SELECT 'ce_' || md5(p.id || ':WATER'), p."buildingId", 'WATER', p.year, p.month, NULL, p."waterBillPaisa"
FROM "BillingPeriod" p
WHERE p."waterBillPaisa" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "ChargeEntry" e WHERE e."buildingId" = p."buildingId" AND e.code = 'WATER' AND e.year = p.year AND e.month = p.month AND e."unitId" IS NULL);

-- Gas units already on issued bills (closing − opening reading)
UPDATE "Bill" SET "usageUnits" = ROUND(("meterReading" - "openingMeterReading")::numeric, 3)::double precision
WHERE type = 'GAS' AND "usageUnits" IS NULL AND "meterReading" IS NOT NULL AND "openingMeterReading" IS NOT NULL;
