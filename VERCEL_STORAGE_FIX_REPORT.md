# MTS Lab — Vercel Serverless Filesystem & Storage Fix Report

- **Branch:** `security/phase3-hardening`
- **Target Runtime:** Vercel Serverless Functions (`regions: ["bom1"]`, read-only `/var/task` bundle directory) + Supabase PostgreSQL + Cloudinary

---

## 1. Problem Diagnosis
In Vercel serverless deployments, the application root (`/var/task`) is read-only (`EROFS` / `ENOENT` on `mkdirSync` / `writeFileSync`), and `/tmp` is non-shared and ephemeral across lambda invocations and cold starts. Legacy code paths exhibited three serverless hazards:
1. Local JSON caches and persistence fallbacks (`shopStorage.ts`, `promotionalBannersStorage.ts`, `slidesStorage.ts`, `smsStorage.ts`, `systemThemeService.ts`, `damageStorage.ts`, `financialStorage.ts`, `protectedAuditStorage.ts`, `repairPrices.ts`) attempted filesystem directory creation or file writes under `process.cwd()`.
2. `api/_server/routes/upload.ts` risked silently falling back to `/uploads/` local disk writes if Cloudinary credentials were absent, creating ephemeral URLs that 404 across lambdas.
3. Missing `/uploads/*` requests in Vercel fell through `vercel.json` catch-all `/(.*)` -> `/index.html`, returning `200 text/html` for broken image/PDF URLs instead of `404` JSON, and process-local security state (`rateLimitStore`, reset JTI tracking) did not synchronize across Vercel function instances.

---

## 2. Remediations Implemented

1. **Production Filesystem Guardrails (`isProductionEnvironment()`)**
   - `api/_server/app.ts`: Never creates `uploads/` or `public/assets/images/` directories in production (`NODE_ENV === 'production' || VERCEL === '1'`). Mounts `/uploads` static serving only if the directory already exists, followed by an explicit JSON `404` handler:
     ```json
     { "success": false, "error": "NotFound", "message": "Uploaded media asset not found." }
     ```
   - `vercel.json`: Rewrites `/uploads/(.*)` to `/api/index.js` so stale upload URLs return a clean `404` JSON response rather than SPA HTML.
   - `api/_server/services/*` (`shopStorage.ts`, `promotionalBannersStorage.ts`, `slidesStorage.ts`, `smsStorage.ts`, `systemThemeService.ts`, `damageStorage.ts`, `financialStorage.ts`, `protectedAuditStorage.ts`, `repairPrices.ts`): Guarded local filesystem reads/writes with `isProductionEnvironment()` so Vercel production runs never fail with `EROFS`/`ENOENT` on `/var/task`, using PostgreSQL/Supabase as authoritative storage (with bounded in-memory snapshot/fallbacks only when offline in non-prod dev).

2. **Cloudinary-Enforced Media Uploads (`api/_server/routes/upload.ts`)**
   - When `isProductionEnvironment()` is true and Cloudinary is unconfigured, `saveVerifiedBufferLocally` fails closed with HTTP `503 StorageUnavailableError` instead of writing ephemeral local files (`LOCAL_STORAGE` is strictly non-production development only).
   - `GET /api/upload/status` and `POST /api/upload/test` report `UNCONFIGURED` (never claiming `LOCAL_STORAGE` works) in production when Cloudinary env vars are missing.
   - All uploads validate binary magic bytes (`JPEG`, `PNG`, `WebP`, `GIF`, `PDF`; SVG blocked) and generate CSPRNG UUID filenames/public IDs.

3. **Persistent PostgreSQL Serverless Security State (`api/_server/services/securityStateService.ts`)**
   - Added `SecurityState` model (`prisma/schema.prisma`) and SQL migration (`supabase/migrations/20261216_phase3_security_hardening.sql`) with `consume_security_rate_limit(...)` RPC (`FOR UPDATE` row-level sliding window) to persist auth/tracking/inquiry rate limits, deduplication markers, and single-use password reset token JTIs across all Vercel serverless instances.

4. **Database-Backed Leadership Media (`api/_server/routes/public.ts`, `src/pages/About.tsx`)**
   - Replaced ephemeral FS-only leadership photo storage assumptions with persistent DB/state loading via `/api/public/leadership-photos`.

---

## 3. Remaining Intentional Benign Local Memory State
- `lastPresenceUpdateMap` (`api/_server/middleware/auth.ts`): 60-second write throttle reducing redundant DB `lastActiveAt` updates.
- `serverCache.ts` (30s public catalog/slides TTL cache), `telemetryService.ts` (bounded latency/Web Vital ring buffers), and `realtimeSync.ts` (SSE catch-up window).

---

## 4. Verification
- Production server smoke check (`NODE_ENV=production node dist/server.cjs`): confirmed `/uploads/missing.png` returns `HTTP/1.1 404` `application/json` without creating local folders or throwing `ENOENT`.
- `npm run build`: bundled `dist/server.cjs` and `api/index.js` cleanly with zero warnings/errors blocking Vercel deployment.
- `tests/phase3SecurityAndStorage.test.ts`: verified `VULN-012` (`SecurityState` rate limits + reset JTI replay guard) and `VULN-013` (`/uploads/*` JSON `404`).
