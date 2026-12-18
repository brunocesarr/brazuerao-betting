-- Extra rules (bonus favorite team, optional kamikaze), enabled per group and
-- per season. Existing seasons keep both off.
ALTER TABLE "GroupSeason" ADD COLUMN "bonusRuleEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "GroupSeason" ADD COLUMN "kamikazeRuleEnabled" BOOLEAN NOT NULL DEFAULT false;
-- Customization: NULL = automatic (highest rule value + 1).
ALTER TABLE "GroupSeason" ADD COLUMN "bonusPoints" INTEGER;
ALTER TABLE "GroupSeason" ADD COLUMN "kamikazeMultiplier" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "GroupSeason" ADD COLUMN "kamikazePenalty" INTEGER;

-- CreateEnum
CREATE TYPE "SpecialPickKind" AS ENUM ('BONUS', 'KAMIKAZE');

-- CreateEnum
CREATE TYPE "SpecialPickStatus" AS ENUM ('ACTIVE', 'DENIED');

-- CreateTable
CREATE TABLE "BetSpecialPick" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "kind" "SpecialPickKind" NOT NULL,
    "team" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "SpecialPickStatus" NOT NULL DEFAULT 'ACTIVE',
    "deniedById" TEXT,
    "denyNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BetSpecialPick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BetSpecialPickContest" (
    "id" TEXT NOT NULL,
    "pickId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BetSpecialPickContest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BetSpecialPick_groupId_season_idx" ON "BetSpecialPick"("groupId", "season");

-- CreateIndex
CREATE UNIQUE INDEX "BetSpecialPick_userId_groupId_season_kind_key" ON "BetSpecialPick"("userId", "groupId", "season", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "BetSpecialPickContest_pickId_userId_key" ON "BetSpecialPickContest"("pickId", "userId");

-- AddForeignKey
ALTER TABLE "BetSpecialPick" ADD CONSTRAINT "BetSpecialPick_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BetSpecialPick" ADD CONSTRAINT "BetSpecialPick_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "BetGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BetSpecialPickContest" ADD CONSTRAINT "BetSpecialPickContest_pickId_fkey" FOREIGN KEY ("pickId") REFERENCES "BetSpecialPick"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BetSpecialPickContest" ADD CONSTRAINT "BetSpecialPickContest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
