-- CreateTable
CREATE TABLE "GroupSeasonResult" (
    "groupSeasonId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "totalScore" INTEGER NOT NULL,
    "score" JSONB NOT NULL,
    "predictions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupSeasonResult_pkey" PRIMARY KEY ("groupSeasonId","userId")
);

-- CreateIndex
CREATE INDEX "GroupSeasonResult_userId_idx" ON "GroupSeasonResult"("userId");

-- AddForeignKey
ALTER TABLE "GroupSeasonResult" ADD CONSTRAINT "GroupSeasonResult_groupSeasonId_fkey" FOREIGN KEY ("groupSeasonId") REFERENCES "GroupSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;
