-- Attempt counters for the login/sign-up rate limiter (lib/rate-limit.ts).
CREATE TABLE "RateLimit" (
  "key"         TEXT         NOT NULL,
  "count"       INTEGER      NOT NULL,
  "windowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt"   TIMESTAMP(3) NOT NULL,

  CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "RateLimit_expiresAt_idx" ON "RateLimit"("expiresAt");