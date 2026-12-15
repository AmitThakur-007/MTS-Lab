-- Phase 1 Security Remediation (VULN-003): Revocable Access JWTs & Session Revocation Tracking
-- Apply manually to Supabase PostgreSQL during deployment window (do not auto-run against production).

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "Session"
  ADD COLUMN IF NOT EXISTS "isRevoked" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS "Session_userId_idx" ON "Session" ("userId");
CREATE INDEX IF NOT EXISTS "Session_expiresAt_idx" ON "Session" ("expiresAt");
CREATE INDEX IF NOT EXISTS "Session_isRevoked_idx" ON "Session" ("isRevoked");
