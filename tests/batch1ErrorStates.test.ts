import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  isSessionExpiredError,
  isForbiddenError,
  toLoadErrorState,
} from '../src/lib/loadError.js';
import { ErrorState } from '../src/components/common/ErrorState.js';
import { TooltipProvider } from '../src/components/ui/tooltip.js';
import { DamageOverviewCards } from '../src/components/repair-damage/DamageOverviewCards.js';
import { TechnicianOverviewTab } from '../src/components/technician-manager/TechnicianOverviewTab.js';
import { TransferRequestsTab } from '../src/components/technician-manager/TransferRequestsTab.js';
import { TechnicianWorkloadTab } from '../src/components/technician-manager/TechnicianWorkloadTab.js';
import { RepairAssignmentsTab } from '../src/components/technician-manager/RepairAssignmentsTab.js';
import { PriorityManagementTab } from '../src/components/technician-manager/PriorityManagementTab.js';
import type {
  TechnicianPerformance,
  TechnicianSummary,
  RepairItem,
} from '../src/components/technician-manager/types.js';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

const sampleTechnician: TechnicianPerformance = {
  id: 'tech-1',
  name: 'Aarav Shrestha',
  email: 'aarav@mtslab.local',
  role: 'TECHNICIAN',
  isActive: true,
  assignedRepairsCount: 4,
  activeRepairsCount: 4,
  pendingCount: 1,
  inProgressCount: 2,
  waitingForPartsCount: 1,
  completedCount: 12,
  highPriorityCount: 1,
  urgentCount: 0,
  workloadStatus: 'NORMAL',
  workloadLabel: 'Normal',
  workloadBadgeClass: '',
  workloadDotColor: '',
  deviceCategories: {
    IPHONE: 1,
    SMARTPHONE: 2,
    IPAD: 0,
    TABLET: 0,
    LAPTOP: 1,
    TV: 0,
  },
  activeRepairs: [],
};

const sampleSummary: TechnicianSummary = {
  totalTechnicians: 3,
  availableTechnicians: 1,
  workingTechnicians: 2,
  overloadedTechnicians: 0,
  totalAssignedRepairs: 11,
  unassignedRepairsCount: 2,
  pendingRepairsCount: 3,
  inProgressRepairsCount: 5,
  waitingForPartsCount: 2,
  completedRepairsCount: 85,
  pendingTransferRequestsCount: 1,
  highPriorityRepairsCount: 3,
  urgentRepairsCount: 1,
};

const sampleRepair: RepairItem = {
  id: 'rep-1',
  repairNumber: 'MTS-9012',
  customerName: 'Sita Gurung',
  customerPhone: '9800000001',
  deviceCategory: 'IPHONE',
  deviceBrand: 'Apple',
  deviceModel: 'iPhone 15 Pro',
  problemDescription: 'Display replacement',
  status: 'IN_PROCESS',
  priority: 'HIGH',
  technicianId: null,
  technician: null,
  estimatedCost: 24000,
  createdAt: '2026-12-24T10:00:00.000Z',
  updatedAt: '2026-12-25T07:30:00.000Z',
};

test('Batch 1 Loading Error States — Shared Helpers & ErrorState UI', async (t) => {
  await t.test('1. loadError helpers classify 401 session expiry, 403 permission, and generic load failures cleanly', () => {
    assert.equal(isSessionExpiredError({ status: 401 }), true);
    assert.equal(isSessionExpiredError({ isSessionExpired: true }), true);
    assert.equal(isSessionExpiredError({ status: 500 }), false);

    assert.equal(isForbiddenError({ status: 403 }), true);
    assert.equal(isForbiddenError({ code: 'FORBIDDEN' }), true);
    assert.equal(isForbiddenError({ code: 'access_denied' }), true);
    assert.equal(isForbiddenError({ status: 500 }), false);

    const forbidden = toLoadErrorState({ status: 403, message: 'Forbidden raw stack' });
    assert.equal(forbidden.forbidden, true);
    assert.equal(forbidden.message, "You don't have permission to view this.");

    const generic = toLoadErrorState(new Error('ECONNREFUSED 127.0.0.1:5432'));
    assert.equal(generic.forbidden, false);
    assert.equal(generic.message, 'Please try again.');
    assert.doesNotMatch(generic.message, /ECONNREFUSED|5432|SQL/i);
  });

  await t.test('2. ErrorState renders plain defaults, custom messages, inline banner mode, and hides Retry on permission error', () => {
    const defaultHtml = renderToStaticMarkup(
      React.createElement(ErrorState, { onRetry: () => {} })
    );
    assert.match(defaultHtml, /role="alert"/);
    assert.match(defaultHtml, /Couldn&#x27;t load this data/);
    assert.match(defaultHtml, /Please try again\./);
    assert.match(defaultHtml, />Retry</);

    const customHtml = renderToStaticMarkup(
      React.createElement(ErrorState, {
        title: 'Custom Failure Heading',
        message: 'Custom plain explanation.',
        onRetry: () => {},
        isRetrying: true,
      })
    );
    assert.match(customHtml, /Custom Failure Heading/);
    assert.match(customHtml, /Custom plain explanation\./);
    assert.match(customHtml, /Retrying\.\.\./);

    const inlineHtml = renderToStaticMarkup(
      React.createElement(ErrorState, {
        inline: true,
        onRetry: () => {},
      })
    );
    assert.match(inlineHtml, /role="alert"/);
    assert.match(inlineHtml, /Couldn&#x27;t load this data/);
    assert.match(inlineHtml, />Retry</);

    const noPermissionHtml = renderToStaticMarkup(
      React.createElement(ErrorState, {
        inline: true,
        message: "You don't have permission to view this.",
        onRetry: undefined,
      })
    );
    assert.match(noPermissionHtml, /You don&#x27;t have permission to view this\./);
    assert.doesNotMatch(noPermissionHtml, />Retry</);
  });
});

test('Batch 1 Loading Error States — Failed, Empty, Partial & Successful Component Renders', async (t) => {
  await t.test('1. DamageOverviewCards renders em-dash instead of 0 on failure, Retry only when not forbidden, and numbers on success', () => {
    const failedHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(DamageOverviewCards, {
          stats: null,
          loading: false,
          isElevated: true,
          error: { message: 'Please try again.' },
          onRetry: () => {},
        })
      )
    );
    assert.match(failedHtml, /Couldn&#x27;t load damage totals/);
    assert.match(failedHtml, />Retry</);
    assert.match(failedHtml, /—/);
    assert.doesNotMatch(failedHtml, /NPR 0/);

    const forbiddenHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(DamageOverviewCards, {
          stats: null,
          loading: false,
          isElevated: true,
          error: { message: "You don't have permission to view this.", forbidden: true },
          onRetry: () => {},
        })
      )
    );
    assert.match(forbiddenHtml, /You don&#x27;t have permission to view this\./);
    assert.doesNotMatch(forbiddenHtml, />Retry</);

    const okHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(DamageOverviewCards, {
          stats: {
            totalRecords: 14,
            thisMonthRecords: 5,
            todayRecords: 2,
            totalEstimatedCost: 18500,
            currentMonth: 'December 2026',
          },
          loading: false,
          isElevated: true,
          error: null,
        })
      )
    );
    assert.match(okHtml, /NPR 18,500/);
    assert.doesNotMatch(okHtml, /role="alert"/);
  });

  await t.test('2. TechnicianOverviewTab: failed load hides fake 0 KPIs & empty state; loaded empty shows empty state; success shows metrics', () => {
    const failedHtml = renderToStaticMarkup(
      React.createElement(TechnicianOverviewTab, {
        summary: null,
        technicians: [],
        loading: false,
        loaded: false,
        error: { message: 'Please try again.' },
        onRefresh: () => {},
      })
    );
    assert.match(failedHtml, /role="alert"/);
    assert.match(failedHtml, />Retry</);
    assert.match(failedHtml, /—/);
    assert.doesNotMatch(failedHtml, /No technicians found/);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(TechnicianOverviewTab, {
        summary: {
          ...sampleSummary,
          totalTechnicians: 0,
          availableTechnicians: 0,
          workingTechnicians: 0,
          totalAssignedRepairs: 0,
        },
        technicians: [],
        loading: false,
        loaded: true,
        error: null,
        onRefresh: () => {},
      })
    );
    assert.match(emptyHtml, /No technicians found/);
    assert.doesNotMatch(emptyHtml, /role="alert"/);

    const successHtml = renderToStaticMarkup(
      React.createElement(TechnicianOverviewTab, {
        summary: sampleSummary,
        technicians: [sampleTechnician],
        loading: false,
        loaded: true,
        error: null,
      })
    );
    assert.match(successHtml, /Aarav Shrestha/);
    assert.doesNotMatch(successHtml, /role="alert"/);
  });

  await t.test('3. TransferRequestsTab: failed initial load hides false empty state and 0 counts; loaded empty shows empty state', () => {
    const failedHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(TransferRequestsTab, {
          transfers: [],
          technicians: [sampleTechnician],
          loading: false,
          loaded: false,
          error: { message: 'Please try again.' },
          onRefresh: () => {},
        })
      )
    );
    assert.match(failedHtml, /Couldn&#x27;t load transfer requests/);
    assert.doesNotMatch(failedHtml, /No transfer requests found/);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(TransferRequestsTab, {
          transfers: [],
          technicians: [sampleTechnician],
          loading: false,
          loaded: true,
          error: null,
          onRefresh: () => {},
        })
      )
    );
    assert.match(emptyHtml, /No transfer requests found/);
    assert.doesNotMatch(emptyHtml, /role="alert"/);
  });

  await t.test('4. TechnicianWorkloadTab: failed load hides false 0-capacity summary; loaded empty shows empty state; success shows bench', () => {
    const failedHtml = renderToStaticMarkup(
      React.createElement(TechnicianWorkloadTab, {
        technicians: [],
        loading: false,
        loaded: false,
        error: { message: 'Please try again.' },
        onRefresh: () => {},
      })
    );
    assert.match(failedHtml, /Couldn&#x27;t load workload data/);
    assert.doesNotMatch(failedHtml, /Available Capacity/);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(TechnicianWorkloadTab, {
        technicians: [],
        loading: false,
        loaded: true,
        error: null,
        onRefresh: () => {},
      })
    );
    assert.match(emptyHtml, /Available Capacity/);
    assert.match(emptyHtml, /All Technicians \(0\)/);
    assert.doesNotMatch(emptyHtml, /role="alert"/);

    const okHtml = renderToStaticMarkup(
      React.createElement(TechnicianWorkloadTab, {
        technicians: [sampleTechnician],
        loading: false,
        loaded: true,
        error: null,
      })
    );
    assert.match(okHtml, /Aarav Shrestha/);
  });

  await t.test('5. RepairAssignmentsTab & PriorityManagementTab: failed load avoids false "Clear"/"No matching repairs" states', () => {
    const failedAssignHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(RepairAssignmentsTab, {
          repairs: [],
          technicians: [sampleTechnician],
          loading: false,
          loaded: false,
          error: { message: 'Please try again.' },
          onRefresh: () => {},
          onAssignSubmit: async () => true,
        })
      )
    );
    assert.match(failedAssignHtml, /Couldn&#x27;t load repair assignments/);
    assert.doesNotMatch(failedAssignHtml, /Unassigned Queue is Clear/);

    const emptyAssignHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(RepairAssignmentsTab, {
          repairs: [],
          technicians: [sampleTechnician],
          loading: false,
          loaded: true,
          error: null,
          onRefresh: () => {},
          onAssignSubmit: async () => true,
        })
      )
    );
    assert.match(emptyAssignHtml, /Unassigned Queue is Clear/);

    const failedPriorityHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(PriorityManagementTab, {
          repairs: [],
          technicians: [],
          loading: false,
          loaded: false,
          techniciansLoaded: false,
          error: { message: 'Please try again.' },
          onRefresh: () => {},
          onPrioritySubmit: async () => true,
        })
      )
    );
    assert.match(failedPriorityHtml, /Couldn&#x27;t load priority queue/);
    assert.doesNotMatch(failedPriorityHtml, /No matching repairs/);

    const successPriorityHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(PriorityManagementTab, {
          repairs: [sampleRepair],
          technicians: [sampleTechnician],
          loading: false,
          loaded: true,
          techniciansLoaded: true,
          error: null,
          onRefresh: () => {},
          onPrioritySubmit: async () => true,
        })
      )
    );
    assert.match(successPriorityHtml, /MTS-9012/);
    assert.doesNotMatch(successPriorityHtml, /role="alert"/);
  });
});

test('Batch 1 Loading Error States — Stuck Skeletons & Independent Section Recovery Invariants', async (t) => {
  await t.test('1. Stuck skeletons fixed in RepairDetails, Settings, and Technician pages', () => {
    const repairDetails = read('src/pages/dashboard/RepairDetails.tsx');
    assert.match(repairDetails, /if \(!repair\) \{[\s\S]{0,400}<ErrorState/, 'RepairDetails renders ErrorState rather than returning RepairDetailsSkeleton when !repair');
    assert.doesNotMatch(repairDetails, /if \(!repair\) \{[\s\S]{0,400}<RepairDetailsSkeleton/, 'RepairDetails never falls back to RepairDetailsSkeleton when !repair');
    assert.match(repairDetails, /isSessionExpiredError/, 'RepairDetails preserves 401 session-expiry checks');
    assert.match(repairDetails, /toLoadErrorState/, 'RepairDetails normalizes forbidden vs retryable errors');

    const settings = read('src/pages/dashboard/Settings.tsx');
    assert.match(settings, /hydrationTimedOut/, 'Settings prevents endless skeleton lock via hydration timeout fallback');
    assert.match(settings, /fetchProfile\(\)/, 'Settings Retry reloads profile safely');
    assert.match(settings, /useAuthStore/, 'Settings auth/session store usage stays intact');
    assert.match(settings, /hasHydrated/, 'Settings waits for hasHydrated before fallback timeout');

    for (const file of [
      'src/pages/technician/TechnicianOverview.tsx',
      'src/pages/technician/TechnicianRepairs.tsx',
      'src/pages/technician/TechnicianTransfers.tsx',
    ]) {
      const src = read(file);
      assert.match(src, /if \(!user\?\.id\)/, `${file} clears loading when user.id is missing`);
      assert.match(src, /isSessionExpiredError/, `${file} preserves 401 handling`);
      assert.match(src, /toLoadErrorState/, `${file} handles 403/network errors`);
      assert.match(src, /<ErrorState/, `${file} renders ErrorState on failure`);
    }
  });

  await t.test('2. Independent partial-failure handling & zero/false-empty prevention across Batch 1 screens', () => {
    const techOverview = read('src/pages/technician/TechnicianOverview.tsx');
    assert.match(techOverview, /repairsLoaded/, 'TechnicianOverview tracks repairs load separately');
    assert.match(techOverview, /statsLoaded/, 'TechnicianOverview tracks stats load separately');
    assert.match(techOverview, /statsLoaded \? metrics\.completedToday : '—'/, 'TechnicianOverview renders em-dash when stats fail');

    const managerDashboard = read('src/pages/dashboard/ManagerDashboard.tsx');
    assert.match(managerDashboard, /Promise\.allSettled/, 'ManagerDashboard isolates section failures via Promise.allSettled');
    assert.match(managerDashboard, /repairsLoaded/, 'ManagerDashboard gates repair empty state on repairsLoaded');
    assert.match(managerDashboard, /statsLoaded/, 'ManagerDashboard gates stat cards on statsLoaded');
    assert.match(managerDashboard, /workloadLoaded/, 'ManagerDashboard tracks workload load independently');

    const damagePage = read('src/pages/dashboard/RepairRelatedDamage.tsx');
    assert.match(damagePage, /overviewError/, 'RepairRelatedDamage tracks overview errors independently');
    assert.match(damagePage, /recordsLoaded/, 'RepairRelatedDamage gates records empty state on recordsLoaded');
    assert.match(damagePage, /recordsError/, 'RepairRelatedDamage shows ErrorState on table fetch failure');

    const techManager = read('src/pages/dashboard/TechnicianManager.tsx');
    assert.match(techManager, /Promise\.allSettled/, 'TechnicianManager isolates tab/overview requests');
    assert.match(techManager, /overviewLoaded/, 'TechnicianManager tracks overviewLoaded');
    assert.match(techManager, /transfersLoaded/, 'TechnicianManager tracks transfersLoaded');
    assert.match(techManager, /repairsLoaded/, 'TechnicianManager tracks repairsLoaded');

    const customerHub = read('src/pages/dashboard/CustomerHub.tsx');
    assert.match(customerHub, /statsLoaded/, 'CustomerHub tracks statsLoaded separately');
    assert.match(customerHub, /customersLoaded/, 'CustomerHub gates customer empty state on customersLoaded');
    assert.match(customerHub, /!statsLoaded && statsError \? '—'/, 'CustomerHub avoids zero totals when stats fail');

    const inventory = read('src/pages/dashboard/Inventory.tsx');
    assert.match(inventory, /Promise\.allSettled/, 'Inventory isolates items vs stats loading');
    assert.match(inventory, /fetchSeqRef/, 'Inventory prevents stale async races');
    assert.match(inventory, /statsLoaded/, 'Inventory tracks statsLoaded');
    assert.match(inventory, /itemsLoaded/, 'Inventory tracks itemsLoaded across empty views');
    assert.match(inventory, /!statsLoaded && statsError \? '—'/, 'Inventory avoids zero KPI totals on stats error');

    const smsCenter = read('src/pages/dashboard/SmsCenter.tsx');
    assert.match(smsCenter, /confirmLoaded/, 'SmsCenter tracks confirmLoaded');
    assert.match(smsCenter, /historyLoaded/, 'SmsCenter tracks historyLoaded');
    assert.match(smsCenter, /repairedLoaded/, 'SmsCenter tracks repairedLoaded');
    assert.match(smsCenter, /receivedLoaded/, 'SmsCenter tracks receivedLoaded');
    assert.match(smsCenter, /statsError && !stats \? '—'/, 'SmsCenter extended metrics strip avoids false zeros when stats fail');
    assert.match(smsCenter, /onRetry=\{confirmError\.forbidden \? undefined : \(\) => fetchPendingConfirmations\(\)\}/, 'SmsCenter hides Retry on 403 confirmation error');
  });
});
