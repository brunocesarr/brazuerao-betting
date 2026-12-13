-- Teams taking part in each season, published by an admin before the
-- league starts.
ALTER TABLE "Season" ADD COLUMN "teams" JSONB;