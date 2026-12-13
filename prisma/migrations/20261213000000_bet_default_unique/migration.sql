-- Postgres treats NULLs as distinct, so the existing unique index on
-- ("userId", "groupId", "season") never stopped a user from having several
-- default bets (groupId IS NULL) in the same season. Requires PostgreSQL 15+.

-- 1. Keep only the most recent default bet per user and season.
DELETE FROM "Bet" b
USING (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY "userId", "season"
      ORDER BY "updatedAt" DESC, "createdAt" DESC, id DESC
    ) AS rn
  FROM "Bet"
  WHERE "groupId" IS NULL
) d
WHERE b.id = d.id
  AND d.rn > 1;

-- 2. Recreate the same index (same name, so the Prisma schema stays in sync)
--    treating NULL groupIds as equal.
DROP INDEX IF EXISTS "Bet_userId_groupId_season_key";

CREATE UNIQUE INDEX "Bet_userId_groupId_season_key"
  ON "Bet" ("userId", "groupId", "season") NULLS NOT DISTINCT;