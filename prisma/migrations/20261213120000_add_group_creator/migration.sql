-- Creator (owner) of each group.
ALTER TABLE "BetGroup" ADD COLUMN "createdById" TEXT;

-- Backfill: until now the creator was the only ADMIN, so the oldest ADMIN
-- membership of each group is its creator.
UPDATE "BetGroup" AS bg
SET "createdById" = creator."userId"
FROM (
  SELECT DISTINCT ON (ubg."groupId") ubg."groupId", ubg."userId"
  FROM "UserBetGroup" AS ubg
  JOIN "RoleGroup" AS rg ON rg."id" = ubg."roleGroupId"
  WHERE rg."name" = 'ADMIN'
  ORDER BY ubg."groupId", ubg."createdAt" ASC
) AS creator
WHERE bg."id" = creator."groupId";

CREATE INDEX "BetGroup_createdById_idx" ON "BetGroup"("createdById");

ALTER TABLE "BetGroup"
  ADD CONSTRAINT "BetGroup_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;