-- Manual finalization of a group's season by its admins.
ALTER TABLE "GroupSeason" ADD COLUMN "finalStandings" JSONB;
ALTER TABLE "GroupSeason" ADD COLUMN "closedById" TEXT;