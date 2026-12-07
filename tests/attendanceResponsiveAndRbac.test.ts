import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TooltipProvider } from '../src/components/ui/tooltip';
import { SidebarContext, type SidebarContextType } from '../src/context/SidebarContext';
import { AttendanceHeader } from '../src/components/attendance/AttendanceHeader';
import { AttendanceStats } from '../src/components/attendance/AttendanceStats';
import { TodayRosterView, type StaffRosterItem } from '../src/components/attendance/TodayRosterView';
import { AttendanceHistoryView, type AttendanceHistoryRecord, type AuditLogItem } from '../src/components/attendance/AttendanceHistoryView';
import { MonthlyMatrixView, type MonthlyStaffReport } from '../src/components/attendance/MonthlyMatrixView';
import { PersonalAttendanceView, type PersonalDailyLog } from '../src/components/attendance/PersonalAttendanceView';
import {
  AttendanceStatsSkeleton,
  AttendanceRosterTableSkeleton,
  AttendanceHistoryTableSkeleton,
  MonthlyMatrixTableSkeleton,
  PersonalAttendanceSkeleton,
} from '../src/components/common/SkeletonLoaders';
import { normalizeRole, isManagementRole, isSuperAdminRole } from '../src/lib/roles';
import { ATTENDANCE_ROLES, DASHBOARD_ROUTE_TABLE } from '../src/lib/dashboardRoutes';

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

function renderWithProviders(element: React.ReactElement, isCollapsed = false): string {
  const sidebarVal: SidebarContextType = {
    isCollapsed,
    isSidebarOpen: false,
    toggleSidebarCollapse: () => {},
    setIsSidebarOpen: () => {},
    setIsCollapsed: () => {},
    sidebarWidth: isCollapsed ? 72 : 264,
  };

  return renderToStaticMarkup(
    React.createElement(
      SidebarContext.Provider,
      { value: sidebarVal },
      React.createElement(TooltipProvider, null, element)
    )
  );
}

const sampleRoster: StaffRosterItem[] = [
  {
    id: 'u-super',
    userId: 'u-super',
    name: 'Amit Sharma Super Admin With Very Long Full Name',
    email: 'amit.sharma.superadmin.mtslab@example.com',
    role: 'SUPER_ADMIN',
    department: 'Executive Management',
    date: '2026-12-07',
    status: 'PRESENT',
    checkInTime: '10:02 AM',
  },
  {
    id: 'u-mgr',
    userId: 'u-mgr',
    name: 'Manish Manager',
    email: 'manish.manager@mtslab.np',
    role: 'MANAGER',
    department: 'Floor Operations',
    date: '2026-12-07',
    status: 'LATE',
    checkInTime: '10:22 AM',
    attendance: {
      id: 'att-mgr',
      status: 'LATE',
      checkInTime: '10:22 AM',
      markedByName: 'Amit Sharma',
      notes: 'Traffic delay at New Road',
    },
  },
  {
    id: 'u-tech',
    userId: 'u-tech',
    name: 'Suman Technician',
    email: 'suman.tech@mtslab.np',
    role: 'TECHNICIAN',
    department: 'Micro-Soldering',
    date: '2026-12-07',
    status: 'NOT_MARKED',
  },
  {
    id: 'u-head',
    userId: 'u-head',
    name: 'Bikash Head Tech',
    email: 'bikash.head@mtslab.np',
    role: 'HEAD_TECHNICIAN',
    department: 'Apple Logic Board',
    date: '2026-12-07',
    status: 'PRESENT',
    checkInTime: '10:00 AM',
  },
  {
    id: 'u-lead',
    userId: 'u-lead',
    name: 'Ramesh Lead Tech',
    email: 'ramesh.lead@mtslab.np',
    role: 'LEAD_TECHNICIAN',
    department: 'Display Restoration',
    date: '2026-12-07',
    status: 'HALF_DAY',
    checkInTime: '10:10 AM',
  },
  {
    id: 'u-asst',
    userId: 'u-asst',
    name: 'Kiran Asst',
    email: 'kiran.asst@mtslab.np',
    role: 'TECHNICAL_ASSISTANT',
    department: 'Diagnostics',
    date: '2026-12-07',
    status: 'ABSENT',
  },
  {
    id: 'u-rec',
    userId: 'u-rec',
    name: 'Sabita Receptionist',
    email: 'sabita@mtslab.np',
    role: 'RECEPTIONIST',
    department: 'Front Desk',
    date: '2026-12-07',
    status: 'PRESENT',
    checkInTime: '09:58 AM',
  },
  {
    id: 'u-acc',
    userId: 'u-acc',
    name: 'Nabin Accountant',
    email: 'nabin.acc@mtslab.np',
    role: 'ACCOUNTANT',
    department: 'Finance',
    date: '2026-12-07',
    status: 'PRESENT',
    checkInTime: '10:01 AM',
  },
];

const sampleHistory: AttendanceHistoryRecord[] = [
  {
    id: 'rec-1',
    userId: 'u-tech',
    date: '2026-12-07',
    status: 'PRESENT',
    checkInTime: '10:03 AM',
    markedByName: 'Amit Sharma',
    method: 'QUICK_MARK',
    notes: 'Verified at lab desk',
    user: {
      id: 'u-tech',
      name: 'Suman Technician',
      email: 'suman.tech@mtslab.np',
      role: 'TECHNICIAN',
    },
  },
];

const sampleAuditLogs: AuditLogItem[] = [
  {
    id: 'aud-1',
    action: 'UPDATE_ATTENDANCE',
    targetId: 'u-tech',
    targetDate: '2026-12-07',
    performedById: 'u-super',
    performedByName: 'Amit Sharma',
    performedByRole: 'SUPER_ADMIN',
    timestamp: '2026-12-07T04:20:00Z',
    timeNPT: '2026-12-07 10:05:00 NPT',
    details: { from: 'NOT_MARKED', to: 'PRESENT' },
  },
];

const sampleMonthlyReport: MonthlyStaffReport[] = [
  {
    user: {
      id: 'u-tech',
      name: 'Suman Technician',
      email: 'suman.tech@mtslab.np',
      role: 'TECHNICIAN',
      department: 'Micro-Soldering',
    },
    presentDays: 20,
    absentDays: 1,
    attendanceRate: 95,
    statusTag: 'EXCELLENT',
    logs: [{ id: 'l1', date: '2026-12-07', status: 'PRESENT', checkInTime: '10:01 AM' }],
  },
];

const samplePersonalLogs: PersonalDailyLog[] = [
  {
    date: '2026-12-07',
    dayOfWeek: 'Mon',
    isToday: true,
    isFuture: false,
    status: 'PRESENT',
    record: { id: 'p1', formattedCheckInTime: '10:01 AM', markedBy: 'Amit Sharma' },
  },
];

test('Attendance Dashboard Responsive Layout, Role-Based UI, Overflow & Skeleton Suite', async (t) => {
  await t.test('1. Route RBAC covers all 9 authorized Attendance roles and restricts unauthorized roles', () => {
    const attendanceRule = DASHBOARD_ROUTE_TABLE.find((r) => r.id === 'attendance' || r.navPath === '/dashboard/attendance');
    assert.ok(attendanceRule, 'Attendance route rule must exist');

    const expectedRoles = [
      'SUPER_ADMIN',
      'ADMIN',
      'MANAGER',
      'RECEPTIONIST',
      'HEAD_TECHNICIAN',
      'LEAD_TECHNICIAN',
      'TECHNICIAN',
      'TECHNICAL_ASSISTANT',
      'ACCOUNTANT',
    ] as const;

    for (const r of expectedRoles) {
      assert.ok(ATTENDANCE_ROLES.includes(r), `${r} must be in ATTENDANCE_ROLES`);
      assert.ok(attendanceRule.allowedRoles.includes(r), `${r} must be allowed on /dashboard/attendance`);
    }

    assert.equal(isManagementRole('SUPER_ADMIN'), true);
    assert.equal(isManagementRole('ADMIN'), true);
    assert.equal(isManagementRole('MANAGER'), true);
    assert.equal(isManagementRole('TECHNICIAN'), false);
    assert.equal(isManagementRole('RECEPTIONIST'), false);
    assert.equal(isSuperAdminRole('SUPER_ADMIN'), true);
    assert.equal(isSuperAdminRole('ADMIN'), false);
    assert.equal(normalizeRole('super-admin'), 'SUPER_ADMIN');
    assert.equal(normalizeRole('head_technician'), 'HEAD_TECHNICIAN');
  });

  await t.test('2. AttendanceHeader renders accurate role badges, NPT countdowns & management controls', () => {
    const superAdminHtml = renderWithProviders(
      React.createElement(AttendanceHeader, {
        role: 'SUPER_ADMIN',
        serverTime: '10:15:00',
        serverDate: '2026-12-07',
        isWithinWindow: false,
        secondsRemaining: 0,
        secondsUntilOpen: 0,
        selectedDate: '2026-12-07',
        onDateChange: () => {},
        onRefresh: () => {},
        onExport: () => {},
        onOpenBulkModal: () => {},
        isLoading: false,
        isManagement: true,
        isAdminOrSuperAdmin: true,
        isManager: false,
      })
    );
    assert.match(superAdminHtml, /Super Admin Mode \(24\/7 Access\)/);
    assert.match(superAdminHtml, /Mark All Present/);
    assert.match(superAdminHtml, /Export CSV/);
    assert.match(superAdminHtml, /tabular-nums/);
    assert.match(superAdminHtml, /motion-reduce:animate-none/);

    const managerClosedHtml = renderWithProviders(
      React.createElement(AttendanceHeader, {
        role: 'MANAGER',
        serverTime: '11:00:00',
        serverDate: '2026-12-07',
        isWithinWindow: false,
        secondsRemaining: 0,
        secondsUntilOpen: 3600,
        selectedDate: '2026-12-07',
        onDateChange: () => {},
        onRefresh: () => {},
        onExport: () => {},
        onOpenBulkModal: () => {},
        isLoading: false,
        isManagement: true,
        isAdminOrSuperAdmin: false,
        isManager: true,
      })
    );
    assert.match(managerClosedHtml, /Manager Window CLOSED/);
    assert.match(managerClosedHtml, /Opens in: 60m 00s/);
    assert.match(managerClosedHtml, /disabled=""[^>]*>.*Mark All Present/s);

    const staffHtml = renderWithProviders(
      React.createElement(AttendanceHeader, {
        role: 'TECHNICIAN',
        serverTime: '10:15:00',
        serverDate: '2026-12-07',
        isWithinWindow: true,
        secondsRemaining: 1200,
        secondsUntilOpen: 0,
        selectedDate: '2026-12-07',
        onDateChange: () => {},
        onRefresh: () => {},
        onExport: () => {},
        onOpenBulkModal: () => {},
        isLoading: false,
        isManagement: false,
        isAdminOrSuperAdmin: false,
        isManager: false,
      })
    );
    assert.match(staffHtml, /Staff Personal Attendance/);
    assert.doesNotMatch(staffHtml, /Mark All Present/);
    assert.doesNotMatch(staffHtml, /Export CSV/);
    assert.doesNotMatch(staffHtml, /Target Date:/);
  });

  await t.test('3. TodayRosterView enforces RBAC across Super Admin, Admin & Manager and renders Desktop/Tablet/Mobile breakpoints', () => {
    const superAdminRosterHtml = renderWithProviders(
      React.createElement(TodayRosterView, {
        roster: sampleRoster,
        isLoading: false,
        selectedDate: '2026-12-07',
        serverDate: '2026-12-07',
        isManager: false,
        isWithinWindow: true,
        isAdminOrSuperAdmin: true,
        isSuperAdmin: true,
        currentUserId: 'u-super',
        onQuickMark: () => {},
        onOpenEditModal: () => {},
        onOpenStaffHistory: () => {},
        onOpenPurgeModal: () => {},
      }),
      false
    );

    // Responsive containers: Desktop (xl), Tablet (md..xl), Mobile (<md)
    assert.match(superAdminRosterHtml, /hidden xl:block mts-table-scroll/);
    assert.match(superAdminRosterHtml, /hidden md:block xl:hidden mts-table-scroll/);
    assert.match(superAdminRosterHtml, /md:hidden divide-y/);

    // All staff roles rendered accurately
    for (const badge of ['SUPER ADMIN', 'MANAGER', 'TECHNICIAN', 'HEAD TECH', 'LEAD TECH', 'TECH ASST', 'RECEPTIONIST', 'ACCOUNTANT']) {
      assert.ok(superAdminRosterHtml.includes(badge), `Roster must render ${badge} badge`);
    }

    // Super Admin sees purge buttons for other staff, NOT self
    assert.match(superAdminRosterHtml, /aria-label="Delete staff Manish Manager"/);
    assert.doesNotMatch(superAdminRosterHtml, /aria-label="Delete staff Amit Sharma/);

    // Fabricated fallback '10:05 AM' must never appear on unmarked staff
    assert.doesNotMatch(superAdminRosterHtml, /10:05 AM/);

    // Admin must NOT see Super Admin-only Purge Staff buttons
    const adminRosterHtml = renderWithProviders(
      React.createElement(TodayRosterView, {
        roster: sampleRoster,
        isLoading: false,
        selectedDate: '2026-12-07',
        serverDate: '2026-12-07',
        isManager: false,
        isWithinWindow: false,
        isAdminOrSuperAdmin: true,
        isSuperAdmin: false,
        currentUserId: 'u-admin',
        onQuickMark: () => {},
        onOpenEditModal: () => {},
        onOpenStaffHistory: () => {},
        onOpenPurgeModal: () => {},
      })
    );
    assert.doesNotMatch(adminRosterHtml, /aria-label="Delete staff/);
    assert.match(adminRosterHtml, /aria-label="Edit attendance for Suman Technician"/);

    // Manager outside window: banner visible & quick actions disabled
    const managerClosedRosterHtml = renderWithProviders(
      React.createElement(TodayRosterView, {
        roster: sampleRoster,
        isLoading: false,
        selectedDate: '2026-12-07',
        serverDate: '2026-12-07',
        isManager: true,
        isWithinWindow: false,
        isAdminOrSuperAdmin: false,
        isSuperAdmin: false,
        currentUserId: 'u-mgr',
        onQuickMark: () => {},
        onOpenEditModal: () => {},
        onOpenStaffHistory: () => {},
        onOpenPurgeModal: () => {},
      })
    );
    assert.match(managerClosedRosterHtml, /Attendance Window Closed:/);
    assert.match(managerClosedRosterHtml, /YOU/);
    assert.match(managerClosedRosterHtml, /disabled=""[^>]*aria-label="Edit attendance for Manish Manager"/);
  });

  await t.test('4. AttendanceHistoryView gates Edit, Delete Entry & Audit Trail strictly by role and supports Mobile cards', () => {
    const superAdminHistory = renderWithProviders(
      React.createElement(AttendanceHistoryView, {
        records: sampleHistory,
        auditLogs: sampleAuditLogs,
        staffList: sampleRoster,
        isLoading: false,
        isAdminOrSuperAdmin: true,
        isSuperAdmin: true,
        onOpenEditModal: () => {},
        onDeleteRecord: () => {},
        onRefresh: () => {},
      })
    );
    assert.match(superAdminHistory, /Audit Trail/);
    assert.match(superAdminHistory, /Edit attendance record for Suman Technician/);
    assert.match(superAdminHistory, /Delete attendance entry for Suman Technician/);
    assert.match(superAdminHistory, /md:hidden divide-y/);

    const adminHistory = renderWithProviders(
      React.createElement(AttendanceHistoryView, {
        records: sampleHistory,
        auditLogs: sampleAuditLogs,
        staffList: sampleRoster,
        isLoading: false,
        isAdminOrSuperAdmin: true,
        isSuperAdmin: false,
        onOpenEditModal: () => {},
        onDeleteRecord: () => {},
        onRefresh: () => {},
      })
    );
    assert.match(adminHistory, /Audit Trail/);
    assert.match(adminHistory, /Edit attendance record for Suman Technician/);
    assert.doesNotMatch(adminHistory, /Delete attendance entry/);

    const managerHistory = renderWithProviders(
      React.createElement(AttendanceHistoryView, {
        records: sampleHistory,
        auditLogs: sampleAuditLogs,
        staffList: sampleRoster,
        isLoading: false,
        isAdminOrSuperAdmin: false,
        isSuperAdmin: false,
        onOpenEditModal: () => {},
        onDeleteRecord: () => {},
        onRefresh: () => {},
      })
    );
    assert.doesNotMatch(managerHistory, /Audit Trail/);
    assert.doesNotMatch(managerHistory, /Edit attendance record/);
    assert.doesNotMatch(managerHistory, /Delete attendance entry/);
    assert.doesNotMatch(managerHistory, />Actions<\/th>/);
  });

  await t.test('5. MonthlyMatrixView & PersonalAttendanceView render Desktop/Mobile views for all staff roles', () => {
    const matrixHtml = renderWithProviders(
      React.createElement(MonthlyMatrixView, {
        report: sampleMonthlyReport,
        isLoading: false,
        selectedMonth: '2026-12',
        onMonthChange: () => {},
        onOpenStaffDetail: () => {},
      })
    );
    assert.match(matrixHtml, /hidden xl:block mts-table-scroll/);
    assert.match(matrixHtml, /xl:hidden grid grid-cols-1 md:grid-cols-2/);
    assert.match(matrixHtml, /Filter by performance standing/);
    assert.match(matrixHtml, /95%/);

    for (const staffRole of ['RECEPTIONIST', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN', 'TECHNICIAN', 'TECHNICAL_ASSISTANT', 'ACCOUNTANT']) {
      const personalHtml = renderWithProviders(
        React.createElement(PersonalAttendanceView, {
          userName: 'Staff User',
          userRole: staffRole,
          serverDate: '2026-12-07',
          serverTime: '10:12:00',
          todayRecord: { status: 'PRESENT', checkInTime: '10:01 AM', markedByName: 'Amit Sharma' },
          monthlyStats: { presentCount: 15, absentCount: 1, pendingCount: 0, attendanceRate: 94 },
          dailyLogs: samplePersonalLogs,
          selectedMonth: '2026-12',
          onMonthChange: () => {},
          isLoading: false,
        })
      );
      assert.match(personalHtml, /Today&#x27;s Verified Presence/);
      assert.match(personalHtml, /My Daily Attendance Log/);
      assert.match(personalHtml, /tabular-nums/);
    }
  });

  await t.test('6. Responsive Role-Aware Skeleton Loaders match layouts across breakpoints & reduced motion', () => {
    const statsSk = renderWithProviders(React.createElement(AttendanceStatsSkeleton));
    assert.match(statsSk, /role="status"/);
    assert.match(statsSk, /grid-cols-2 sm:grid-cols-3 lg:grid-cols-6/);

    const rosterSkSuper = renderWithProviders(
      React.createElement(AttendanceRosterTableSkeleton, {
        rows: 3,
        isCollapsed: true,
        isSuperAdmin: true,
        showQuickActions: true,
      })
    );
    assert.match(rosterSkSuper, /data-testid="attendance-roster-skeleton"/);
    assert.match(rosterSkSuper, /data-sidebar-collapsed="true"/);
    assert.match(rosterSkSuper, /hidden lg:block/);
    assert.match(rosterSkSuper, /hidden md:block lg:hidden/);
    assert.match(rosterSkSuper, /md:hidden/);

    const rosterSkExpanded = renderWithProviders(
      React.createElement(AttendanceRosterTableSkeleton, {
        rows: 3,
        isCollapsed: false,
        isSuperAdmin: false,
        showQuickActions: true,
      })
    );
    assert.match(rosterSkExpanded, /data-sidebar-collapsed="false"/);
    assert.match(rosterSkExpanded, /hidden xl:block/);
    assert.match(rosterSkExpanded, /hidden md:block xl:hidden/);

    const historySkManager = renderWithProviders(
      React.createElement(AttendanceHistoryTableSkeleton, {
        rows: 3,
        variant: 'records',
        isAdminOrSuperAdmin: false,
        isSuperAdmin: false,
      })
    );
    assert.match(historySkManager, /data-testid="attendance-history-skeleton"/);

    const auditSk = renderWithProviders(
      React.createElement(AttendanceHistoryTableSkeleton, { rows: 3, variant: 'audit' })
    );
    assert.match(auditSk, /data-testid="attendance-audit-skeleton"/);

    const matrixSk = renderWithProviders(React.createElement(MonthlyMatrixTableSkeleton, { rows: 3 }));
    assert.match(matrixSk, /data-testid="monthly-matrix-skeleton"/);
    assert.match(matrixSk, /w-\[126px\]/);

    const personalSk = renderWithProviders(React.createElement(PersonalAttendanceSkeleton));
    assert.match(personalSk, /data-testid="personal-attendance-skeleton"/);
  });

  await t.test('7. Zero forced horizontal min-width tables, zero window.confirm/alert, and safe bulk-mark/SWR behavior', () => {
    const files = [
      'src/pages/dashboard/Attendance.tsx',
      'src/components/attendance/AttendanceHeader.tsx',
      'src/components/attendance/AttendanceStats.tsx',
      'src/components/attendance/TodayRosterView.tsx',
      'src/components/attendance/AttendanceHistoryView.tsx',
      'src/components/attendance/MonthlyMatrixView.tsx',
      'src/components/attendance/PersonalAttendanceView.tsx',
      'src/components/attendance/AttendanceModals.tsx',
    ];

    for (const rel of files) {
      const src = readSrc(rel);
      assert.doesNotMatch(
        src,
        /min-w-\[(?:660|760|780|820|840|960)px\]|min-w-max/,
        `${rel} must not contain forced horizontal-scroll min-width tables or min-w-max wrappers`
      );
      assert.doesNotMatch(src, /window\.(?:confirm|alert|open)\(/, `${rel} must not call window.confirm/alert/open`);
    }

    const attendancePage = readSrc('src/pages/dashboard/Attendance.tsx');
    assert.match(attendancePage, /items,\s*\n\s*\}\)/, 'Bulk mark payload must use items array matching backend API');
    assert.match(attendancePage, /hasLoadedInitialRef/, 'Background refreshes must preserve loaded attendance data');
    assert.match(attendancePage, /DestructiveConfirmDialog/, 'Record deletion must use in-app confirmation modal');

    const baseSkeleton = readSrc('src/components/ui/skeleton.tsx');
    assert.match(baseSkeleton, /motion-reduce:animate-none/, 'Base Skeleton primitive respects prefers-reduced-motion');
  });
});
