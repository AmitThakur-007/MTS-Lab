import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  SettingsDashboardSkeleton,
  SettingsPageHeaderSkeleton,
  SettingsProfileSkeleton,
  SettingsAppearanceSkeleton,
  SettingsWorkspaceSkeleton,
  SettingsSecuritySkeleton,
  SettingsSessionsSkeleton,
  SettingsActivityLogsSkeleton,
  ThemeControllerSkeleton,
  type SettingsTabSkeletonKey,
} from '../src/components/common/SkeletonLoaders.js';
import SecurityMetricsSummary from '../src/components/security/SecurityMetricsSummary.js';
import { CANONICAL_ROLES, isSuperAdminRole } from '../src/lib/roles.js';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

const DASHBOARD_SETTINGS_ROLES = CANONICAL_ROLES.filter((role) => role !== 'CUSTOMER');
const SETTINGS_TABS: SettingsTabSkeletonKey[] = [
  'profile',
  'appearance',
  'workspace',
  'security',
  'sessions',
  'activity',
];

test('MTS LAB Settings Dashboard — Role-Aware Skeletons, Dark Mode, Error Recovery & Responsive Suite', async (t) => {
  await t.test('1. All Settings & Theme Controller skeletons render accessible, dual-theme markup with zero mock data', () => {
    const headerHtml = renderToStaticMarkup(React.createElement(SettingsPageHeaderSkeleton));
    assert.match(headerHtml, /motion-reduce:animate-none/, 'SettingsPageHeaderSkeleton respects reduced motion');
    assert.match(headerHtml, /bg-\[var\(--raised\)\]/, 'SettingsPageHeaderSkeleton uses semantic tab surface token');

    const profileViewHtml = renderToStaticMarkup(React.createElement(SettingsProfileSkeleton, { editing: false }));
    assert.match(profileViewHtml, /role="status"/, 'SettingsProfileSkeleton exposes status role');
    assert.match(profileViewHtml, /aria-label="Loading profile identity settings"/);
    assert.match(profileViewHtml, /bg-\[var\(--surface\)\]/, 'SettingsProfileSkeleton uses semantic surface token');

    const profileEditHtml = renderToStaticMarkup(React.createElement(SettingsProfileSkeleton, { editing: true }));
    assert.match(profileEditHtml, /border-dashed/, 'Edit mode skeleton matches profile photo upload dropzone');

    const appearanceHtml = renderToStaticMarkup(React.createElement(SettingsAppearanceSkeleton));
    assert.match(appearanceHtml, /aria-label="Loading display and theme settings"/);
    assert.match(appearanceHtml, /bg-\[var\(--surface\)\]/);

    const workspaceHtml = renderToStaticMarkup(React.createElement(SettingsWorkspaceSkeleton));
    assert.match(workspaceHtml, /aria-label="Loading workshop and regional defaults"/);
    assert.match(workspaceHtml, /bg-\[var\(--raised\)\]/);

    const sessionsHtml = renderToStaticMarkup(React.createElement(SettingsSessionsSkeleton, { rows: 4 }));
    assert.match(sessionsHtml, /aria-label="Loading active device sessions"/);
    assert.match(sessionsHtml, /border-\[var\(--line\)\]/);

    const logsHtml = renderToStaticMarkup(React.createElement(SettingsActivityLogsSkeleton, { rows: 5 }));
    assert.match(logsHtml, /aria-label="Loading authentication activity logs"/);
    assert.match(logsHtml, /md:hidden/, 'Logs skeleton renders mobile card placeholders below md');
    assert.match(logsHtml, /hidden md:block/, 'Logs skeleton renders 4-column desktop table at md+');

    const themeCtrlHtml = renderToStaticMarkup(React.createElement(ThemeControllerSkeleton));
    assert.match(themeCtrlHtml, /aria-label="Loading global theme controller"/);
    assert.match(themeCtrlHtml, /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/, 'ThemeControllerSkeleton matches 1/2/4-col responsive grid');

    for (const tab of SETTINGS_TABS) {
      const fullShellHtml = renderToStaticMarkup(
        React.createElement(SettingsDashboardSkeleton, {
          activeTab: tab,
          isSuperAdmin: true,
        })
      );
      assert.match(fullShellHtml, /role="status"/, `SettingsDashboardSkeleton (${tab}) includes status role`);
      assert.match(fullShellHtml, /overflow-x-clip/, `SettingsDashboardSkeleton (${tab}) prevents horizontal overflow`);
      assert.doesNotMatch(
        fullShellHtml,
        /MTS-20\d{2}|@mtslab|98\d{8}|192\.168\./,
        `SettingsDashboardSkeleton (${tab}) contains zero mock records or IP literals`
      );
    }

    const secMetricsHtml = renderToStaticMarkup(
      React.createElement(SecurityMetricsSummary, {
        loading: true,
        stats: {
          totalStaff: 0,
          activeStaffNow: 0,
          totalDevices: 0,
          blockedDevices: 0,
          securityAlertsCount: 0,
          pendingAccessRequests: 0,
        },
      })
    );
    assert.doesNotMatch(secMetricsHtml, />—</, 'SecurityMetricsSummary uses structured Skeleton blocks instead of dash placeholders');
    assert.match(secMetricsHtml, /bg-\[var\(--skeleton-bg\)\]/, 'SecurityMetricsSummary skeleton uses semantic skeleton token');
  });

  await t.test('2. Role-based skeleton boundaries restrict SUPER_ADMIN-only settings across all supported dashboard roles', () => {
    assert.equal(DASHBOARD_SETTINGS_ROLES.length, 11, 'Covers all 11 authenticated dashboard roles');

    for (const role of DASHBOARD_SETTINGS_ROLES) {
      const superAdminFlag = isSuperAdminRole(role);
      const secHtml = renderToStaticMarkup(
        React.createElement(SettingsSecuritySkeleton, { isSuperAdmin: superAdminFlag })
      );

      assert.match(secHtml, /aria-label="Loading security and verification settings"/);

      if (role === 'SUPER_ADMIN') {
        assert.equal(superAdminFlag, true, 'SUPER_ADMIN resolves isSuperAdminRole === true');
        assert.match(
          secHtml,
          /data-role-section="super-admin-email-skeleton"/,
          'SUPER_ADMIN renders Primary Email Change skeleton'
        );
      } else {
        assert.equal(superAdminFlag, false, `${role} resolves isSuperAdminRole === false`);
        assert.doesNotMatch(
          secHtml,
          /data-role-section="super-admin-email-skeleton"/,
          `${role} must NEVER render or flash SUPER_ADMIN Primary Email skeleton`
        );
      }
    }

    const dashboardSrc = read('src/pages/Dashboard.tsx');
    assert.match(dashboardSrc, /<Route path="settings" element=\{<Settings \/>\} \/>/, 'Settings route remains accessible to all dashboard staff roles');
    assert.match(dashboardSrc, /\{isSuperAdmin && \(\s*<Route path="theme-controller"/, 'ThemeController route remains restricted to SUPER_ADMIN');
  });

  await t.test('3. Settings.tsx, ThemeController.tsx, ThemeContext.tsx & ImageUpload.tsx enforce section skeletons, race safety, error retry, and mobile/dark polish', () => {
    const settingsSrc = read('src/pages/dashboard/Settings.tsx');

    // No global blocking spinner
    assert.doesNotMatch(settingsSrc, /if \(loading\) \{[\s\S]{0,120}animate-spin/, 'Removes blocking full-page spinner');
    assert.match(settingsSrc, /SettingsDashboardSkeleton/, 'Uses SettingsDashboardSkeleton prior to auth store hydration');
    assert.match(settingsSrc, /SettingsAppearanceSkeleton/, 'Uses SettingsAppearanceSkeleton when theme config is uncached');
    assert.match(settingsSrc, /SettingsSessionsSkeleton/, 'Uses SettingsSessionsSkeleton inside Sessions tab');
    assert.match(settingsSrc, /SettingsActivityLogsSkeleton/, 'Uses SettingsActivityLogsSkeleton inside Logs tab');

    // Independent loading, refreshing, error, and sequence guards (no silent .catch(() => []))
    assert.doesNotMatch(settingsSrc, /\.catch\(\(\) => \[\]\)/, 'Does not swallow /auth/activity or /auth/sessions errors as empty arrays');
    assert.match(settingsSrc, /sessionsLoading/, 'Tracks sessions loading independently');
    assert.match(settingsSrc, /sessionsRefreshing/, 'Tracks sessions background refresh while retaining prior data');
    assert.match(settingsSrc, /sessionsError/, 'Tracks sessions failure for inline ErrorState retry');
    assert.match(settingsSrc, /activitiesLoading/, 'Tracks activity logs loading independently');
    assert.match(settingsSrc, /activitiesRefreshing/, 'Tracks activity logs background refresh while retaining prior data');
    assert.match(settingsSrc, /activitiesError/, 'Tracks activity logs failure for inline ErrorState retry');
    assert.match(settingsSrc, /sessionsSeqRef/, 'Guards stale /auth/sessions responses');
    assert.match(settingsSrc, /activitiesSeqRef/, 'Guards stale /auth/activity responses');
    assert.match(settingsSrc, /profileSeqRef/, 'Guards stale /auth/me responses');
    assert.match(settingsSrc, /ErrorState/, 'Renders reusable ErrorState with retry CTA on section failure');

    // Role & responsive contracts
    assert.match(settingsSrc, /className="mts-table-scroll"/, 'Preserves mts-table-scroll wrapper on desktop logs table');
    assert.match(settingsSrc, /<div className="md:hidden px-4 sm:px-6 pb-5 space-y-2\.5">/, 'Adds zero-overflow stacked mobile cards for login logs');
    assert.match(settingsSrc, /min-h-\[44px\] sm:min-h-\[38px\]/, 'Enforces >= 44px mobile touch targets on Settings tabs');
    assert.match(settingsSrc, /overflow-x-clip/, 'Prevents page-level horizontal overflow across breakpoints');
    assert.doesNotMatch(settingsSrc, /\b(?:Sparkles|Wand2|Bot)\b/, 'Removes decorative AI/sparkle icons from Settings.tsx');

    const themeCtrlSrc = read('src/pages/dashboard/ThemeController.tsx');
    assert.match(themeCtrlSrc, /ThemeControllerSkeleton/, 'ThemeController shows ThemeControllerSkeleton during initial uncached fetch');
    assert.match(themeCtrlSrc, /ErrorState/, 'ThemeController handles initial theme fetch errors cleanly');
    assert.doesNotMatch(themeCtrlSrc, /\b(?:Sparkles|Wand2|Bot)\b/, 'Removes decorative AI/sparkle icons from ThemeController.tsx');

    const themeCtxSrc = read('src/context/ThemeContext.tsx');
    assert.match(themeCtxSrc, /isThemeLoading/, 'ThemeContext exposes isThemeLoading state');
    assert.match(themeCtxSrc, /themeError/, 'ThemeContext exposes themeError state');

    const uploadSrc = read('src/components/ImageUpload.tsx');
    assert.match(uploadSrc, /dark:bg-slate-800\/60/, 'ImageUpload supports Dark Mode dropzone surfaces');
  });
});
