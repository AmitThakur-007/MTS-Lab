import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();
const loginPath = path.join(projectRoot, 'src/pages/Login.tsx');
const cssPath = path.join(projectRoot, 'src/index.css');

const loginContent = fs.readFileSync(loginPath, 'utf-8');
const cssContent = fs.readFileSync(cssPath, 'utf-8');

test('Login.tsx preserves min-h-dvh flex column shell without clipping or fixed footer', () => {
  // Flex column with min-h-dvh and natural vertical scrolling (no overflow-hidden on page/main)
  assert.match(
    loginContent,
    /className="[^"]*\bmin-h-dvh\b[^"]*\bflex\b[^"]*\bflex-col\b[^"]*\bjustify-between\b[^"]*\boverflow-x-hidden\b/,
    'Root wrapper uses min-h-dvh flex flex-col justify-between with overflow-x-hidden only'
  );
  assert.doesNotMatch(
    loginContent,
    /<(div|main|footer)[^>]*\boverflow-hidden\b[^>]*mts-login-/,
    'Login shell containers do not clip vertical scrolling with overflow-hidden'
  );

  // Main is flex-1 centered and hooks into mts-login-main
  assert.match(
    loginContent,
    /<main className="mts-login-main[^"]*\bflex-1\b[^"]*\bflex\b[^"]*\bitems-center\b[^"]*\bjustify-center\b/,
    'Main uses mts-login-main with flex-1 centered card alignment'
  );

  // Footer stays in normal flow (shrink-0, never fixed) and respects bottom/horizontal safe areas
  const footerMatch = loginContent.match(/<footer className="([^"]+)">/);
  assert.ok(footerMatch, 'Footer element exists');
  const footerClass = footerMatch[1];
  assert.ok(footerClass.includes('mts-login-footer'), 'Footer has mts-login-footer class');
  assert.ok(footerClass.includes('shrink-0'), 'Footer has shrink-0');
  assert.ok(!footerClass.includes('fixed'), 'Footer is not fixed-positioned');
  assert.ok(footerClass.includes('env(safe-area-inset-bottom)'), 'Footer respects bottom safe area');
  assert.ok(footerClass.includes('env(safe-area-inset-left)'), 'Footer respects left safe area');
  assert.ok(footerClass.includes('env(safe-area-inset-right)'), 'Footer respects right safe area');
});

test('Login.tsx applies short-viewport hooks across every card stage and alert banner', () => {
  // Status/error banners carry mts-login-banner
  assert.equal(
    (loginContent.match(/mts-login-banner/g) || []).length >= 5,
    true,
    'All status/error banners include mts-login-banner'
  );

  // Card root hook
  assert.ok(loginContent.includes('mts-login-card'), 'Card root includes mts-login-card');

  // Logo / icon hooks across CREDENTIALS, DEVICE_PENDING, and DEVICE_EMAIL / 2FA stages
  assert.equal(
    (loginContent.match(/mts-login-logo/g) || []).length >= 3,
    true,
    'Logo/stage icon hooks cover CREDENTIALS, DEVICE_PENDING, and DEVICE_EMAIL / 2FA'
  );

  // Field stack hooks cover CREDENTIALS and 2FA / DEVICE_EMAIL OTP forms
  assert.equal(
    (loginContent.match(/mts-login-fields/g) || []).length >= 2,
    true,
    'Field stack hooks cover both credentials and OTP stages'
  );

  // Control height hooks cover inputs & buttons across CREDENTIALS, DEVICE_PENDING, and 2FA / DEVICE_EMAIL
  assert.equal(
    (loginContent.match(/mts-login-control/g) || []).length >= 5,
    true,
    'Controls across all card stages carry mts-login-control'
  );

  // OTP boxes carry mts-login-otp-box
  assert.ok(loginContent.includes('mts-login-otp-box'), 'OTP inputs include mts-login-otp-box');

  // CardFooter has no top border in any card state, while divider above Tracking a repair remains
  const footerMatches = [...loginContent.matchAll(/<CardFooter className="([^"]+)"/g)];
  assert.equal(footerMatches.length, 3, 'All three CardFooter blocks across CREDENTIALS, DEVICE_PENDING, and DEVICE_EMAIL/2FA are matched');
  for (const m of footerMatches) {
    assert.ok(m[1].includes('border-t-0'), `CardFooter removes top border: ${m[1]}`);
  }
  assert.match(
    loginContent,
    /className="mts-login-card-divider-link[^"]*\bborder-t\b[^"]*\bborder-\[var\(--line\)\]/,
    'Divider above Tracking a repair is preserved'
  );
});

test('src/index.css defines max-height 800px and 700px rules clearing navbar and compacting card spacing', () => {
  const max800Idx = cssContent.indexOf('@media (max-height: 800px)');
  const max700Idx = cssContent.indexOf('@media (max-height: 700px)');
  assert.ok(max800Idx !== -1, 'index.css has @media (max-height: 800px)');
  assert.ok(max700Idx !== -1, 'index.css has @media (max-height: 700px)');
  assert.ok(max700Idx > max800Idx, '@media (max-height: 700px) cascades after @media (max-height: 800px)');

  const loginMediaSection = cssContent.slice(max800Idx, max700Idx + 2500);

  // Navbar clearance: >= 78px (4.875rem) on <=700px and >= 84px (5.25rem) on <=800px
  assert.ok(
    loginMediaSection.includes('padding-top: max(5.25rem, calc(4.75rem + env(safe-area-inset-top, 0px)))'),
    'max-height: 800px clears fixed navbar'
  );
  assert.ok(
    loginMediaSection.includes('padding-top: max(4.875rem, calc(4.5rem + env(safe-area-inset-top, 0px)))'),
    'max-height: 700px clears fixed navbar'
  );

  // Tailwind v4 space-y-* uses margin-block-end on > :not(:last-child)
  assert.ok(
    loginMediaSection.includes('.mts-login-card [data-slot="card-header"] > :not(:last-child)'),
    'CardHeader short-viewport selector overrides Tailwind v4 > :not(:last-child)'
  );
  assert.ok(
    loginMediaSection.includes('.mts-login-card .mts-login-fields > :not(:last-child)'),
    'CardContent fields short-viewport selector overrides Tailwind v4 > :not(:last-child)'
  );
  assert.ok(
    loginMediaSection.includes('margin-block-end: 0.625rem'),
    'max-height: 700px compacts field vertical rhythm'
  );

  // Card slots, logo/icon size, controls, OTP boxes, and footer safe area are all compacted
  assert.ok(loginMediaSection.includes('.mts-login-card [data-slot="card-footer"]'));
  assert.ok(loginMediaSection.includes('.mts-login-card .mts-login-logo'));
  assert.ok(loginMediaSection.includes('.mts-login-card .mts-login-control'));
  assert.ok(loginMediaSection.includes('.mts-login-card .mts-login-otp-box'));
  assert.ok(
    loginMediaSection.includes('padding-bottom: max(0.625rem, env(safe-area-inset-bottom, 0px))'),
    'Footer respects safe-area-inset-bottom in short-viewport media queries'
  );
});
