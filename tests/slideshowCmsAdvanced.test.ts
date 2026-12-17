import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import HeroSlider from '../src/components/HeroSlider';
import { TooltipProvider } from '../src/components/ui/tooltip';
import { createApp } from '../api/_server/app';
import { config as serverConfig } from '../api/_server/config/supabase';
import { hasValidBannerImageMagicBytes } from '../api/_server/routes/slidesCms';
import { deleteAuthSessionById, insertAuthSession } from '../api/_server/services/sessionSecurity';
import {
  buildViewportDimensionAdvisories,
  computeBannerLifecycleStatus,
  computeBannerStats,
  DEFAULT_DESKTOP_IMAGE_CONFIG,
  DEFAULT_MOBILE_IMAGE_CONFIG,
  isoToKathmanduDateAndTime,
  isPromotionalBannerPublicEligible,
  normalizeViewportImageConfig,
  parseKathmanduDateTimeToIso,
  PromotionalBannerRecord,
  sanitizeBannerCtaUrl,
} from '../src/types/promotionalBanner';

const JWT_SECRET = serverConfig.jwtSecret;

describe('MTS Lab Promotional Slideshow CMS — Comprehensive Unit & Integration Suite', () => {
  let server: http.Server;
  let baseUrl: string;
  let superAdminToken: string;
  let receptionistToken: string;

  const createdBannerIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdSessionIds: string[] = [];
  const uploadedLocalFiles: string[] = [];
  let originalSettingsBackup: any = null;

  async function issueSessionToken(userRow: any, expiresIn: jwt.SignOptions['expiresIn'] = '1h') {
    const sessionId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const refreshHash = crypto.createHash('sha256').update(crypto.randomBytes(24)).digest('hex');
    await insertAuthSession({
      id: sessionId,
      userId: userRow.id,
      refreshToken: refreshHash,
      deviceIdentifier: null,
      deviceName: 'Test Suite Runner',
      deviceType: 'DESKTOP',
      isRevoked: false,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      lastActiveAt: nowIso,
      createdAt: nowIso,
    });
    createdSessionIds.push(sessionId);
    const payload: Record<string, any> = {
      id: userRow.id,
      email: userRow.email,
      role: userRow.role,
      name: userRow.name || userRow.role,
      sid: sessionId,
    };
    if (typeof userRow.tokenVersion === 'number' && Number.isFinite(userRow.tokenVersion)) {
      payload.tv = userRow.tokenVersion;
    }
    return jwt.sign(payload, JWT_SECRET, { expiresIn });
  }

  before(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const { supabaseAdmin } = await import('../api/_server/config/supabase');
    let { data: activeStaff, error: staffErr } = await supabaseAdmin
      .from('User')
      .select('id, email, role, name, tokenVersion')
      .is('deletedAt', null)
      .eq('isActive', true)
      .in('role', ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']);
    if (staffErr) {
      const retry = await supabaseAdmin
        .from('User')
        .select('id, email, role, name')
        .is('deletedAt', null)
        .eq('isActive', true)
        .in('role', ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']);
      activeStaff = retry.data as any;
    }

    const superAdminUser = (activeStaff || []).find((u: any) => u.role === 'SUPER_ADMIN') || {
      id: 'bd2bd9a4-f6a6-4168-871f-7ed8f9731591',
      email: 'amitsharma64017900@gmail.com',
      role: 'SUPER_ADMIN',
      name: 'Super Admin',
    };
    const receptionistUser = (activeStaff || []).find((u: any) => u.role === 'RECEPTIONIST') || {
      id: '55c09991-052c-4356-8887-55056834fe55',
      email: 'pramilashrestha597@gmail.com',
      role: 'RECEPTIONIST',
      name: 'Receptionist',
    };

    superAdminToken = await issueSessionToken(superAdminUser, '1h');
    receptionistToken = await issueSessionToken(receptionistUser, '1h');

    // Snapshot timing settings so test mutations restore cleanly
    const settingsRes = await fetch(`${baseUrl}/api/admin/slides-cms/settings`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (settingsRes.ok) {
      const json: any = await settingsRes.json();
      originalSettingsBackup = json.settings;
    }
  });

  after(async () => {
    for (const id of createdBannerIds) {
      await fetch(`${baseUrl}/api/admin/slides-cms/banners/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${superAdminToken}` },
      }).catch(() => {});
    }

    for (const catId of createdCategoryIds) {
      await fetch(`${baseUrl}/api/admin/slides-cms/categories/${catId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${superAdminToken}` },
      }).catch(() => {});
    }

    if (originalSettingsBackup) {
      await fetch(`${baseUrl}/api/admin/slides-cms/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${superAdminToken}`,
        },
        body: JSON.stringify(originalSettingsBackup),
      }).catch(() => {});
    }

    for (const sid of createdSessionIds) {
      await deleteAuthSessionById(sid).catch(() => {});
    }

    for (const relPath of uploadedLocalFiles) {
      if (relPath.startsWith('/uploads/')) {
        const full = path.join(process.cwd(), 'uploads', path.basename(relPath));
        if (fs.existsSync(full)) {
          try {
            fs.unlinkSync(full);
          } catch (_) {}
        }
      }
    }

    await new Promise<void>((resolve) => {
      server?.close(() => resolve());
    });
  });

  test('1. CTA URL sanitizer blocks unsafe schemes and allows internal paths & https URLs', () => {
    assert.equal(sanitizeBannerCtaUrl('/services'), '/services');
    assert.equal(sanitizeBannerCtaUrl('/shop?category=iphone'), '/shop?category=iphone');
    assert.equal(
      sanitizeBannerCtaUrl('https://mobiletechnologystation.com.np/services'),
      'https://mobiletechnologystation.com.np/services'
    );
    assert.equal(sanitizeBannerCtaUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeBannerCtaUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeBannerCtaUrl('//evil.example.com'), null);
    assert.equal(sanitizeBannerCtaUrl('vbscript:msgbox(1)'), null);
  });

  test('2. Asia/Kathmandu (+05:45) schedule conversions round-trip deterministically', () => {
    const startRes = parseKathmanduDateTimeToIso('2026-12-20', '09:30');
    assert.equal(startRes.error, undefined);
    assert.equal(startRes.iso, '2026-12-20T03:45:00.000Z'); // 09:30 - 05:45 = 03:45 UTC

    const parts = isoToKathmanduDateAndTime(startRes.iso);
    assert.deepEqual(parts, { date: '2026-12-20', time: '09:30' });

    const invalidCal = parseKathmanduDateTimeToIso('2026-02-30', '10:00');
    assert.ok(invalidCal.error);
  });

  test('3. Lifecycle status computation transitions accurately across Draft, Scheduled, Active, Expired, Inactive', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    const past = '2026-12-01T00:00:00.000Z';
    const future = '2026-12-25T00:00:00.000Z';
    const recentPast = '2026-12-09T00:00:00.000Z';

    assert.equal(
      computeBannerLifecycleStatus(
        { isPublished: false, isActive: true, scheduleStartAt: null, scheduleEndAt: null },
        now
      ),
      'DRAFT'
    );
    assert.equal(
      computeBannerLifecycleStatus(
        { isPublished: true, isActive: false, scheduleStartAt: null, scheduleEndAt: null },
        now
      ),
      'INACTIVE'
    );
    assert.equal(
      computeBannerLifecycleStatus(
        { isPublished: true, isActive: true, scheduleStartAt: future, scheduleEndAt: null },
        now
      ),
      'SCHEDULED'
    );
    assert.equal(
      computeBannerLifecycleStatus(
        { isPublished: true, isActive: true, scheduleStartAt: past, scheduleEndAt: recentPast },
        now
      ),
      'EXPIRED'
    );
    assert.equal(
      computeBannerLifecycleStatus(
        { isPublished: true, isActive: true, scheduleStartAt: past, scheduleEndAt: future },
        now
      ),
      'ACTIVE'
    );
  });

  test('4. Dimension advisories and viewport config normalization sanitize CSS values safely', () => {
    const cleanDesktop = normalizeViewportImageConfig(
      {
        width: '100%',
        height: '450px',
        aspectRatio: '16/5',
        objectFit: 'contain',
        objectPosition: 'custom',
        focalX: 120,
        focalY: -10,
      },
      DEFAULT_DESKTOP_IMAGE_CONFIG
    );
    assert.equal(cleanDesktop.objectFit, 'contain');
    assert.equal(cleanDesktop.objectPosition, 'custom');
    assert.equal(cleanDesktop.focalX, 100);
    assert.equal(cleanDesktop.focalY, 0);

    const maliciousCss = normalizeViewportImageConfig(
      { width: 'expression(alert(1))', height: 'url(evil)' },
      DEFAULT_MOBILE_IMAGE_CONFIG
    );
    assert.equal(maliciousCss.width, DEFAULT_MOBILE_IMAGE_CONFIG.width);
    assert.equal(maliciousCss.height, DEFAULT_MOBILE_IMAGE_CONFIG.height);

    const desktopWarnings = buildViewportDimensionAdvisories('desktop', 800, 900);
    assert.ok(desktopWarnings.length >= 2);
    const idealDesktopWarnings = buildViewportDimensionAdvisories('desktop', 1920, 600);
    assert.equal(idealDesktopWarnings.length, 0);
  });

  test('5. Magic-byte signature verification blocks spoofed binaries and allows real images', () => {
    const validPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    assert.equal(hasValidBannerImageMagicBytes(validPng, 'image/png'), true);
    assert.equal(hasValidBannerImageMagicBytes(validPng, 'image/jpeg'), false);

    const fakeExecutable = Buffer.from('MZ900000ThisIsNotAPngFileAtAll', 'utf-8');
    assert.equal(hasValidBannerImageMagicBytes(fakeExecutable, 'image/png'), false);
    assert.equal(hasValidBannerImageMagicBytes(fakeExecutable, 'image/webp'), false);
  });

  test('6. RBAC enforces ADMIN / SUPER_ADMIN on CMS routes and rejects unauthorized/lower roles', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/admin/slides-cms/overview`);
    assert.equal(unauthRes.status, 401);

    const wrongRoleRes = await fetch(`${baseUrl}/api/admin/slides-cms/overview`, {
      headers: { Authorization: `Bearer ${receptionistToken}` },
    });
    assert.equal(wrongRoleRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/admin/slides-cms/overview`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    assert.equal(adminRes.status, 200);
  });

  test('7. Image upload endpoint enforces MIME + magic bytes, accepts valid PNG, and extracts dimensions', async () => {
    // Reject spoofed file claiming to be image/png
    const spoofForm = new FormData();
    spoofForm.append(
      'image',
      new Blob([Buffer.from('not a real png image binary payload')], { type: 'image/png' }),
      'spoof.png'
    );
    const spoofRes = await fetch(`${baseUrl}/api/admin/slides-cms/upload-image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` },
      body: spoofForm,
    });
    assert.equal(spoofRes.status, 400);

    // Reject unsupported text/plain mime
    const badMimeForm = new FormData();
    badMimeForm.append(
      'image',
      new Blob([Buffer.from('hello world text file')], { type: 'text/plain' }),
      'notes.txt'
    );
    const badMimeRes = await fetch(`${baseUrl}/api/admin/slides-cms/upload-image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` },
      body: badMimeForm,
    });
    assert.equal(badMimeRes.status, 400);

    // Upload valid 1x1 PNG
    const validPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    const validForm = new FormData();
    validForm.append('image', new Blob([validPng], { type: 'image/png' }), 'hero-banner.png');
    validForm.append('viewport', 'desktop');

    const okRes = await fetch(`${baseUrl}/api/admin/slides-cms/upload-image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` },
      body: validForm,
    });
    assert.equal(okRes.status, 201);
    const okJson: any = await okRes.json();
    assert.equal(okJson.success, true);
    assert.ok(okJson.url);
    assert.equal(okJson.width, 1);
    assert.equal(okJson.height, 1);
    uploadedLocalFiles.push(okJson.url);
  });

  test('8. Full Banner Lifecycle CRUD, Validation, Categories, Scheduling, Reorder, Duplicate & Public Filtering', async () => {
    // A. Reject unsafe CTA URL
    const unsafeRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        title: 'Bad CTA Banner',
        desktopImageUrl: '/assets/images/display-replacement.jpg',
        ctaText: 'Click',
        ctaUrl: 'javascript:alert(1)',
        isPublished: true,
      }),
    });
    assert.equal(unsafeRes.status, 400);

    // B. Reject inverted schedule (end <= start)
    const badSchedRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        title: 'Bad Schedule Banner',
        desktopImageUrl: '/assets/images/display-replacement.jpg',
        scheduleStartDate: '2026-12-20',
        scheduleStartTime: '12:00',
        scheduleEndDate: '2026-12-19',
        scheduleEndTime: '12:00',
        isPublished: true,
      }),
    });
    assert.equal(badSchedRes.status, 400);

    // C. Reject publishing without desktop image
    const missingImgRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        title: 'No Image Publish Attempt',
        desktopImageUrl: '',
        isPublished: true,
      }),
    });
    assert.equal(missingImgRes.status, 400);

    // D. Create custom Banner Category
    const catRes = await fetch(`${baseUrl}/api/admin/slides-cms/categories`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        name: `Test Campaign ${Date.now()}`,
        color: '#059669',
      }),
    });
    assert.equal(catRes.status, 201);
    const catJson: any = await catRes.json();
    createdCategoryIds.push(catJson.category.id);

    // E. Create Active Published Banner WITHOUT CTA button (allowed!)
    const activeRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        eyebrowLabel: 'PREMIUM SMARTPHONE REPAIR',
        title: 'Professional iPhone Display Replacement',
        subtitle: 'Precision Repair. Reliable Results.',
        promotionalDescription: 'Factory-calibrated TrueTone display refurbishment.',
        categoryId: catJson.category.id,
        desktopImageUrl: '/assets/images/display-replacement.jpg',
        mobileImageUrl: '/assets/images/front-glass-change.jpg',
        desktopConfig: { aspectRatio: '16/5', objectFit: 'cover', objectPosition: 'center' },
        mobileConfig: { aspectRatio: '3/4', objectFit: 'cover', objectPosition: 'top' },
        displayOrder: 2,
        isPublished: true,
        isActive: true,
      }),
    });
    assert.equal(activeRes.status, 201);
    const activeBanner: PromotionalBannerRecord = (await activeRes.json()).banner;
    createdBannerIds.push(activeBanner.id);
    assert.equal(activeBanner.lifecycleStatus, 'ACTIVE');
    assert.equal(activeBanner.ctaText, null);

    // F. Create Scheduled Future Banner (Kathmandu year 2099)
    const schedRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        title: 'Future Festival Offer',
        desktopImageUrl: '/assets/images/back-glass-change.jpg',
        categoryId: catJson.category.id,
        scheduleStartDate: '2099-01-01',
        scheduleStartTime: '00:00',
        isPublished: true,
        isActive: true,
      }),
    });
    assert.equal(schedRes.status, 201);
    const schedBanner: PromotionalBannerRecord = (await schedRes.json()).banner;
    createdBannerIds.push(schedBanner.id);
    assert.equal(schedBanner.lifecycleStatus, 'SCHEDULED');

    // G. Prevent deleting category currently assigned to banners
    const delCatInUse = await fetch(
      `${baseUrl}/api/admin/slides-cms/categories/${catJson.category.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${superAdminToken}` },
      }
    );
    assert.equal(delCatInUse.status, 409);

    // H. Duplicate Active Banner -> becomes DRAFT copy
    const dupRes = await fetch(
      `${baseUrl}/api/admin/slides-cms/banners/${activeBanner.id}/duplicate`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${superAdminToken}` },
      }
    );
    assert.equal(dupRes.status, 201);
    const dupBanner: PromotionalBannerRecord = (await dupRes.json()).banner;
    createdBannerIds.push(dupBanner.id);
    assert.equal(dupBanner.lifecycleStatus, 'DRAFT');
    assert.equal(dupBanner.isPublished, false);

    // I. Public feed excludes DRAFT and SCHEDULED banners and includes ACTIVE banner
    const pubRes = await fetch(`${baseUrl}/api/public/promotional-banners`);
    assert.equal(pubRes.status, 200);
    const pubJson: any = await pubRes.json();
    const pubIds = (pubJson.banners || []).map((b: PromotionalBannerRecord) => b.id);
    assert.ok(pubIds.includes(activeBanner.id));
    assert.equal(pubIds.includes(schedBanner.id), false);
    assert.equal(pubIds.includes(dupBanner.id), false);

    // J. Update timing settings & verify persisted
    const timingRes = await fetch(`${baseUrl}/api/admin/slides-cms/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        autoplayEnabled: true,
        slideDurationSeconds: 7,
        transitionStyle: 'slide',
        transitionDurationMs: 450,
        pauseOnHover: true,
        pauseOnFocus: true,
      }),
    });
    assert.equal(timingRes.status, 200);
    const timingJson: any = await timingRes.json();
    assert.equal(timingJson.settings.slideDurationSeconds, 7);
    assert.equal(timingJson.settings.transitionStyle, 'slide');

    // K. Compute stats helper matches lifecycle categories
    const stats = computeBannerStats([activeBanner, schedBanner, dupBanner]);
    assert.equal(stats.total, 3);
    assert.equal(stats.active, 1);
    assert.equal(stats.scheduled, 1);
    assert.equal(stats.draft, 1);

    assert.equal(isPromotionalBannerPublicEligible(activeBanner), true);
    assert.equal(isPromotionalBannerPublicEligible(schedBanner), false);
    assert.equal(isPromotionalBannerPublicEligible(dupBanner), false);
  });

  test('9. Home Hero Connected to Slideshow CMS, Hardcoded AI Images Removed & Shop Banners Strictly Separate', async () => {
    // 1. Legacy slides endpoint remains non-destructive if queried directly
    const legacySlidesRes = await fetch(`${baseUrl}/api/slides`);
    assert.equal(legacySlidesRes.status, 200);
    const legacySlides: any = await legacySlidesRes.json();
    assert.ok(Array.isArray(legacySlides));

    // 2. HeroSlider connects directly to /public/promotional-banners, not legacy /slides or /shop/banners
    const homeSource = fs.readFileSync(path.join(process.cwd(), 'src/pages/Home.tsx'), 'utf-8');
    const heroSource = fs.readFileSync(path.join(process.cwd(), 'src/components/HeroSlider.tsx'), 'utf-8');
    const shopBannersSource = fs.readFileSync(
      path.join(process.cwd(), 'src/pages/dashboard/shop/ShopBannersPage.tsx'),
      'utf-8'
    );
    const cmsSource = fs.readFileSync(
      path.join(process.cwd(), 'src/pages/dashboard/SlideshowManagement.tsx'),
      'utf-8'
    );
    const apiSource = fs.readFileSync(path.join(process.cwd(), 'src/services/api.ts'), 'utf-8');
    const realtimeSource = fs.readFileSync(path.join(process.cwd(), 'src/services/realtime.ts'), 'utf-8');

    assert.equal(homeSource.includes('<HeroSlider'), true);
    assert.equal(heroSource.includes('/public/promotional-banners'), true);
    assert.equal(heroSource.includes('forceFresh: true'), true);
    assert.equal(heroSource.includes("'/slides'"), false);
    assert.equal(heroSource.includes('/public/shop/banners'), false);

    // 3. Zero hardcoded FALLBACK_SLIDES or old AI-generated placeholder banner image paths in HeroSlider
    assert.equal(heroSource.includes('FALLBACK_SLIDES'), false);
    assert.equal(heroSource.includes('front_glass_repair_1786719176945.jpg'), false);
    assert.equal(heroSource.includes('phone_repair_lab_1786719222650.jpg'), false);
    assert.equal(heroSource.includes('display_replace_1786719191504.jpg'), false);
    assert.equal(heroSource.includes('back_glass_fix_1786719207185.jpg'), false);

    // 4. Desktop/mobile fallback + empty-state rendering + Shop Management isolation
    assert.equal(heroSource.includes('mobileImage = currentSlide.mobileImageUrl || desktopImage'), true);
    assert.equal(heroSource.includes('Precision Smartphone Repair'), true);
    assert.equal(shopBannersSource.includes('slides-cms'), false);
    assert.equal(cmsSource.includes('/shop/banners'), false);

    // 5. Cache invalidation & realtime sync configured for Slideshow CMS entities
    assert.equal(apiSource.includes('/public/promotional-banners'), true);
    assert.equal(realtimeSource.includes('promotionalbanner'), true);
    assert.equal(realtimeSource.includes('slideshowsettings'), true);
  });

  test('10. Exhaustive RBAC Matrix: Slideshow CMS restricted strictly to SUPER_ADMIN & ADMIN across backend, routes & UI', async () => {
    const { authorize } = await import('../api/_server/middleware/rbac');
    const {
      ALL_STAFF_AND_USER_ROLES,
      SLIDESHOW_CMS_ROLES,
      resolveDashboardRouteMeta,
    } = await import('../src/lib/dashboardRoutes');

    assert.deepEqual([...SLIDESHOW_CMS_ROLES], ['SUPER_ADMIN', 'ADMIN']);

    // A. Frontend Route Metadata Authorization Matrix
    for (const role of [...ALL_STAFF_AND_USER_ROLES, 'SUPERADMIN', 'CUSTOMER']) {
      const resolved = resolveDashboardRouteMeta('/dashboard/slides', role);
      const expectedAllowed = role === 'SUPER_ADMIN' || role === 'SUPERADMIN' || role === 'ADMIN';
      assert.equal(
        resolved.isAuthorized,
        expectedAllowed,
        `Route metadata for /dashboard/slides should evaluate isAuthorized=${expectedAllowed} for role ${role}`
      );
    }

    // B. Backend RBAC Middleware Matrix across all system roles
    const guard = authorize([...SLIDESHOW_CMS_ROLES]);
    for (const role of [...ALL_STAFF_AND_USER_ROLES, 'SUPERADMIN', 'CUSTOMER']) {
      let nextCalled = false;
      let statusCode = 200;
      const req: any = { user: { id: 'rbac-test', email: 'rbac@test.local', role } };
      const res: any = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json() {
          return this;
        },
      };
      guard(req, res, () => {
        nextCalled = true;
      });
      const expectedAllowed = role === 'SUPER_ADMIN' || role === 'SUPERADMIN' || role === 'ADMIN';
      assert.equal(nextCalled, expectedAllowed, `Backend authorize() mismatch for role ${role}`);
      if (!expectedAllowed) {
        assert.equal(statusCode, 403, `Unauthorized role ${role} must receive HTTP 403`);
      }
    }

    // C. Real DB HTTP endpoint check against any additional non-admin roles present in DB
    const { supabaseAdmin } = await import('../api/_server/config/supabase');
    let { data: staffUsers, error: staffListErr } = await supabaseAdmin
      .from('User')
      .select('id, email, role, name, tokenVersion')
      .is('deletedAt', null)
      .eq('isActive', true)
      .in('role', ['ADMIN', 'MANAGER', 'TECHNICIAN', 'ACCOUNTANT', 'RECEPTIONIST']);
    if (staffListErr) {
      const retry = await supabaseAdmin
        .from('User')
        .select('id, email, role, name')
        .is('deletedAt', null)
        .eq('isActive', true)
        .in('role', ['ADMIN', 'MANAGER', 'TECHNICIAN', 'ACCOUNTANT', 'RECEPTIONIST']);
      staffUsers = retry.data as any;
    }

    for (const staffUser of staffUsers || []) {
      const token = await issueSessionToken(staffUser, '15m');
      const res = await fetch(`${baseUrl}/api/admin/slides-cms/overview`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const shouldAllow = staffUser.role === 'ADMIN' || staffUser.role === 'SUPER_ADMIN';
      assert.equal(
        res.status,
        shouldAllow ? 200 : 403,
        `Live HTTP /api/admin/slides-cms/overview for role ${staffUser.role}`
      );
    }

    // D. Component-level defense-in-depth RBAC guard in SlideshowManagement.tsx
    const cmsSource = fs.readFileSync(
      path.join(process.cwd(), 'src/pages/dashboard/SlideshowManagement.tsx'),
      'utf-8'
    );
    assert.match(cmsSource, /hasAnyRole\(user\?\.role,\s*SLIDESHOW_CMS_ROLES\)/);
    assert.match(cmsSource, /if \(!hasCmsAccess\)/);
  });

  test('11. Responsive Layout, Zero-Overflow Fixed Tables, Skeleton Parity & Clean Typography Audit', () => {
    const cmsSource = fs.readFileSync(
      path.join(process.cwd(), 'src/pages/dashboard/SlideshowManagement.tsx'),
      'utf-8'
    );
    const skeletonSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/slideshow/SlideshowCmsSkeleton.tsx'),
      'utf-8'
    );
    const slideshowCompSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/slideshow/PromotionalBannerSlideshow.tsx'),
      'utf-8'
    );
    const timingSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/slideshow/SlideshowTimingDialog.tsx'),
      'utf-8'
    );
    const previewSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/slideshow/BannerLivePreviewModal.tsx'),
      'utf-8'
    );
    const catSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/slideshow/BannerCategoriesDialog.tsx'),
      'utf-8'
    );

    // 1. Zero horizontal scroll table-fixed + colgroup architecture across desktop & tablet
    assert.match(cmsSource, /isCollapsed \? 'lg:block' : 'xl:block'/);
    assert.match(cmsSource, /isCollapsed \? 'lg:hidden' : 'xl:hidden'/);
    assert.match(cmsSource, /table-fixed/);
    assert.match(cmsSource, /<colgroup>/);
    assert.doesNotMatch(cmsSource, /overflow-x-auto/);
    assert.doesNotMatch(cmsSource, /min-w-\[240px\]/);

    // 2. All 6 action controls stay present & unclipped in SlideshowManagement
    assert.match(cmsSource, /New Banner/);
    assert.match(cmsSource, /Preview Slideshow/);
    assert.match(cmsSource, /DashboardRefreshButton/);
    assert.match(cmsSource, /alwaysShowLiveBadge/);
    assert.match(cmsSource, /Timing \(/);
    assert.match(cmsSource, /Categories \(/);

    // 3. Skeleton parity matches stats, filters, mobile cards, tablet table & desktop table
    assert.match(skeletonSource, /SlideshowCmsStatsSkeleton/);
    assert.match(skeletonSource, /SlideshowCmsFiltersSkeleton/);
    assert.match(skeletonSource, /SlideshowCmsListSkeleton/);
    assert.match(skeletonSource, /isCollapsed \? 'lg:block' : 'xl:block'/);
    assert.match(skeletonSource, /table-fixed/);

    // 4. Clean visual polish: no Sparkles AI-slop icons & guarded modal header close padding
    assert.doesNotMatch(slideshowCompSource, /Sparkles/);
    assert.doesNotMatch(timingSource, /Sparkles/);
    assert.match(timingSource, /DialogHeader className="[^"]*pr-12/);
    assert.match(previewSource, /DialogHeader className="[^"]*pr-12/);
    assert.match(catSource, /DialogHeader className="[^"]*pr-12/);
  });

  test('12. End-to-End Home Feed Publishing Flow: Draft -> Publish -> Edit -> Order -> Schedule/Expire -> Deactivate', async () => {
    // 1. Draft banner is hidden from public Home endpoint
    const draftRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        eyebrowLabel: 'E2E DRAFT',
        title: 'E2E Draft Banner',
        subtitle: 'Initial Draft Subtitle',
        desktopImageUrl: '/uploads/promo-banner-draft-check.jpg',
        isPublished: false,
        isActive: true,
        displayOrder: 90,
      }),
    });
    assert.equal(draftRes.status, 201);
    const draftBanner: PromotionalBannerRecord = (await draftRes.json()).banner;
    createdBannerIds.push(draftBanner.id);

    let pubRes = await fetch(`${baseUrl}/api/public/promotional-banners`);
    let pubJson: any = await pubRes.json();
    assert.equal((pubJson.banners || []).some((b: any) => b.id === draftBanner.id), false);

    // 2. Publish & activate -> immediately appears on Home public feed
    const pubUpdateRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners/${draftBanner.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({ isPublished: true, isActive: true }),
    });
    assert.equal(pubUpdateRes.status, 200);

    pubRes = await fetch(`${baseUrl}/api/public/promotional-banners`);
    pubJson = await pubRes.json();
    assert.equal((pubJson.banners || []).some((b: any) => b.id === draftBanner.id), true);

    // 3. Edit title, subtitle, CTA & verify updated values appear immediately
    const editRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners/${draftBanner.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        title: 'E2E Updated Active Banner',
        subtitle: 'Refreshed Subtitle',
        ctaText: 'Book Now',
        ctaUrl: '/services?q=OLED',
      }),
    });
    assert.equal(editRes.status, 200);

    pubRes = await fetch(`${baseUrl}/api/public/promotional-banners`);
    pubJson = await pubRes.json();
    const matchedEdited = (pubJson.banners || []).find((b: any) => b.id === draftBanner.id);
    assert.ok(matchedEdited);
    assert.equal(matchedEdited.title, 'E2E Updated Active Banner');
    assert.equal(matchedEdited.subtitle, 'Refreshed Subtitle');
    assert.equal(matchedEdited.ctaText, 'Book Now');
    assert.equal(matchedEdited.ctaUrl, '/services?q=OLED');

    // 4. Create second active banner with lower displayOrder -> appears before first banner
    const secondRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        title: 'E2E Priority Banner',
        desktopImageUrl: '/uploads/promo-banner-priority-check.jpg',
        isPublished: true,
        isActive: true,
        displayOrder: 1,
      }),
    });
    assert.equal(secondRes.status, 201);
    const secondBanner: PromotionalBannerRecord = (await secondRes.json()).banner;
    createdBannerIds.push(secondBanner.id);

    pubRes = await fetch(`${baseUrl}/api/public/promotional-banners`);
    pubJson = await pubRes.json();
    const orders = (pubJson.banners || []).map((b: any) => b.id);
    assert.ok(orders.includes(secondBanner.id));
    assert.ok(orders.includes(draftBanner.id));
    assert.ok(orders.indexOf(secondBanner.id) < orders.indexOf(draftBanner.id));

    // 5. Expired banner is excluded from Home public feed
    const expiredRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        title: 'E2E Expired Banner',
        desktopImageUrl: '/uploads/promo-banner-expired-check.jpg',
        scheduleStartDate: '2020-01-01',
        scheduleStartTime: '00:00',
        scheduleEndDate: '2020-01-02',
        scheduleEndTime: '23:59',
        isPublished: true,
        isActive: true,
      }),
    });
    assert.equal(expiredRes.status, 201);
    const expiredBanner: PromotionalBannerRecord = (await expiredRes.json()).banner;
    createdBannerIds.push(expiredBanner.id);
    assert.equal(expiredBanner.lifecycleStatus, 'EXPIRED');

    pubRes = await fetch(`${baseUrl}/api/public/promotional-banners`);
    pubJson = await pubRes.json();
    assert.equal((pubJson.banners || []).some((b: any) => b.id === expiredBanner.id), false);

    // 6. Deactivate banner -> removed from Home public feed immediately
    const deactRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners/${draftBanner.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(deactRes.status, 200);

    pubRes = await fetch(`${baseUrl}/api/public/promotional-banners`);
    pubJson = await pubRes.json();
    assert.equal((pubJson.banners || []).some((b: any) => b.id === draftBanner.id), false);
  });

  test('13. HeroSlider Controls Layout: Single Bottom-Left Row in Counter -> Progress -> Pause/Play -> Previous -> Next Order', () => {
    const heroSource = fs.readFileSync(path.join(process.cwd(), 'src/components/HeroSlider.tsx'), 'utf-8');

    const controlsStart = heroSource.indexOf('Bottom-Left Unified Slideshow Controls');
    assert.notEqual(controlsStart, -1, 'Bottom-left unified controls section must exist');
    const controlsBlock = heroSource.slice(controlsStart);

    // Verify exact order of all 5 controls inside the bottom-left group
    const idxCounter = controlsBlock.indexOf('1. Slide Counter');
    const idxProgress = controlsBlock.indexOf('2. Progress Indicator Bar');
    const idxPausePlay = controlsBlock.indexOf('3. Pause / Play Autoplay Toggle');
    const idxPrev = controlsBlock.indexOf('aria-label="Previous Slide"');
    const idxNext = controlsBlock.indexOf('aria-label="Next Slide"');

    assert.ok(idxCounter !== -1 && idxProgress !== -1 && idxPausePlay !== -1 && idxPrev !== -1 && idxNext !== -1);
    assert.ok(idxCounter < idxProgress, 'Counter must precede Progress Bar');
    assert.ok(idxProgress < idxPausePlay, 'Progress Bar must precede Pause/Play');
    assert.ok(idxPausePlay < idxPrev, 'Pause/Play must precede Previous button');
    assert.ok(idxPrev < idxNext, 'Previous button must precede Next button');

    // Verify single Previous and single Next button (no duplicates or bottom-right container)
    assert.equal((heroSource.match(/aria-label="Previous Slide"/g) || []).length, 1);
    assert.equal((heroSource.match(/aria-label="Next Slide"/g) || []).length, 1);
    assert.equal(controlsBlock.includes('justify-between'), false);
    assert.equal(controlsBlock.includes('justify-start'), true);

    // Verify mobile WhatsApp right-side clearance and safe-area inset bottom padding
    assert.equal(controlsBlock.includes('pr-16 sm:pr-0'), true);
    assert.equal(heroSource.includes('env(safe-area-inset-bottom)'), true);
  });

  test('14. HeroSlider Desktop Full-Bleed 100svh Layout, Carousel Timer Reset & Short-Viewport Rules', () => {
    const heroSource = fs.readFileSync(path.join(process.cwd(), 'src/components/HeroSlider.tsx'), 'utf-8');
    const cssSource = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf-8');

    // Mobile/tablet classes preserved untouched; desktop full-bleed 100svh applied to loading, empty, and active shells
    assert.equal((heroSource.match(/h-\[100dvh\] min-h-\[580px\] sm:min-h-\[640px\] max-h-\[1050px\]/g) || []).length, 3);
    assert.equal((heroSource.match(/lg:h-\[100svh\] lg:min-h-\[600px\] lg:max-h-none/g) || []).length, 3);
    assert.doesNotMatch(heroSource, /lg:max-h-\[760px\]/);

    // Fixed 84px overlay Navbar clearance and bottom-left controls positioning
    assert.equal((heroSource.match(/lg:pt-28/g) || []).length, 3);
    assert.equal((heroSource.match(/lg:pb-24/g) || []).length, 3);
    assert.match(heroSource, /lg:absolute lg:bottom-8/);
    assert.match(heroSource, /lg:px-12 2xl:px-16/);

    // Autoplay & Pause/Play synchronization and rapid-click responsiveness
    assert.match(heroSource, /window\.setTimeout\(/);
    assert.match(heroSource, /window\.clearTimeout\(timer\)/);
    assert.doesNotMatch(heroSource, /window\.setInterval\(/);
    assert.match(heroSource, /\[next,\s*isEffectivelyPaused,\s*total,\s*activeIndex,\s*progressKey,\s*autoplayDurationMs\]/);
    assert.match(heroSource, /handleToggleManualPause/);
    assert.match(heroSource, /setIsHovered\(false\)/);
    assert.match(heroSource, /setIsFocusWithin\(false\)/);
    assert.match(heroSource, /data-hero-controls="true"/);
    assert.match(heroSource, /aria-pressed=\{isManuallyPaused\}/);
    assert.match(heroSource, /<AnimatePresence initial=\{false\}>/);

    // CSS fallback (100vh -> 100svh) and short-viewport safeguards strictly scoped to min-width: 1024px
    assert.match(cssSource, /@media \(min-width: 1024px\)\s*\{\s*\.mts-home-hero-shell\s*\{\s*height:\s*100vh;\s*height:\s*100svh;/);
    assert.match(cssSource, /@media \(min-width: 1024px\) and \(max-height: 780px\)/);
    assert.match(cssSource, /@media \(min-width: 1024px\) and \(max-height: 620px\)/);
  });

  test('15. HeroSlider SSR Markup Contains Desktop Full-Bleed Shell Classes', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          TooltipProvider,
          null,
          React.createElement(HeroSlider)
        )
      )
    );

    assert.equal(html.includes('mts-home-hero-shell'), true);
    assert.equal(html.includes('lg:h-[100svh]'), true);
    assert.equal(html.includes('lg:min-h-[600px]'), true);
    assert.equal(html.includes('lg:max-h-none'), true);
    assert.equal(html.includes('lg:pt-28'), true);
    assert.equal(html.includes('lg:pb-24'), true);
  });
});


