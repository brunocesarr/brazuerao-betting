-- When the password last changed. Sessions (JWTs) issued before it are
-- revoked (lib/session-revocation.ts). Null: never changed since this
-- column exists, so no session is revoked.
ALTER TABLE "User" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
