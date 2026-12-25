import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ChristmasSnowfall,
  ChristmasSnowToggle,
  SNOW_PREFERENCE_STORAGE_KEY,
  WHATSAPP_POSITION_CHANGE_EVENT,
  isPublicSnowfallRoute,
  shouldShowPublicSnowfall,
  readSnowPreference,
  writeSnowPreference,
  getSnowToggleCorner,
  getCappedDevicePixelRatio,
  getResponsiveFlakeBudget,
  createSnowParticle,
  stepSnowParticle,
  getSparkleOpacity,
} from '../src/components/theme/ChristmasSnowfall';
import { ThemeProvider } from '../src/context/ThemeContext';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('Public Christmas Snowfall — route gating, theme gating, reduced motion, cleanup, and toggle', async (t) => {
  await t.test('1. Route gating allows all public/auth/status/404 pages and blocks dashboards & internal routes', () => {
    const allowedRoutes = [
      '/',
      '/services',
      '/services/iphone-display-replacement',
      '/shop',
      '/shop/iphone-15-pro-oled',
      '/track',
      '/track-repair',
      '/about',
      '/contact',
      '/login',
      '/signin',
      '/forgot-password',
      '/reset-password',
      '/privacy',
      '/terms',
      '/pending-approval',
      '/rejected-access',
      '/some-unknown-404-path',
      '/services/',
    ];

    for (const route of allowedRoutes) {
      assert.equal(isPublicSnowfallRoute(route), true, `Expected snowfall allowed on ${route}`);
    }

    const blockedRoutes = [
      '/dashboard',
      '/dashboard/',
      '/dashboard/overview',
      '/dashboard/theme-controller',
      '/DASHBOARD/repairs',
      '/technician',
      '/technician/',
      '/technician/overview',
      '/technician/repairs',
      '/repairs',
      '/repairs/abc-123',
    ];

    for (const route of blockedRoutes) {
      assert.equal(isPublicSnowfallRoute(route), false, `Expected snowfall blocked on ${route}`);
    }
  });

  await t.test('2. Theme gating enables snowfall strictly when effectiveTheme is christmas and toggle is on', () => {
    const nonChristmasThemes = [
      'neutral-default',
      'light',
      'dark',
      'night',
      'dashain',
      'tihar',
      'holi',
      'nepali-new-year',
      'international-new-year',
      'chhath',
    ];

    for (const theme of nonChristmasThemes) {
      assert.equal(
        shouldShowPublicSnowfall({ effectiveTheme: theme, pathname: '/', snowEnabled: true }),
        false,
        `Expected no snowfall on theme "${theme}"`
      );
    }

    assert.equal(
      shouldShowPublicSnowfall({ effectiveTheme: 'christmas', pathname: '/', snowEnabled: true }),
      true
    );
    assert.equal(
      shouldShowPublicSnowfall({ effectiveTheme: 'christmas', pathname: '/login', snowEnabled: true }),
      true
    );
    assert.equal(
      shouldShowPublicSnowfall({ effectiveTheme: 'christmas', pathname: '/', snowEnabled: false }),
      false
    );
    assert.equal(
      shouldShowPublicSnowfall({ effectiveTheme: 'christmas', pathname: '/dashboard', snowEnabled: true }),
      false
    );
  });

  await t.test('3. Visitor snow preference persists safely in storage and handles errors/invalid values', () => {
    const empty = createMemoryStorage();
    assert.equal(readSnowPreference(empty), true);

    writeSnowPreference(false, empty);
    assert.equal(empty.getItem(SNOW_PREFERENCE_STORAGE_KEY), 'false');
    assert.equal(readSnowPreference(empty), false);

    writeSnowPreference(true, empty);
    assert.equal(empty.getItem(SNOW_PREFERENCE_STORAGE_KEY), 'true');
    assert.equal(readSnowPreference(empty), true);

    const invalid = createMemoryStorage({ [SNOW_PREFERENCE_STORAGE_KEY]: 'maybe' });
    assert.equal(readSnowPreference(invalid), true);

    const throwing = {
      getItem() {
        throw new Error('storage blocked');
      },
      setItem() {
        throw new Error('storage blocked');
      },
    };
    assert.equal(readSnowPreference(throwing), true);
    assert.doesNotThrow(() => writeSnowPreference(false, throwing));
  });

  await t.test('4. Responsive particle budget and DPR cap protect phones, low-power devices, and 4K TVs', () => {
    const phone = getResponsiveFlakeBudget(390, 56, { hardwareConcurrency: 8, deviceMemory: 8 });
    const tablet = getResponsiveFlakeBudget(768, 56, { hardwareConcurrency: 8, deviceMemory: 8 });
    const laptop = getResponsiveFlakeBudget(1440, 56, { hardwareConcurrency: 8, deviceMemory: 8 });
    const tv = getResponsiveFlakeBudget(3840, 200, { hardwareConcurrency: 8, deviceMemory: 8 });

    assert.ok(phone < tablet, `Expected phone (${phone}) < tablet (${tablet})`);
    assert.ok(tablet < laptop, `Expected tablet (${tablet}) < laptop (${laptop})`);
    assert.ok(tv <= 60, `Expected TV count (${tv}) capped at <= 60`);

    const lowPower = getResponsiveFlakeBudget(1440, 56, { hardwareConcurrency: 2, deviceMemory: 2 });
    const saveData = getResponsiveFlakeBudget(1440, 56, { hardwareConcurrency: 8, isSaveData: true });
    const reduced = getResponsiveFlakeBudget(1440, 56, { hardwareConcurrency: 8, reducedMotion: true });

    assert.ok(lowPower < laptop, `Expected low-power (${lowPower}) < laptop (${laptop})`);
    assert.ok(saveData < laptop, `Expected save-data (${saveData}) < laptop (${laptop})`);
    assert.ok(reduced <= 14, `Expected reduced motion (${reduced}) <= 14`);

    assert.equal(getCappedDevicePixelRatio(1), 1);
    assert.equal(getCappedDevicePixelRatio(2), 2);
    assert.equal(getCappedDevicePixelRatio(3), 2);
    assert.equal(getCappedDevicePixelRatio(4), 2);
    assert.equal(getCappedDevicePixelRatio(0), 1);
    assert.equal(getCappedDevicePixelRatio(Number.NaN), 1);
  });

  await t.test('5. Reduced motion stops all falling, horizontal drift, and sparkle twinkling', () => {
    const flake = createSnowParticle(1280, 720, true, false, () => 0.42);
    const initialX = flake.x;
    const initialY = flake.y;

    stepSnowParticle(flake, 1280, 720, 0.05, 3.2, true, () => 0.5);
    assert.equal(flake.x, initialX, 'Expected zero horizontal drift under reduced motion');
    assert.equal(flake.y, initialY, 'Expected zero vertical fall under reduced motion');

    stepSnowParticle(flake, 1280, 720, 0.05, 3.2, false, () => 0.5);
    assert.ok(flake.y > initialY, 'Expected gentle downward fall when motion is allowed');

    const sparkle = createSnowParticle(1280, 720, true, true, () => 0.35);
    const a1 = getSparkleOpacity(sparkle, 0.5, true);
    const a2 = getSparkleOpacity(sparkle, 4.7, true);
    const a3 = getSparkleOpacity(sparkle, 12.1, true);
    assert.equal(a1, a2, 'Expected static sparkle opacity under reduced motion');
    assert.equal(a2, a3, 'Expected static sparkle opacity under reduced motion');
  });

  await t.test('6. Snow toggle avoids WhatsApp widget corner and renders accessible SSR markup', () => {
    assert.equal(getSnowToggleCorner(null), 'left');
    assert.equal(getSnowToggleCorner('bottom-right'), 'left');
    assert.equal(getSnowToggleCorner('middle-left'), 'left');
    assert.equal(getSnowToggleCorner('bottom-left'), 'right');

    const onHtml = renderToStaticMarkup(
      React.createElement(ChristmasSnowToggle, {
        enabled: true,
        onToggle: () => {},
        corner: 'left',
      })
    );
    assert.match(onHtml, /data-testid="christmas-snow-toggle"/);
    assert.match(onHtml, /type="button"/);
    assert.match(onHtml, /aria-pressed="true"/);
    assert.match(onHtml, /aria-label="Turn snowfall off"/);
    assert.match(onHtml, /Snow on/);
    assert.match(onHtml, /print:hidden/);
    assert.match(onHtml, /left-3/);

    const offRightHtml = renderToStaticMarkup(
      React.createElement(ChristmasSnowToggle, {
        enabled: false,
        onToggle: () => {},
        corner: 'right',
        extraBottomPx: 76,
      })
    );
    assert.match(offRightHtml, /aria-pressed="false"/);
    assert.match(offRightHtml, /aria-label="Turn snowfall on"/);
    assert.match(offRightHtml, /Snow off/);
    assert.match(offRightHtml, /right-3/);
    assert.match(offRightHtml, /76px/);

    const activeCanvasHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ChristmasSnowfall, {
          forceActive: true,
          forceDarkMode: false,
          variant: 'fixed',
        })
      )
    );
    assert.match(activeCanvasHtml, /data-testid="christmas-snowfall"/);
    assert.match(activeCanvasHtml, /aria-hidden="true"/);
    assert.match(activeCanvasHtml, /pointer-events-none/);
    assert.match(activeCanvasHtml, /print:hidden/);
    assert.match(activeCanvasHtml, /fixed inset-0 z-20/);

    const inactiveCanvasHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ChristmasSnowfall, { forceActive: false, variant: 'fixed' })
      )
    );
    assert.doesNotMatch(inactiveCanvasHtml, /data-testid="christmas-snowfall"/);
  });

  await t.test('7. Single shared public mount, restored dashboard & preview snow, public-only toggle, print hiding, and cleanup', () => {
    const appSrc = read('src/App.tsx');
    const mountMatches = appSrc.match(/<PublicChristmasSnowfall\s*\/>/g) || [];
    assert.equal(mountMatches.length, 1, 'Expected exactly one PublicChristmasSnowfall mount in App.tsx');

    const dashboardSrc = read('src/components/DashboardLayout.tsx');
    const dashboardSnowMatches = dashboardSrc.match(/<ChristmasSnowfall\s+variant="contained"\s*\/>/g) || [];
    assert.equal(dashboardSnowMatches.length, 1, 'DashboardLayout must contain its single restored ChristmasSnowfall');
    assert.match(dashboardSrc, /effectiveTheme === 'christmas'/);
    assert.doesNotMatch(dashboardSrc, /ChristmasSnowToggle/, 'Snow toggle must stay on public pages only');

    const themeCtrlSrc = read('src/pages/dashboard/ThemeController.tsx');
    assert.match(themeCtrlSrc, /<ChristmasSnowfall[\s\S]*forceActive[\s\S]*maxParticles=\{24\}/);
    assert.doesNotMatch(themeCtrlSrc, /ChristmasSnowToggle/, 'Snow toggle must stay on public pages only');

    const snowSrc = read('src/components/theme/ChristmasSnowfall.tsx');
    assert.match(snowSrc, /cancelAnimationFrame/);
    assert.match(snowSrc, /resizeObserver\?\.disconnect\(\)/);
    assert.match(snowSrc, /removeEventListener\('resize'/);
    assert.match(snowSrc, /removeEventListener\('orientationchange'/);
    assert.match(snowSrc, /removeEventListener\('visibilitychange'/);
    assert.match(snowSrc, /removeEventListener\('storage'/);
    assert.match(snowSrc, /removeEventListener\(WHATSAPP_POSITION_CHANGE_EVENT/);
    assert.match(snowSrc, /unsubMotion\(\)/);
    assert.match(snowSrc, /unsubPrint\(\)/);
    assert.match(snowSrc, /clearRect/);

    const whatsappSrc = read('src/components/common/WhatsAppChatWidget.tsx');
    assert.ok(
      whatsappSrc.includes(WHATSAPP_POSITION_CHANGE_EVENT),
      'WhatsAppChatWidget must notify Snow toggle when dragged to another corner'
    );

    const cssSrc = read('src/index.css');
    assert.match(
      cssSrc,
      /@media print\s*\{[\s\S]*\[data-testid="christmas-snowfall"\][\s\S]*display:\s*none\s*!important/
    );
    assert.match(
      cssSrc,
      /@media print\s*\{[\s\S]*\[data-testid="christmas-snow-toggle"\][\s\S]*display:\s*none\s*!important/
    );
  });
});
