# MTS Lab — Security & Compliance Audit Checklist

### Secrets & Environment Hardening
- [x] Zero hardcoded credentials or fallback JWT secrets in server, tracking, or test files (`VULN-02`)
- [x] Production startup fails closed when required Supabase or JWT secrets are missing
- [ ] Rotate any production secrets previously committed in repository history (pre-deployment operator action)

### Authentication, Sessions & 2FA
- [x] Bcrypt password hashing enforced and password/OTP hashes stripped from all API responses & real-time events (`VULN-01`, `VULN-03`)
- [x] Refresh tokens stored as SHA-256 digests in PostgreSQL `Session` records, rotated on refresh, and revoked on logout/logout-all/password-reset (`VULN-05`)
- [x] HttpOnly cookie refresh workflow without storing refresh tokens in browser `localStorage` (`VULN-12`)
- [x] CSPRNG 2FA OTP generation (`crypto.randomInt`) with verification attempt limits and resend cooldowns (`VULN-07`)
- [x] Login rate limiting, account lockout protection, and non-enumerating auth responses (`VULN-08`)
- [x] Database-backed single-use password reset tokens across stateless instances (`VULN-09`)

### Authorization & Access Control
- [x] Server-side RBAC enforced on `/api/users`, `/api/battery-warranties`, `/api/inventory`, `/api/repair-transfers`, `/api/repair-damage`, `/api/attendance`, `/api/jobs`, `/api/upload`, and `/api/events/recent` (`VULN-01`, `VULN-04`)
- [x] `SUPER_ADMIN` accounts protected against lower-privileged creation, modification, self-promotion, or credential/2FA tampering (`VULN-03`)
- [x] Explicit field allowlists enforced instead of raw `req.body` mass assignment (`VULN-04`)
- [x] RLS migration & read-only verification created and codebase-reviewed (`supabase/migrations/20261215_security_rls_hardening.sql`, `supabase/verification/rls_check.sql`, `SUPABASE_RLS_MANUAL_CHECKLIST.md`) (`VULN-007`)
- [ ] Apply `supabase/migrations/20261215_security_rls_hardening.sql` to **Staging** Supabase PostgreSQL and verify with `rls_check.sql` + `anon` key tests (`VULN-007`)
- [ ] Apply `supabase/migrations/20261215_security_rls_hardening.sql` to **Production** Supabase PostgreSQL after backup & staging sign-off (live DB is NOT protected until checked) (`VULN-007`)

### Input, File Upload & Output Hardening
- [x] Magic-byte verification, SVG rejection, and UUID filenames for uploaded images/documents (`VULN-10`)
- [x] PostgREST `.or()` filter sanitization across all search & lookup endpoints (`VULN-11`)
- [x] Safe DOM printing (`noopener,noreferrer` + sanitized DOM cloning instead of `document.write`) (`VULN-12`)
- [x] CSV and Excel formula-injection neutralization across backend & frontend exports (`VULN-13`)
- [x] Vulnerable `xlsx` (`0.18.5`) dependency removed in favor of `ExcelJS` (`VULN-17`)
- [x] Express `trust proxy`, `15mb` body cap, `X-Powered-By` removal, modern security headers, and production telemetry/error redaction (`VULN-14`, `VULN-15`, `VULN-16`)
- [x] Security documentation synchronized with actual architecture (`VULN-18`)
