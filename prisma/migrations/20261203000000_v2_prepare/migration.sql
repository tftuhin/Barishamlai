-- ════════════════════════════════════════════════════════════════════════════
-- v2 PREPARE — idempotent. Brings any database (migrated or `db push`ed) to the
-- exact pre-v2 shape the v2_ledger migration expects. Safe to run on a database
-- that already has these objects; every statement is guarded.
--
-- Kept separate from v2_ledger because enum values added here must be committed
-- before v2_ledger can use them (Postgres restriction on ALTER TYPE … ADD VALUE).
-- ════════════════════════════════════════════════════════════════════════════

-- Enums the ledger tables use (created by `db push` on some databases, missing on others)
DO $$ BEGIN CREATE TYPE "PaymentMethod" AS ENUM ('CASH','BKASH','NAGAD','BANK_TRANSFER','CARD','ADJUSTMENT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "PaymentVerificationStatus" AS ENUM ('PENDING_REVIEW','VERIFIED','REJECTED','REVERSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "PeriodStatus" AS ENUM ('OPEN','CLOSING','CLOSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "FinancialEventType" AS ENUM ('BILL_ISSUED','PAYMENT_RECEIVED','PAYMENT_ALLOCATED','PAYMENT_REVERSED','EXPENSE_POSTED','ADJUSTMENT_APPLIED','OPENING_BALANCE','PERIOD_CLOSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "FinancialDirection" AS ENUM ('INFLOW','OUTFLOW'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "AdjustmentKind" AS ENUM ('CREDIT','DEBIT','VOID','REFUND','CORRECTION'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "MeterType" AS ENUM ('GAS','WATER'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Values v2 needs
ALTER TYPE "FundType"      ADD VALUE IF NOT EXISTS 'GENERAL';
ALTER TYPE "Role"          ADD VALUE IF NOT EXISTS 'DEVELOPER';
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'LEGACY_IMPORT';

-- New v2 enums
DO $$ BEGIN CREATE TYPE "BillKind" AS ENUM ('REGULAR','OPENING','ADHOC'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "BillStatus" AS ENUM ('OPEN','PARTIAL','PAID','VOID'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "LedgerKind" AS ENUM ('OPENING','COLLECTION','EXPENSE','PAYOUT','TRANSFER','REVERSAL','ADJUSTMENT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Ledger-era tables (pre-v2 shape)
CREATE TABLE IF NOT EXISTS "Payment" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "amountPaisa" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BDT',
    "method" "PaymentMethod" NOT NULL,
    "externalReference" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedByUserId" TEXT,
    "verificationStatus" "PaymentVerificationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "verifiedByUserId" TEXT,
    "proofAttachmentId" TEXT,
    "reversalOfPaymentId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "amountPaisa" BIGINT NOT NULL,
    "effectiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "FinancialEvent" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "fund" "FundType" NOT NULL,
    "eventType" "FinancialEventType" NOT NULL,
    "amountPaisa" BIGINT NOT NULL,
    "direction" "FinancialDirection" NOT NULL,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "reason" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FinancialEvent_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "Adjustment" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "kind" "AdjustmentKind" NOT NULL,
    "amountPaisa" BIGINT NOT NULL,
    "originalEntityType" TEXT NOT NULL,
    "originalEntityId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "requestedByUserId" TEXT,
    "approvedByUserId" TEXT,
    "effectiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Adjustment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "PeriodClose" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "status" "PeriodStatus" NOT NULL DEFAULT 'OPEN',
    "preparedByUserId" TEXT,
    "approvedByUserId" TEXT,
    "closedAt" TIMESTAMP(3),
    "reportSnapshotHash" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PeriodClose_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "MeterReading" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "meterType" "MeterType" NOT NULL,
    "meterIdentifier" TEXT,
    "reading" DOUBLE PRECISION NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL,
    "photoAttachmentId" TEXT,
    "enteredByUserId" TEXT,
    "approvedByUserId" TEXT,
    "replacesReadingId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MeterReading_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "reason" TEXT,
    "requestId" TEXT,
    "metadataRedacted" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PaymentAllocation_paymentId_idx" ON "PaymentAllocation"("paymentId");
CREATE INDEX IF NOT EXISTS "PaymentAllocation_billId_idx" ON "PaymentAllocation"("billId");
CREATE INDEX IF NOT EXISTS "Payment_buildingId_receivedAt_idx" ON "Payment"("buildingId", "receivedAt");
CREATE INDEX IF NOT EXISTS "MeterReading_buildingId_unitId_meterType_idx" ON "MeterReading"("buildingId", "unitId", "meterType");
CREATE INDEX IF NOT EXISTS "AuditLog_buildingId_createdAt_idx" ON "AuditLog"("buildingId", "createdAt");

DO $$ BEGIN ALTER TABLE "Payment" ADD CONSTRAINT "Payment_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "MeterReading" ADD CONSTRAINT "MeterReading_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "MeterReading" ADD CONSTRAINT "MeterReading_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
