-- Shareable invite link: secret code created on demand by a group manager.
ALTER TABLE "BetGroup" ADD COLUMN "inviteCode" TEXT;

-- Several NULLs are allowed (groups without a link yet); codes are unique.
CREATE UNIQUE INDEX "BetGroup_inviteCode_key" ON "BetGroup"("inviteCode");
