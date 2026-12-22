-- Live ranking cache (lib/leaderboard-cache.ts): one row per group and season.
CREATE TABLE "LeaderboardCache" (
    "groupId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "entries" JSONB NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaderboardCache_pkey" PRIMARY KEY ("groupId","season")
);

-- AddForeignKey
ALTER TABLE "LeaderboardCache" ADD CONSTRAINT "LeaderboardCache_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "BetGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
