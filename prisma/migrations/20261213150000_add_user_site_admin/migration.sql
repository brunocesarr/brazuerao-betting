-- Site-wide admin flag, independent of group roles.
ALTER TABLE "User" ADD COLUMN "isSiteAdmin" BOOLEAN NOT NULL DEFAULT false;

-- Keep today's administrators: whoever holds ROOT in any group.
UPDATE "User" u
SET "isSiteAdmin" = true
WHERE EXISTS (
  SELECT 1
  FROM "UserBetGroup" ubg
  JOIN "RoleGroup" rg ON rg."id" = ubg."roleGroupId"
  WHERE ubg."userId" = u."id"
    AND rg."name" = 'ROOT'
);