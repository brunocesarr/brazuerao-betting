-- Second-half mini-bolão: optional per group and season. Existing seasons
-- keep it off.
ALTER TABLE "GroupSeason" ADD COLUMN "secondHalfEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "GroupSeason" ADD COLUMN "secondHalfDeadlineAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SecondHalfBet" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "predictions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecondHalfBet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SecondHalfBet_userId_groupId_season_key" ON "SecondHalfBet"("userId", "groupId", "season");

-- CreateIndex
CREATE INDEX "SecondHalfBet_groupId_season_idx" ON "SecondHalfBet"("groupId", "season");

-- AddForeignKey
ALTER TABLE "SecondHalfBet" ADD CONSTRAINT "SecondHalfBet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecondHalfBet" ADD CONSTRAINT "SecondHalfBet_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "BetGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
