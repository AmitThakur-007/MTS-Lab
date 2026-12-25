import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TooltipProvider } from '../src/components/ui/tooltip.js';
import { AttendanceStats } from '../src/components/attendance/AttendanceStats.js';
import { TodayRosterView, type StaffRosterItem } from '../src/components/attendance/TodayRosterView.js';
import { MonthlyMatrixView, type MonthlyStaffReport } from '../src/components/attendance/MonthlyMatrixView.js';
import { AttendanceHistoryView, type AttendanceHistoryRecord } from '../src/components/attendance/AttendanceHistoryView.js';
import { PersonalAttendanceView, type PersonalDailyLog } from '../src/components/attendance/PersonalAttendanceView.js';
import SecurityMetricsSummary from '../src/components/security/SecurityMetricsSummary.js';
import ActiveStaffSurveillance, { type StaffUser } from '../src/components/security/ActiveStaffSurveillance.js';
import DeviceControlRegistry from '../src/components/security/DeviceControlRegistry.js';
import AccessRequestsManager from '../src/components/security/AccessRequestsManager.js';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

const genericError = { message: 'Please try again.', forbidden: false };
const forbiddenError = { message: "You don't have permission to view this.", forbidden: true };

const sampleRosterItem: StaffRosterItem = {
  userId: 'user-1',
  id: 'user-1',
  name: 'Ramesh Adhikari',
  email: 'ramesh@mtslab.local',
  role: 'TECHNICIAN',
  department: 'Repairs',
  date: '2026-12-25',
  status: 'PRESENT',
  checkInTime: '10:08:00',
};

const sampleMonthlyReport: MonthlyStaffReport = {
  user: {
    id: 'user-1',
    name: 'Ramesh Adhikari',
    email: 'ramesh@mtslab.local',
    role: 'TECHNICIAN',
  },
  presentDays: 18,
  absentDays: 1,
  attendanceRate: 95,
  statusTag: 'EXCELLENT',
  logs: [
    {
      id: 'log-1',
      date: '2026-12-25',
      status: 'PRESENT',
      checkInTime: '10:08:00',
    },
  ],
};

const sampleHistoryRecord: AttendanceHistoryRecord = {
  id: 'hist-1',
  userId: 'user-1',
  date: '2026-12-25',
  status: 'PRESENT',
  checkInTime: '10:08:00',
  markedByName: 'Sita Sharma',
  user: {
    id: 'user-1',
    name: 'Ramesh Adhikari',
    email: 'ramesh@mtslab.local',
    role: 'TECHNICIAN',
  },
};

const samplePersonalLog: PersonalDailyLog = {
  date: '2026-12-25',
  dayOfWeek: 'Fri',
  isToday: true,
  isFuture: false,
  status: 'PRESENT',
  record: {
    id: 'p-1',
    formattedCheckInTime: '10:08 AM',
    markedBy: 'Sita Sharma',
  },
};

const sampleSecurityStaff: StaffUser = {
  id: 'sec-user-1',
  name: 'Nabin Karki',
  email: 'nabin@mtslab.local',
  role: 'MANAGER',
  accountStatus: 'ACTIVE',
  isActive: true,
  presenceStatus: 'ONLINE',
  devicesCount: 1,
  activeDevicesCount: 1,
  devices: [],
  lastActiveAt: '2026-12-25T10:00:00.000Z',
};

const sampleDevice = {
  id: 'dev-1',
  userId: 'sec-user-1',
  deviceIdentifier: 'fp-1234567890abcdef',
  deviceName: 'Workstation Chrome',
  deviceType: 'DESKTOP',
  status: 'APPROVED',
  createdAt: '2026-12-20T10:00:00.000Z',
  lastUsedAt: '2026-12-25T10:00:00.000Z',
  user: {
    id: 'sec-user-1',
    name: 'Nabin Karki',
    email: 'nabin@mtslab.local',
    role: 'MANAGER',
  },
};

const sampleAccessRequest = {
  id: 'req-1',
  fullName: 'Kiran Tamang',
  email: 'kiran@mtslab.local',
  phone: '9800000010',
  status: 'PENDING',
  createdAt: '2026-12-25T09:00:00.000Z',
};

test('Batch 2 Error States — Attendance Views & Stats (Failed, Forbidden, Empty, Success)', async (t) => {
  await t.test('1. AttendanceStats shows em-dash instead of 0% / 0 when initial load fails', () => {
    const failedHtml = renderToStaticMarkup(
      React.createElement(AttendanceStats, {
        stats: {
          totalStaff: 0,
          presentCount: 0,
          absentCount: 0,
          lateCount: 0,
          halfDayCount: 0,
          notMarkedCount: 0,
          pendingCount: 0,
          attendanceRate: 0,
        },
        isLoading: false,
        hasLoaded: false,
        error: genericError,
      })
    );
    assert.match(failedHtml, /—/);
    assert.doesNotMatch(failedHtml, /0%/);

    const okHtml = renderToStaticMarkup(
      React.createElement(AttendanceStats, {
        stats: {
          totalStaff: 10,
          presentCount: 9,
          absentCount: 1,
          lateCount: 0,
          halfDayCount: 0,
          notMarkedCount: 0,
          pendingCount: 0,
          attendanceRate: 90,
        },
        isLoading: false,
        hasLoaded: true,
        error: null,
      })
    );
    assert.match(okHtml, /90%/);
    assert.doesNotMatch(okHtml, /—/);
  });

  await t.test('2. TodayRosterView handles failed, forbidden, empty, and loaded states', () => {
    const commonProps = {
      selectedDate: '2026-12-25',
      serverDate: '2026-12-25',
      isManager: true,
      isWithinWindow: true,
      isAdminOrSuperAdmin: true,
      isSuperAdmin: true,
      currentUserId: 'admin-1',
      onQuickMark: () => {},
      onOpenEditModal: () => {},
      onOpenStaffHistory: () => {},
      onOpenPurgeModal: () => {},
    };

    const failedHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(TodayRosterView, {
          ...commonProps,
          roster: [],
          isLoading: false,
          hasLoaded: false,
          error: genericError,
          onRetry: () => {},
        })
      )
    );
    assert.match(failedHtml, /Couldn&#x27;t load today&#x27;s roster/);
    assert.match(failedHtml, />Retry</);
    assert.doesNotMatch(failedHtml, /No staff members found/);

    const forbiddenHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(TodayRosterView, {
          ...commonProps,
          roster: [],
          isLoading: false,
          hasLoaded: false,
          error: forbiddenError,
          onRetry: () => {},
        })
      )
    );
    assert.match(forbiddenHtml, /You don&#x27;t have permission to view this\./);
    assert.doesNotMatch(forbiddenHtml, />Retry</);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(TodayRosterView, {
          ...commonProps,
          roster: [],
          isLoading: false,
          hasLoaded: true,
          error: null,
        })
      )
    );
    assert.match(emptyHtml, /No staff members found/);
    assert.doesNotMatch(emptyHtml, /role="alert"/);

    const okHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(TodayRosterView, {
          ...commonProps,
          roster: [sampleRosterItem],
          isLoading: false,
          hasLoaded: true,
          error: null,
        })
      )
    );
    assert.match(okHtml, /Ramesh Adhikari/);
    assert.doesNotMatch(okHtml, /role="alert"/);
  });

  await t.test('3. MonthlyMatrixView handles failed, forbidden, empty, and loaded states', () => {
    const baseProps = {
      selectedMonth: '2026-12',
      onMonthChange: () => {},
      onOpenStaffDetail: () => {},
    };

    const failedHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(MonthlyMatrixView, {
          ...baseProps,
          report: [],
          isLoading: false,
          hasLoaded: false,
          error: genericError,
          onRetry: () => {},
        })
      )
    );
    assert.match(failedHtml, /Couldn&#x27;t load monthly attendance/);
    assert.match(failedHtml, />Retry</);
    assert.doesNotMatch(failedHtml, /No attendance records matching/);

    const forbiddenHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(MonthlyMatrixView, {
          ...baseProps,
          report: [],
          isLoading: false,
          hasLoaded: false,
          error: forbiddenError,
          onRetry: () => {},
        })
      )
    );
    assert.doesNotMatch(forbiddenHtml, />Retry</);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(MonthlyMatrixView, {
          ...baseProps,
          report: [],
          isLoading: false,
          hasLoaded: true,
          error: null,
        })
      )
    );
    assert.match(emptyHtml, /No attendance records matching/);

    const okHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(MonthlyMatrixView, {
          ...baseProps,
          report: [sampleMonthlyReport],
          isLoading: false,
          hasLoaded: true,
          error: null,
        })
      )
    );
    assert.match(okHtml, /Ramesh Adhikari/);
  });

  await t.test('4. AttendanceHistoryView handles failed, empty, and loaded states', () => {
    const baseProps = {
      auditLogs: [],
      staffList: [sampleRosterItem],
      isLoading: false,
      isAdminOrSuperAdmin: true,
      isSuperAdmin: true,
      onOpenEditModal: () => {},
      onDeleteRecord: () => {},
      onRefresh: () => {},
    };

    const failedHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(AttendanceHistoryView, {
          ...baseProps,
          records: [],
          hasLoaded: false,
          error: genericError,
          onRetry: () => {},
        })
      )
    );
    assert.match(failedHtml, /Couldn&#x27;t load attendance logs/);
    assert.match(failedHtml, />Retry</);
    assert.doesNotMatch(failedHtml, /No matching attendance history records found/);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(AttendanceHistoryView, {
          ...baseProps,
          records: [],
          hasLoaded: true,
          error: null,
        })
      )
    );
    assert.match(emptyHtml, /No matching attendance history records found/);

    const okHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(AttendanceHistoryView, {
          ...baseProps,
          records: [sampleHistoryRecord],
          hasLoaded: true,
          error: null,
        })
      )
    );
    assert.match(okHtml, /Ramesh Adhikari/);
  });

  await t.test('5. PersonalAttendanceView hides fake 0% / NOT MARKED totals on failure and shows logs on success', () => {
    const baseProps = {
      userName: 'Ramesh Adhikari',
      userRole: 'TECHNICIAN',
      serverDate: '2026-12-25',
      serverTime: '10:15:00',
      todayRecord: null,
      selectedMonth: '2026-12',
      onMonthChange: () => {},
    };

    const failedHtml = renderToStaticMarkup(
      React.createElement(PersonalAttendanceView, {
        ...baseProps,
        monthlyStats: { presentCount: 0, absentCount: 0, pendingCount: 0, attendanceRate: 0 },
        dailyLogs: [],
        hasLoaded: false,
        error: genericError,
        onRetry: () => {},
      })
    );
    assert.match(failedHtml, /Couldn&#x27;t load attendance logs/);
    assert.match(failedHtml, />Retry</);
    assert.match(failedHtml, /—/);
    assert.doesNotMatch(failedHtml, /No daily attendance logs recorded/);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(PersonalAttendanceView, {
        ...baseProps,
        monthlyStats: { presentCount: 0, absentCount: 0, pendingCount: 0, attendanceRate: null },
        dailyLogs: [],
        hasLoaded: true,
        error: null,
      })
    );
    assert.match(emptyHtml, /No daily attendance logs recorded for 2026-12/);
    assert.doesNotMatch(emptyHtml, /role="alert"/);

    const okHtml = renderToStaticMarkup(
      React.createElement(PersonalAttendanceView, {
        ...baseProps,
        todayRecord: { status: 'PRESENT', checkInTime: '10:08 AM', markedByName: 'Sita Sharma' },
        monthlyStats: { presentCount: 18, absentCount: 1, pendingCount: 0, attendanceRate: 95 },
        dailyLogs: [samplePersonalLog],
        hasLoaded: true,
        error: null,
      })
    );
    assert.match(okHtml, /95%/);
    assert.match(okHtml, /2026-12-25/);
  });
});

test('Batch 2 Error States — Security, Access Requests & Device Control (Failed, Forbidden, Empty, Success)', async (t) => {
  await t.test('1. SecurityMetricsSummary shows em-dash on initial failure, no Retry on 403, and numbers on success', () => {
    const failedHtml = renderToStaticMarkup(
      React.createElement(SecurityMetricsSummary, {
        stats: {
          totalStaff: 0,
          activeStaffNow: 0,
          totalDevices: 0,
          blockedDevices: 0,
          securityAlertsCount: 0,
          pendingAccessRequests: 0,
        },
        loading: false,
        hasLoaded: false,
        error: genericError,
        onRetry: () => {},
      })
    );
    assert.match(failedHtml, /Couldn&#x27;t load security summary/);
    assert.match(failedHtml, />Retry</);
    assert.match(failedHtml, /—/);

    const forbiddenHtml = renderToStaticMarkup(
      React.createElement(SecurityMetricsSummary, {
        stats: {
          totalStaff: 0,
          activeStaffNow: 0,
          totalDevices: 0,
          blockedDevices: 0,
          securityAlertsCount: 0,
          pendingAccessRequests: 0,
        },
        loading: false,
        hasLoaded: false,
        error: forbiddenError,
        onRetry: () => {},
      })
    );
    assert.doesNotMatch(forbiddenHtml, />Retry</);

    const okHtml = renderToStaticMarkup(
      React.createElement(SecurityMetricsSummary, {
        stats: {
          totalStaff: 12,
          activeStaffNow: 3,
          totalDevices: 19,
          blockedDevices: 1,
          securityAlertsCount: 2,
          pendingAccessRequests: 4,
        },
        loading: false,
        hasLoaded: true,
        error: null,
      })
    );
    assert.match(okHtml, /12/);
    assert.match(okHtml, /Live/);
    assert.doesNotMatch(okHtml, /role="alert"/);
  });

  await t.test('2. ActiveStaffSurveillance isolates errors from empty state and data rows', () => {
    const failedHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(ActiveStaffSurveillance, {
          staff: [],
          loading: false,
          hasLoaded: false,
          error: genericError,
          onRetry: () => {},
        })
      )
    );
    assert.match(failedHtml, /Couldn&#x27;t load staff surveillance/);
    assert.match(failedHtml, />Retry</);
    assert.doesNotMatch(failedHtml, /No staff members match the selected filters/);

    const forbiddenHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(ActiveStaffSurveillance, {
          staff: [],
          loading: false,
          hasLoaded: false,
          error: forbiddenError,
          onRetry: () => {},
        })
      )
    );
    assert.doesNotMatch(forbiddenHtml, />Retry</);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(ActiveStaffSurveillance, {
          staff: [],
          loading: false,
          hasLoaded: true,
          error: null,
        })
      )
    );
    assert.match(emptyHtml, /No staff members match the selected filters/);

    const okHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(ActiveStaffSurveillance, {
          staff: [sampleSecurityStaff],
          loading: false,
          hasLoaded: true,
          error: null,
        })
      )
    );
    assert.match(okHtml, /Nabin Karki/);
  });

  await t.test('3. DeviceControlRegistry and AccessRequestsManager distinguish failure from empty/loaded states', () => {
    const failedDevicesHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(DeviceControlRegistry, {
          devices: [],
          loading: false,
          hasLoaded: false,
          error: genericError,
          onRefresh: () => {},
        })
      )
    );
    assert.match(failedDevicesHtml, /Couldn&#x27;t load devices/);
    assert.match(failedDevicesHtml, />Retry</);
    assert.doesNotMatch(failedDevicesHtml, /No registered devices match your criteria/);

    const emptyDevicesHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(DeviceControlRegistry, {
          devices: [],
          loading: false,
          hasLoaded: true,
          error: null,
          onRefresh: () => {},
        })
      )
    );
    assert.match(emptyDevicesHtml, /No registered devices match your criteria/);

    const okDevicesHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(DeviceControlRegistry, {
          devices: [sampleDevice],
          loading: false,
          hasLoaded: true,
          error: null,
          onRefresh: () => {},
        })
      )
    );
    assert.match(okDevicesHtml, /Workstation Chrome/);

    const failedReqsHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(AccessRequestsManager, {
          requests: [],
          loading: false,
          hasLoaded: false,
          error: forbiddenError,
          onRefresh: () => {},
        })
      )
    );
    assert.match(failedReqsHtml, /Couldn&#x27;t load access requests/);
    assert.doesNotMatch(failedReqsHtml, />Retry</);
    assert.doesNotMatch(failedReqsHtml, /No access requests in this category/);

    const emptyReqsHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(AccessRequestsManager, {
          requests: [],
          loading: false,
          hasLoaded: true,
          error: null,
          onRefresh: () => {},
        })
      )
    );
    assert.match(emptyReqsHtml, /No access requests in this category/);

    const okReqsHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(AccessRequestsManager, {
          requests: [sampleAccessRequest],
          loading: false,
          hasLoaded: true,
          error: null,
          onRefresh: () => {},
        })
      )
    );
    assert.match(okReqsHtml, /Kiran Tamang/);
  });
});

test('Batch 2 Error States — Source Invariants Across Primary & Audited Secondary Screens', () => {
  // 1. Primary Batch 2 screens + modals + notification bell
  const primaryScreens = [
    'src/pages/dashboard/Attendance.tsx',
    'src/pages/dashboard/CourierManagement.tsx',
    'src/pages/dashboard/SecuritySurveillance.tsx',
    'src/components/security/ActivityTimelineSurveillance.tsx',
    'src/components/admin/PermanentDeletionHub.tsx',
    'src/pages/dashboard/SuperAdmin.tsx',
    'src/pages/dashboard/Staff.tsx',
    'src/pages/dashboard/BatteryWarrantyManagement.tsx',
    'src/hooks/useNavigationBadges.ts',
  ];

  for (const file of primaryScreens) {
    const src = read(file);
    assert.match(src, /isSessionExpiredError/, `${file} must preserve 401 session-expiry guard`);
    assert.match(src, /toLoadErrorState/, `${file} must normalize load errors via toLoadErrorState`);
  }

  // Sub-components & layout with <ErrorState>
  for (const file of [
    'src/components/attendance/AttendanceModals.tsx',
    'src/components/courier/CourierDetailModal.tsx',
    'src/components/DashboardLayout.tsx',
    'src/components/security/ActivityTimelineSurveillance.tsx',
    'src/components/admin/PermanentDeletionHub.tsx',
    'src/pages/dashboard/SuperAdmin.tsx',
    'src/pages/dashboard/CourierManagement.tsx',
    'src/pages/dashboard/Staff.tsx',
    'src/pages/dashboard/BatteryWarrantyManagement.tsx',
  ]) {
    const src = read(file);
    assert.match(src, /<ErrorState/, `${file} must render shared ErrorState`);
    assert.match(src, /\.forbidden\s*\?\s*undefined\s*:/, `${file} must omit Retry on 403 forbidden errors`);
  }

  // Attendance isolates sections via Promise.allSettled & gates roster summary badge count
  const attendance = read('src/pages/dashboard/Attendance.tsx');
  assert.match(attendance, /Promise\.allSettled/);
  assert.match(attendance, /staffHistoryLoaded/);
  assert.match(attendance, /staffHistoryError/);
  assert.match(attendance, /rosterLoaded \|\| !rosterError \? roster\.length : '—'/);

  // StaffHistoryModal hides fake 0/100% KPIs on failed load
  const attendanceModals = read('src/components/attendance/AttendanceModals.tsx');
  assert.match(attendanceModals, /Couldn't load staff calendar/);
  assert.match(attendanceModals, /showUnavailable \? '—' : stats\.presentCount/);
  assert.match(attendanceModals, /showUnavailable \? '—' : stats\.attendanceRate/);

  // Courier Management isolates stats, shipments, eligible repairs & detail timeline
  const courierPage = read('src/pages/dashboard/CourierManagement.tsx');
  assert.match(courierPage, /Promise\.allSettled/);
  assert.match(courierPage, /statsLoaded \|\| !statsError \? stats\.totalShipments : '—'/);
  assert.match(courierPage, /eligibleRepairsError/);
  const courierDetail = read('src/components/courier/CourierDetailModal.tsx');
  assert.match(courierDetail, /Couldn't load activity timeline/);

  // Security Surveillance uses Promise.allSettled across all 4 endpoints & suppresses fake counts on error
  const securityPage = read('src/pages/dashboard/SecuritySurveillance.tsx');
  assert.match(securityPage, /Promise\.allSettled/);
  assert.match(securityPage, /!staffLoaded && staffError \? '— Online'/);
  assert.match(securityPage, /!devicesLoaded && devicesError \? '—'/);

  // Permanent Deletion & SuperAdmin isolate sections & purge history / share history
  const permDeletion = read('src/components/admin/PermanentDeletionHub.tsx');
  assert.match(permDeletion, /Promise\.allSettled/);
  assert.match(permDeletion, /!repairsLoaded && repairsError \? '—' : repairs\.length/);
  assert.match(permDeletion, /!warrantiesLoaded && warrantiesError \? '—' : warranties\.length/);

  const superAdmin = read('src/pages/dashboard/SuperAdmin.tsx');
  assert.match(superAdmin, /Promise\.allSettled/);
  assert.match(superAdmin, /!hasAuditLoaded && auditError \? '—'/);
  assert.match(superAdmin, /!historyLoaded && historyError/);
  assert.match(superAdmin, /!sharingLoaded && sharingError/);

  // Notification bell isolates nav-badges & notifications and shows ErrorState inside popover
  const navBadges = read('src/hooks/useNavigationBadges.ts');
  assert.match(navBadges, /Promise\.allSettled/);
  assert.match(navBadges, /notificationsLoaded/);
  assert.match(navBadges, /notificationsError/);
  const layout = read('src/components/DashboardLayout.tsx');
  assert.match(layout, /notificationsError/);
  assert.match(layout, /Couldn't load notifications/);

  // Battery Warranty & Staff hide zero totals until loaded / when failed
  const staff = read('src/pages/dashboard/Staff.tsx');
  assert.match(staff, /!hasLoaded && fetchError \? '—' : counts\.total/);
  const battery = read('src/pages/dashboard/BatteryWarrantyManagement.tsx');
  assert.match(battery, /hasMetricsError \? '—' : summary\.active/);
  assert.match(battery, /eligibleRepairsError/);

  // 2. Secondary Audit screens: Revenue Hub + children, SMS Reports, Repair Prices
  const secondaryFiles = [
    'src/pages/dashboard/Revenue.tsx',
    'src/components/revenue/RepairProfitabilityTable.tsx',
    'src/components/revenue/FinancialTransactionsJournal.tsx',
    'src/components/revenue/UnitEconomicsManager.tsx',
    'src/components/revenue/FixedOverheadManager.tsx',
    'src/components/revenue/OverheadAllocationStudio.tsx',
    'src/components/revenue/ProductProfitabilityTable.tsx',
    'src/components/revenue/BreakEvenForecastingStudio.tsx',
    'src/components/revenue/FinancialReportsHub.tsx',
    'src/pages/dashboard/SmsReports.tsx',
    'src/pages/dashboard/RepairPrices.tsx',
  ];

  for (const file of secondaryFiles) {
    const src = read(file);
    assert.match(src, /isSessionExpiredError/, `${file} must preserve 401 session-expiry checks`);
    assert.match(src, /toLoadErrorState/, `${file} must use toLoadErrorState for load errors`);
    assert.match(src, /<ErrorState/, `${file} must render shared ErrorState`);
    assert.match(src, /\.forbidden\s*\?\s*undefined\s*:/, `${file} must omit Retry on 403 forbidden`);
  }

  // Specific secondary guards against false 0 / "no records" / hardcoded fallbacks
  const revenue = read('src/pages/dashboard/Revenue.tsx');
  assert.match(revenue, /loadError && !overviewData/);
  const journal = read('src/components/revenue/FinancialTransactionsJournal.tsx');
  assert.match(journal, /!hasLoaded && Boolean\(loadError\)/);
  const unitEcon = read('src/components/revenue/UnitEconomicsManager.tsx');
  assert.match(unitEcon, /Promise\.allSettled/);
  const fixedOverhead = read('src/components/revenue/FixedOverheadManager.tsx');
  assert.match(fixedOverhead, /Promise\.allSettled/);
  assert.match(fixedOverhead, /allocError/);
  assert.match(fixedOverhead, /auditError/);
  const allocStudio = read('src/components/revenue/OverheadAllocationStudio.tsx');
  assert.match(allocStudio, /Promise\.allSettled/);
  assert.match(allocStudio, /snapshotsError/);
  const reportsHub = read('src/components/revenue/FinancialReportsHub.tsx');
  assert.match(reportsHub, /Promise\.allSettled/);
  assert.match(reportsHub, /snapshotsError/);
  const smsReports = read('src/pages/dashboard/SmsReports.tsx');
  assert.match(smsReports, /statsFailedInitial \? '—'/);
  assert.match(smsReports, /historyHasLoadedRef\.current = true/);
  const repairPrices = read('src/pages/dashboard/RepairPrices.tsx');
  assert.match(repairPrices, /!hasLoaded && Boolean\(loadError\) \? '—'/);
});
