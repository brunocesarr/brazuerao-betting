-- CreateTable
CREATE TABLE "GroupSeason" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "deadlineAt" TIMESTAMP(3) NOT NULL,
    "rulesSnapshot" JSONB NOT NULL,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupSeason_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GroupSeason_year_idx" ON "GroupSeason"("year");

-- CreateIndex
CREATE UNIQUE INDEX "GroupSeason_groupId_year_key" ON "GroupSeason"("groupId", "year");

-- CreateIndex
CREATE INDEX "Bet_groupId_season_idx" ON "Bet"("groupId", "season");

-- Deduplicate bets before the unique index. A bug in "save for all groups"
-- re-created a bet in every group that already had one, so a user can have
-- several rows for the same group and season (same predictions, re-saved).
-- Keep the most recently updated row of each set and delete the rest.
DELETE FROM "Bet" b
USING (
    SELECT "id",
           ROW_NUMBER() OVER (
               PARTITION BY "userId", "groupId", "season"
               ORDER BY "updatedAt" DESC, "createdAt" DESC, "id" DESC
           ) AS rn
    FROM "Bet"
    WHERE "groupId" IS NOT NULL
) ranked
WHERE b."id" = ranked."id" AND ranked.rn > 1;

-- CreateIndex
CREATE UNIQUE INDEX "Bet_userId_groupId_season_key" ON "Bet"("userId", "groupId", "season");

-- AddForeignKey
ALTER TABLE "GroupSeason" ADD CONSTRAINT "GroupSeason_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "BetGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupSeason" ADD CONSTRAINT "GroupSeason_year_fkey" FOREIGN KEY ("year") REFERENCES "Season"("year") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: every existing group joins the 2026 season with its current
-- deadline and a snapshot of the rules it is linked to today.
INSERT INTO "GroupSeason" ("id", "groupId", "year", "deadlineAt", "rulesSnapshot")
SELECT
    'gs_' || g."id",
    g."id",
    2026,
    g."deadlineAt",
    COALESCE(
        (
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', r."id",
                    'ruleType', r."ruleType",
                    'description', r."description",
                    'points', r."points",
                    'priority', r."priority",
                    'ranges', r."ranges",
                    'isActive', r."isActive",
                    'createdAt', r."createdAt"
                )
                ORDER BY r."priority"
            )
            FROM "ScoringRuleBetGroup" srbg
            JOIN "ScoringRule" r ON r."id" = srbg."ruleId"
            WHERE srbg."groupId" = g."id"
        ),
        '[]'::jsonb
    )
FROM "BetGroup" g;
