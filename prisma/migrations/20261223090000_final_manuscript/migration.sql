-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "test" JSONB;

-- AlterTable
ALTER TABLE "Validation" ADD COLUMN     "route_id" TEXT,
ADD COLUMN     "segments_replaced" INTEGER,
ADD COLUMN     "segments_total" INTEGER;

-- CreateTable
CREATE TABLE "Consent" (
    "id" TEXT NOT NULL,
    "contributor" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "adult" BOOLEAN NOT NULL,
    "choices" JSONB NOT NULL,

    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Suspension" (
    "contributor" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Suspension_pkey" PRIMARY KEY ("contributor")
);

-- CreateTable
CREATE TABLE "Tester" (
    "contributor" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "added_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Tester_pkey" PRIMARY KEY ("contributor")
);

-- CreateTable
CREATE TABLE "MisuseFlag" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "report_ids" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "flagged_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "reviewed_at" TIMESTAMPTZ(3),

    CONSTRAINT "MisuseFlag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteDeviation" (
    "id" TEXT NOT NULL,
    "route_id" TEXT NOT NULL,
    "near_stop_id" TEXT NOT NULL,
    "max_distance_m" INTEGER NOT NULL,
    "contributor" TEXT NOT NULL,
    "observed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RouteDeviation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SharedRide" (
    "id" TEXT NOT NULL,
    "contributor" TEXT NOT NULL,
    "route_id" TEXT NOT NULL,
    "stop_id" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SharedRide_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DatasetSnapshot" (
    "id" TEXT NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL,
    "uploaded_by" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "files" JSONB NOT NULL,
    "report" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL,
    "frozen" BOOLEAN NOT NULL,

    CONSTRAINT "DatasetSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEntry" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL,

    CONSTRAINT "AuditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "collection" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("collection","id")
);

-- CreateIndex
CREATE INDEX "Consent_contributor_idx" ON "Consent"("contributor");

