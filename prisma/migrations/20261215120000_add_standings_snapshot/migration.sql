-- CreateTable
CREATE TABLE "StandingsSnapshot" (
    "key" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StandingsSnapshot_pkey" PRIMARY KEY ("key")
);