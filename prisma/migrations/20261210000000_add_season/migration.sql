-- CreateEnum
CREATE TYPE "SeasonStatus" AS ENUM ('UPCOMING', 'OPEN', 'LOCKED', 'FINISHED');

-- CreateTable
CREATE TABLE "Season" (
    "year" INTEGER NOT NULL,
    "status" "SeasonStatus" NOT NULL DEFAULT 'UPCOMING',
    "betsCloseAt" TIMESTAMP(3) NOT NULL,
    "finalStandings" JSONB,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Season_pkey" PRIMARY KEY ("year")
);

-- Backfill the season already in progress (bets closed 2026-01-28 17:59:59 BRT = 20:59:59 UTC)
INSERT INTO "Season" ("year", "status", "betsCloseAt")
VALUES (2026, 'LOCKED', '2026-01-28 20:59:59');
