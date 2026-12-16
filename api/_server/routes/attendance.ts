import { Router, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { logAuditFromRequest } from '../services/auditService';
import {
  getNepalBusinessTime,
  getAuthorizedStaffList,
  getAllAttendanceRecords,
  getAttendanceRecordById,
  getAttendanceRecordByUserAndDate,
  upsertAttendanceRecord,
  processPendingAttendanceRequest,
  bulkUpsertAttendance,
  deleteAttendanceRecord,
  purgeUserAttendance,
  getAttendanceAuditLogs,
  AttendanceRecord,
} from '../services/attendanceStorage';
import { createNotification } from '../services/notificationStorage';

const router = Router();

const ATTENDANCE_MANAGEMENT_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];
const ATTENDANCE_ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN'];
const ATTENDANCE_STAFF_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
  'ACCOUNTANT',
];

const ALLOWED_APPROVE_STATUSES = ['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT'] as const;
const ALLOWED_BULK_MARK_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY'] as const;
const VALID_ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'PENDING', 'REJECTED'] as const;

type ApproveAttendanceStatus = (typeof ALLOWED_APPROVE_STATUSES)[number];
type BulkMarkAttendanceStatus = (typeof ALLOWED_BULK_MARK_STATUSES)[number];
type ValidAttendanceStatus = (typeof VALID_ATTENDANCE_STATUSES)[number];

// ==========================================
// 1. GET /api/attendance/server-time
// Authoritative Asia/Kathmandu (NPT) Business Clock
// ==========================================
router.get('/server-time', (req, res) => {
  try {
    const time = getNepalBusinessTime();
    return res.json({
      serverTime: time.timeString,
      serverDate: time.dateString,
      timeString: time.timeString,
      dateString: time.dateString,
      hours: time.hours,
      minutes: time.minutes,
      seconds: time.seconds,
      totalMinutes: time.totalMinutes,
      isWithinWindow: time.isWithinWindow,
      secondsRemaining: time.secondsRemainingInWindow,
      secondsRemainingInWindow: time.secondsRemainingInWindow,
      secondsUntilOpen: time.secondsUntilWindowOpens,
      secondsUntilWindowOpens: time.secondsUntilWindowOpens,
      windowStart: time.windowStart,
      windowEnd: time.windowEnd,
      timezone: time.timezone,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve server business time.' });
  }
});

// ==========================================
// 2. GET /api/attendance/roster & /api/attendance/today
// Daily roster of active staff with today's status
// ==========================================
const handleGetRoster = async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) return res.status(401).json({ error: 'Unauthorized' });

    const isManagement = ATTENDANCE_MANAGEMENT_ROLES.includes(currentUser.role);
    const time = getNepalBusinessTime();
    const targetDate = (req.query.date as string) || time.dateString;
    const currentMonth = targetDate.slice(0, 7);

    // Fetch authorized staff list
    const staffList = await getAuthorizedStaffList();
    // Fetch all attendance records for target date
    const todayRecords = await getAllAttendanceRecords({ date: targetDate });
    // Fetch month records for calculating attendance rates
    const monthRecords = await getAllAttendanceRecords({ month: currentMonth });

    const recordMap = new Map<string, AttendanceRecord>();
    todayRecords.forEach((r) => recordMap.set(r.userId, r));

    // Calculate monthly rate per user
    const monthCounts = new Map<string, { present: number; total: number }>();
    monthRecords.forEach((r) => {
      const entry = monthCounts.get(r.userId) || { present: 0, total: 0 };
      entry.total += 1;
      if (r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'HALF_DAY') {
        entry.present += 1;
      }
      monthCounts.set(r.userId, entry);
    });

    const roster = staffList.map((user) => {
      const rec = recordMap.get(user.id);
      const mStats = monthCounts.get(user.id);
      const rate = mStats && mStats.total > 0 ? Math.round((mStats.present / mStats.total) * 100) : null;

      return {
        id: user.id,
        userId: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department || 'Repair Lab',
        phoneNumber: user.phoneNumber || null,
        profileImage: user.profileImage || null,
        avatarUrl: user.profileImage || null,
        date: targetDate,
        status: rec ? rec.status : 'NOT_MARKED',
        attendanceId: rec ? rec.id : null,
        checkInTime: rec ? rec.checkInTime : null,
        checkOutTime: rec ? rec.checkOutTime : null,
        notes: rec ? rec.notes : null,
        markedByName: rec ? rec.markedByName : null,
        markedByRole: rec ? rec.markedByRole : null,
        markedAt: rec ? rec.markedAt : null,
        monthlyAttendanceRate: rate,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          department: user.department || 'Repair Lab',
          avatarUrl: user.profileImage || null,
        },
        attendance: rec
          ? {
              id: rec.id,
              status: rec.status,
              checkInTime: rec.checkInTime || undefined,
              checkOutTime: rec.checkOutTime || undefined,
              markedByName: rec.markedByName || undefined,
              markedByRole: rec.markedByRole || undefined,
              markedAt: rec.markedAt || undefined,
              notes: rec.notes || undefined,
            }
          : undefined,
      };
    });

    // Summary counts derived accurately from the full active staff roster for targetDate
    const totalStaff = roster.length;
    const presentRecords = roster.filter((s) => s.status === 'PRESENT');
    const lateRecords = roster.filter((s) => s.status === 'LATE');
    const halfDayRecords = roster.filter((s) => s.status === 'HALF_DAY');
    const absentRecords = roster.filter((s) => s.status === 'ABSENT');
    const pendingRecords = roster.filter((s) => s.status === 'PENDING');
    const notMarkedRecords = roster.filter((s) => s.status === 'NOT_MARKED');

    const presentCount = presentRecords.length;
    const lateCount = lateRecords.length;
    const halfDayCount = halfDayRecords.length;
    const absentCount = absentRecords.length;
    const pendingCount = pendingRecords.length;
    const notMarkedCount = notMarkedRecords.length;
    const attendedCount = presentCount + lateCount + halfDayCount;
    const attendanceRate = totalStaff > 0 ? Math.round((attendedCount / totalStaff) * 100) : 0;

    const statsPayload = {
      totalStaff,
      presentCount,
      lateCount,
      halfDayCount,
      absentCount,
      pendingCount,
      notMarkedCount,
      markedCount: totalStaff - notMarkedCount,
      overallRate: attendanceRate,
      attendanceRate,
    };

    return res.json({
      success: true,
      date: targetDate,
      serverTime: time.timeString,
      serverDate: time.dateString,
      isWithinWindow: time.isWithinWindow,
      summary: statsPayload,
      stats: statsPayload,
      roster: isManagement ? roster : roster.filter((r) => r.id === currentUser.id),
    });
  } catch (err: any) {
    console.error('[ROSTER FETCH ERROR]', err);
    return res.status(500).json({ error: 'Failed to generate attendance roster.' });
  }
};

router.get('/roster', authenticate, authorize(ATTENDANCE_STAFF_ROLES), handleGetRoster);
router.get('/today', authenticate, authorize(ATTENDANCE_STAFF_ROLES), handleGetRoster);

// ==========================================
// 2.5 GET /api/attendance/pending-requests & /api/attendance/pending
// Pending attendance logs and regularization requests
// ==========================================
const handleGetPendingRequests = async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) return res.status(401).json({ error: 'Unauthorized' });

    const isManagement = ATTENDANCE_MANAGEMENT_ROLES.includes(currentUser.role);
    const [allRecords, staffList] = await Promise.all([
      getAllAttendanceRecords({ status: 'PENDING' }),
      getAuthorizedStaffList(),
    ]);

    const staffMap = new Map(staffList.map((s) => [s.id, s]));

    // Only count genuinely pending, actionable attendance records belonging to active staff.
    // Finalized legacy rows (PRESENT/LATE/ABSENT) that carried schema-default requestStatus='PENDING'
    // and orphaned/deleted user records must never inflate pending counts.
    let pendingList = allRecords.filter(
      (r) => r.status === 'PENDING' && staffMap.has(r.userId)
    );

    if (!isManagement) {
      pendingList = pendingList.filter((r) => r.userId === currentUser.id);
    }

    const enriched = pendingList.map((r) => {
      const user = staffMap.get(r.userId);
      return {
        ...r,
        userName: user?.name || r.markedByName || 'Staff Member',
        userEmail: user?.email || null,
        userRole: user?.role || null,
        userDepartment: user?.department || 'Repair Lab',
        userProfileImage: user?.profileImage || null,
      };
    });

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.json(enriched);
  } catch (err: any) {
    console.error('[PENDING ATTENDANCE REQUESTS ERROR]', err);
    return res.status(500).json({ error: 'Failed to fetch pending attendance requests.' });
  }
};

router.get('/pending-requests', authenticate, authorize(ATTENDANCE_STAFF_ROLES), handleGetPendingRequests);
router.get('/pending', authenticate, authorize(ATTENDANCE_STAFF_ROLES), handleGetPendingRequests);

// POST /api/attendance/pending-requests/:id/approve
router.post('/pending-requests/:id/approve', authenticate, authorize(ATTENDANCE_MANAGEMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = req.params;
    const { status = 'PRESENT', notes } = req.body || {};

    const normalizedStatus = typeof status === 'string' ? status.trim().toUpperCase() : '';
    if (!ALLOWED_APPROVE_STATUSES.includes(normalizedStatus as ApproveAttendanceStatus)) {
      return res.status(400).json({
        error: `Invalid attendance approval status. Allowed values: ${ALLOWED_APPROVE_STATUSES.join(', ')}.`,
        code: 'INVALID_ATTENDANCE_STATUS',
      });
    }

    if (notes !== undefined && notes !== null && typeof notes !== 'string') {
      return res.status(400).json({ error: 'Notes must be a valid string.', code: 'INVALID_INPUT' });
    }

    const existing = await getAttendanceRecordById(id);
    if (!existing || existing.isArchived) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    // Dual-control enforcement: users cannot approve their own attendance request
    if (existing.userId === currentUser.id) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
        resource: 'Attendance',
        resourceId: id,
        status: 'DENIED',
        details: {
          reason: 'Users cannot approve their own attendance request.',
          targetUserId: existing.userId,
        },
      }).catch(() => {});
      return res.status(403).json({
        error: 'You cannot approve your own attendance request. Another authorized manager or administrator must review it.',
        code: 'SELF_APPROVAL_PROHIBITED',
      });
    }

    // Manager NPT business window restriction (10:00 AM - 10:45 AM Asia/Kathmandu)
    const time = getNepalBusinessTime();
    if (currentUser.role === 'MANAGER' && !time.isWithinWindow) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
        resource: 'Attendance',
        resourceId: id,
        status: 'DENIED',
        details: {
          reason: 'Outside manager attendance approval window.',
          serverTime: time.timeString,
          window: '10:00 AM - 10:45 AM NPT',
        },
      }).catch(() => {});
      return res.status(403).json({
        error: `Manager can only approve attendance requests between 10:00 AM and 10:45 AM Nepal Time (Asia/Kathmandu). Current NPT time: ${time.timeString}`,
        code: 'OUTSIDE_ATTENDANCE_WINDOW',
        serverTime: time.timeString,
        window: '10:00 AM - 10:45 AM NPT',
      });
    }

    // Only PENDING requests can be approved
    if (existing.status !== 'PENDING') {
      return res.status(409).json({
        error: `Attendance request has already been processed (current status: ${existing.status}).`,
        code: 'ATTENDANCE_ALREADY_PROCESSED',
      });
    }

    const approvedStatus = normalizedStatus as ApproveAttendanceStatus;
    const resolution = await processPendingAttendanceRequest(
      {
        id,
        action: 'APPROVE',
        status: approvedStatus,
        notes: typeof notes === 'string' ? notes.trim() : notes,
      },
      {
        id: currentUser.id,
        name: currentUser.name || 'Administrator',
        role: currentUser.role || 'ADMIN',
      }
    );

    if (resolution.outcome === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    if (resolution.outcome === 'CONFLICT' || !resolution.record) {
      return res.status(409).json({
        error: 'Attendance request has already been processed by another concurrent action.',
        code: 'ATTENDANCE_ALREADY_PROCESSED',
      });
    }

    const updated = resolution.record;

    // Notify requesting staff member of approval
    try {
      await createNotification({
        userId: existing.userId,
        title: `Attendance Request Approved (${existing.date})`,
        message: `Your attendance request for ${existing.date} has been approved as ${approvedStatus} by ${currentUser.name || 'Management'}.`,
        type: 'ATTENDANCE_APPROVED',
        priority: 'NORMAL',
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderRole: currentUser.role,
        link: '/dashboard/attendance',
      });
    } catch (notifErr) {
      console.warn('[ATTENDANCE APPROVE NOTIF WARN]', notifErr);
    }

    await logAuditFromRequest(req, {
      action: 'ATTENDANCE_REQUEST_APPROVED',
      resource: 'Attendance',
      resourceId: updated.id,
      status: 'SUCCESS',
      details: {
        staffUserId: existing.userId,
        date: existing.date,
        approvedStatus,
        notes: updated.notes,
      },
      previousValue: { status: existing.status, requestStatus: existing.requestStatus },
      newValue: { status: updated.status, requestStatus: updated.requestStatus },
    });

    return res.json({ success: true, message: 'Attendance request approved.', record: updated });
  } catch (err: any) {
    console.error('[APPROVE ATTENDANCE ERROR]', err);
    return res.status(500).json({ error: 'Failed to approve attendance request.' });
  }
});

// POST /api/attendance/pending-requests/:id/reject
router.post('/pending-requests/:id/reject', authenticate, authorize(ATTENDANCE_MANAGEMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = req.params;
    const { reason } = req.body || {};

    if (reason !== undefined && reason !== null && typeof reason !== 'string') {
      return res.status(400).json({ error: 'Rejection reason must be a valid string.', code: 'INVALID_INPUT' });
    }

    const safeReason =
      typeof reason === 'string' && reason.trim().length > 0
        ? reason.trim()
        : 'Rejected by management';

    const existing = await getAttendanceRecordById(id);
    if (!existing || existing.isArchived) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    // Dual-control enforcement: users cannot reject their own attendance request
    if (existing.userId === currentUser.id) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
        resource: 'Attendance',
        resourceId: id,
        status: 'DENIED',
        details: {
          reason: 'Users cannot reject their own attendance request.',
          targetUserId: existing.userId,
        },
      }).catch(() => {});
      return res.status(403).json({
        error: 'You cannot reject your own attendance request. Another authorized manager or administrator must review it.',
        code: 'SELF_REJECTION_PROHIBITED',
      });
    }

    // Manager NPT business window restriction (10:00 AM - 10:45 AM Asia/Kathmandu)
    const time = getNepalBusinessTime();
    if (currentUser.role === 'MANAGER' && !time.isWithinWindow) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
        resource: 'Attendance',
        resourceId: id,
        status: 'DENIED',
        details: {
          reason: 'Outside manager attendance rejection window.',
          serverTime: time.timeString,
          window: '10:00 AM - 10:45 AM NPT',
        },
      }).catch(() => {});
      return res.status(403).json({
        error: `Manager can only reject attendance requests between 10:00 AM and 10:45 AM Nepal Time (Asia/Kathmandu). Current NPT time: ${time.timeString}`,
        code: 'OUTSIDE_ATTENDANCE_WINDOW',
        serverTime: time.timeString,
        window: '10:00 AM - 10:45 AM NPT',
      });
    }

    // Only PENDING requests can be rejected
    if (existing.status !== 'PENDING') {
      return res.status(409).json({
        error: `Attendance request has already been processed (current status: ${existing.status}).`,
        code: 'ATTENDANCE_ALREADY_PROCESSED',
      });
    }

    const resolution = await processPendingAttendanceRequest(
      {
        id,
        action: 'REJECT',
        status: 'REJECTED',
        rejectionReason: safeReason,
      },
      {
        id: currentUser.id,
        name: currentUser.name || 'Administrator',
        role: currentUser.role || 'ADMIN',
      }
    );

    if (resolution.outcome === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    if (resolution.outcome === 'CONFLICT' || !resolution.record) {
      return res.status(409).json({
        error: 'Attendance request has already been processed by another concurrent action.',
        code: 'ATTENDANCE_ALREADY_PROCESSED',
      });
    }

    const updated = resolution.record;

    // Notify requesting staff member of rejection
    try {
      await createNotification({
        userId: existing.userId,
        title: `Attendance Request Rejected (${existing.date})`,
        message: `Your attendance request for ${existing.date} was rejected by ${currentUser.name || 'Management'}. Reason: ${safeReason}`,
        type: 'ATTENDANCE_REJECTED',
        priority: 'NORMAL',
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderRole: currentUser.role,
        link: '/dashboard/attendance',
      });
    } catch (notifErr) {
      console.warn('[ATTENDANCE REJECT NOTIF WARN]', notifErr);
    }

    await logAuditFromRequest(req, {
      action: 'ATTENDANCE_REQUEST_REJECTED',
      resource: 'Attendance',
      resourceId: updated.id,
      status: 'SUCCESS',
      details: {
        staffUserId: existing.userId,
        date: existing.date,
        rejectionReason: safeReason,
      },
      previousValue: { status: existing.status, requestStatus: existing.requestStatus },
      newValue: { status: updated.status, requestStatus: updated.requestStatus },
    });

    return res.json({ success: true, message: 'Attendance request rejected.', record: updated });
  } catch (err: any) {
    console.error('[REJECT ATTENDANCE ERROR]', err);
    return res.status(500).json({ error: 'Failed to reject attendance request.' });
  }
});

// ==========================================
// 3. GET /api/attendance/monthly-report
// Comprehensive Monthly Report & Matrix
// ==========================================
router.get('/monthly-report', authenticate, authorize(ATTENDANCE_MANAGEMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const time = getNepalBusinessTime();
    const targetMonth = (req.query.month as string) || time.dateString.slice(0, 7);

    const [yearStr, monthStr] = targetMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const daysInMonth = new Date(year, month, 0).getDate();

    const staffList = await getAuthorizedStaffList();
    const records = await getAllAttendanceRecords({ month: targetMonth });

    // Group records by userId and date
    const userRecordsMap = new Map<string, Map<string, AttendanceRecord>>();
    records.forEach((r) => {
      let userMap = userRecordsMap.get(r.userId);
      if (!userMap) {
        userMap = new Map<string, AttendanceRecord>();
        userRecordsMap.set(r.userId, userMap);
      }
      userMap.set(r.date, r);
    });

    let totalStaffPresentSum = 0;
    let totalActiveStaffWithLogs = 0;

    const staffMetrics = staffList.map((staff) => {
      const userMap = userRecordsMap.get(staff.id) || new Map<string, AttendanceRecord>();
      let presentCount = 0;
      let absentCount = 0;
      let lateCount = 0;
      let halfDayCount = 0;
      let pendingCount = 0;
      let rejectedCount = 0;

      const dailyStatus: Record<string, string> = {};
      const logs: Array<{
        id: string;
        date: string;
        status: string;
        checkInTime?: string;
        notes?: string;
      }> = [];

      for (let day = 1; day <= daysInMonth; day++) {
        const dayStr = `${targetMonth}-${String(day).padStart(2, '0')}`;
        const rec = userMap.get(dayStr);
        if (rec) {
          dailyStatus[dayStr] = rec.status;
          logs.push({
            id: rec.id,
            date: rec.date,
            status: rec.status,
            checkInTime: rec.checkInTime || undefined,
            notes: rec.notes || undefined,
          });

          if (rec.status === 'PRESENT') presentCount++;
          else if (rec.status === 'ABSENT') absentCount++;
          else if (rec.status === 'LATE') {
            lateCount++;
            presentCount++;
          } else if (rec.status === 'HALF_DAY') {
            halfDayCount++;
            presentCount++;
          } else if (rec.status === 'PENDING') {
            pendingCount++;
          } else if (rec.status === 'REJECTED') {
            rejectedCount++;
          }
        } else {
          dailyStatus[dayStr] = 'NOT_MARKED';
        }
      }

      const totalMarked = presentCount + absentCount + pendingCount + rejectedCount;
      const rate = totalMarked > 0 ? Math.round((presentCount / totalMarked) * 100) : null;

      if (rate !== null) {
        totalStaffPresentSum += rate;
        totalActiveStaffWithLogs++;
      }

      let statusTag: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'NEEDS_ATTENTION' | 'NO_DATA' = 'NO_DATA';
      if (rate !== null) {
        if (rate >= 90) statusTag = 'EXCELLENT';
        else if (rate >= 75) statusTag = 'GOOD';
        else if (rate >= 60) statusTag = 'AVERAGE';
        else statusTag = 'NEEDS_ATTENTION';
      }

      const userObj = {
        id: staff.id,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        department: staff.department || 'Repair Lab',
        profileImage: staff.profileImage || undefined,
      };

      return {
        user: userObj,
        id: staff.id,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        department: staff.department || 'Repair Lab',
        profileImage: staff.profileImage || null,
        presentDays: presentCount,
        absentDays: absentCount,
        lateDays: lateCount,
        halfDays: halfDayCount,
        pendingDays: pendingCount,
        rejectedDays: rejectedCount,
        presentCount,
        absentCount,
        lateCount,
        halfDayCount,
        pendingCount,
        totalMarked,
        attendanceRate: rate,
        statusTag,
        dailyStatus,
        logs,
      };
    });

    const averageRate = totalActiveStaffWithLogs > 0 ? Math.round(totalStaffPresentSum / totalActiveStaffWithLogs) : 0;

    return res.json({
      success: true,
      month: targetMonth,
      daysInMonth,
      summary: {
        totalStaff: staffList.length,
        averageRate,
        totalLogs: records.length,
      },
      report: staffMetrics,
      staffMetrics,
    });
  } catch (err: any) {
    console.error('[MONTHLY REPORT ERROR]', err);
    return res.status(500).json({ error: 'Failed to generate monthly attendance report.' });
  }
});

// ==========================================
// 4. GET /api/attendance/staff/:userId/monthly
// Single staff member's detailed monthly view
// ==========================================
router.get('/staff/:userId/monthly', authenticate, authorize(ATTENDANCE_STAFF_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const currentUser = req.user;
    if (!currentUser) return res.status(401).json({ error: 'Unauthorized' });

    const isManagement = ATTENDANCE_MANAGEMENT_ROLES.includes(currentUser.role);
    if (!isManagement && currentUser.id !== userId) {
      return res.status(403).json({ error: 'You are only authorized to view your own attendance logs.' });
    }

    const time = getNepalBusinessTime();
    const targetMonth = (req.query.month as string) || time.dateString.slice(0, 7);

    const [yearStr, monthStr] = targetMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const daysInMonth = new Date(year, month, 0).getDate();

    const records = await getAllAttendanceRecords({ userId, month: targetMonth });
    const recordMap = new Map<string, AttendanceRecord>();
    records.forEach((r) => recordMap.set(r.date, r));

    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let halfDayCount = 0;
    let pendingCount = 0;

    const dailyLogs = [];
    const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${targetMonth}-${String(day).padStart(2, '0')}`;
      const rec = recordMap.get(dateStr);
      const dateObj = new Date(year, month - 1, day);
      const dayOfWeek = daysOfWeek[dateObj.getDay()];
      const isToday = dateStr === time.dateString;
      const isFuture = dateStr > time.dateString;

      if (rec) {
        if (rec.status === 'PRESENT') presentCount++;
        else if (rec.status === 'ABSENT') absentCount++;
        else if (rec.status === 'LATE') {
          lateCount++;
          presentCount++;
        } else if (rec.status === 'HALF_DAY') {
          halfDayCount++;
          presentCount++;
        } else if (rec.status === 'PENDING') {
          pendingCount++;
        }

        dailyLogs.push({
          date: dateStr,
          dayOfWeek,
          isToday,
          isFuture,
          status: rec.status,
          record: {
            id: rec.id,
            formattedCheckInTime: rec.checkInTime || '—',
            checkInTime: rec.checkInTime || null,
            checkOutTime: rec.checkOutTime || null,
            markedBy: rec.markedByName || 'System',
            markedByName: rec.markedByName || 'System',
            markedByRole: rec.markedByRole || 'ADMIN',
            notes: rec.notes || undefined,
            correctionReason: rec.correctionReason || undefined,
          },
        });
      } else {
        dailyLogs.push({
          date: dateStr,
          dayOfWeek,
          isToday,
          isFuture,
          status: isFuture ? 'FUTURE' : 'NOT_MARKED',
          record: undefined,
        });
      }
    }

    const totalMarked = presentCount + absentCount + pendingCount;
    const rate = totalMarked > 0 ? Math.round((presentCount / totalMarked) * 100) : null;

    return res.json({
      success: true,
      userId,
      month: targetMonth,
      stats: {
        presentCount,
        absentCount,
        lateCount,
        halfDayCount,
        pendingCount,
        totalMarked,
        attendanceRate: rate,
      },
      dailyLogs,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to fetch staff monthly logs.' });
  }
});

// ==========================================
// 5. POST /api/attendance/mark
// Core Attendance Marking Endpoint with Strict Time Window for Managers
// ==========================================
router.post('/mark', authenticate, authorize(ATTENDANCE_MANAGEMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) return res.status(401).json({ error: 'Unauthorized' });

    const {
      userId,
      date,
      status = 'PRESENT',
      notes,
      correctionReason,
      checkInTime,
      checkOutTime,
    } = req.body || {};

    const normalizedStatus = typeof status === 'string' ? status.trim().toUpperCase() : '';
    if (!VALID_ATTENDANCE_STATUSES.includes(normalizedStatus as ValidAttendanceStatus)) {
      return res.status(400).json({
        error: `Invalid attendance status. Allowed values: ${VALID_ATTENDANCE_STATUSES.join(', ')}.`,
        code: 'INVALID_ATTENDANCE_STATUS',
      });
    }

    const time = getNepalBusinessTime();
    const targetUserId = userId || currentUser.id;
    const targetDate = date || time.dateString;

    const isSuperAdmin = currentUser.role === 'SUPER_ADMIN';
    const isAdmin = currentUser.role === 'ADMIN';
    const isManager = currentUser.role === 'MANAGER';

    // RBAC & TIME WINDOW ENFORCEMENT
    // 1. Super Admin and Admin: 24/7 full authority for any staff member
    if (isSuperAdmin || isAdmin) {
      // Allowed anytime for any staff member (including themselves or other staff)
    } else if (isManager) {
      // 2. Manager: Cannot take their own attendance
      if (targetUserId === currentUser.id) {
        logAuditFromRequest(req, {
          action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
          resource: 'Attendance',
          status: 'DENIED',
          details: { reason: 'Managers cannot take their own attendance.', attemptedUserId: targetUserId },
        }).catch(() => {});
        return res.status(403).json({
          error: 'Managers cannot take their own attendance. Manager attendance must be verified and recorded by an Administrator or Super Administrator.',
          code: 'MANAGER_SELF_ATTENDANCE_PROHIBITED',
        });
      }

      // 2. Manager: Strictly restricted to 10:00 AM - 10:45 AM Nepal Time (Asia/Kathmandu)
      if (!time.isWithinWindow) {
        logAuditFromRequest(req, {
          action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
          resource: 'Attendance',
          status: 'DENIED',
          details: { reason: 'Outside manager attendance window.', serverTime: time.timeString, window: '10:00 AM - 10:45 AM NPT' },
        }).catch(() => {});
        return res.status(403).json({
          error: `Manager can only record staff attendance between 10:00 AM and 10:45 AM Nepal Time (Asia/Kathmandu). Current NPT time: ${time.timeString}`,
          code: 'OUTSIDE_ATTENDANCE_WINDOW',
          serverTime: time.timeString,
          window: '10:00 AM - 10:45 AM NPT',
        });
      }
    } else {
      // 3. Receptionist, Technician, Head Technician, and other Staff:
      // Strictly CANNOT take attendance for themselves or others.
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
        resource: 'Attendance',
        status: 'DENIED',
        details: { reason: 'Staff role cannot record attendance directly.', userRole: currentUser.role },
      }).catch(() => {});
      return res.status(403).json({
        error: 'Access denied: Staff members (Technicians, Receptionists, etc.) cannot record attendance. Attendance is recorded and verified authoritatively by Lab Management.',
        code: 'UNAUTHORIZED_ROLE',
      });
    }

    // Prevent bypassing pending-request dual control via /mark for one's own pending record
    const existingForDate = await getAttendanceRecordByUserAndDate(targetUserId, targetDate);
    if (existingForDate && existingForDate.status === 'PENDING' && existingForDate.userId === currentUser.id) {
      return res.status(403).json({
        error: 'You cannot approve or override your own pending attendance request.',
        code: 'SELF_APPROVAL_PROHIBITED',
      });
    }

    // Verify target user is in authorized staff list
    const staffList = await getAuthorizedStaffList();
    const targetUser = staffList.find((s) => s.id === targetUserId);
    if (!targetUser && !isSuperAdmin && !isAdmin) {
      return res.status(400).json({ error: 'Target employee is not an active staff member.' });
    }

    const saved = await upsertAttendanceRecord(
      {
        userId: targetUserId,
        date: targetDate,
        status: normalizedStatus as ValidAttendanceStatus,
        notes,
        correctionReason,
        checkInTime,
        checkOutTime,
        method: isSuperAdmin
          ? 'DIRECT_SUPER_ADMIN'
          : isAdmin
          ? 'DIRECT_ADMIN'
          : 'MANAGER_ATTENDANCE',
        requestStatus: 'DIRECT',
      },
      {
        id: currentUser.id,
        name: currentUser.name || 'Staff User',
        role: currentUser.role,
      }
    );

    await logAuditFromRequest(req, {
      action: 'ATTENDANCE_RECORDED',
      resource: 'Attendance',
      resourceId: saved.id,
      status: 'SUCCESS',
      details: {
        targetUserId,
        targetUserName: targetUser?.name || 'Staff Member',
        date: targetDate,
        status: saved.status,
        checkInTime,
        checkOutTime,
        notes,
      },
      newValue: {
        userId: targetUserId,
        date: targetDate,
        status: saved.status,
        checkInTime,
        checkOutTime,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Attendance marked as ${saved.status} for ${targetUser?.name || 'employee'}.`,
      record: saved,
    });
  } catch (err: any) {
    console.error('[MARK ATTENDANCE EXCEPTION]', err);
    return res.status(500).json({ error: err?.message || 'Failed to record attendance.' });
  }
});

// ==========================================
// 6. POST /api/attendance/bulk-mark
// Mark multiple staff attendance at once
// ==========================================
router.post('/bulk-mark', authenticate, authorize(ATTENDANCE_MANAGEMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) return res.status(401).json({ error: 'Unauthorized' });

    const isSuperAdmin = currentUser.role === 'SUPER_ADMIN';
    const isAdmin = currentUser.role === 'ADMIN';
    const isManager = currentUser.role === 'MANAGER';

    if (!isSuperAdmin && !isAdmin && !isManager) {
      return res.status(403).json({ error: 'Access denied: Insufficient permissions for bulk attendance.' });
    }

    const time = getNepalBusinessTime();

    // Time window restriction for Manager
    if (isManager && !time.isWithinWindow) {
      return res.status(403).json({
        error: `Manager can only record staff attendance between 10:00 AM and 10:45 AM (Asia/Kathmandu time). Current NPT time: ${time.timeString}`,
        code: 'OUTSIDE_ATTENDANCE_WINDOW',
      });
    }

    const { date, items } = req.body;
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'List of staff items is required for bulk marking.' });
    }

    const targetDate = date || time.dateString;
    // Managers cannot bulk mark themselves; filter out manager's own userId if present
    const validItems = isManager
      ? items.filter((item) => item.userId !== currentUser.id)
      : items;

    if (validItems.length === 0) {
      return res.status(400).json({ error: 'No eligible staff members to mark.' });
    }

    const formattedItems = validItems.map((item) => {
      const normalizedItemStatus = typeof item?.status === 'string'
        ? item.status.trim().toUpperCase()
        : 'PRESENT';
      if (!ALLOWED_BULK_MARK_STATUSES.includes(normalizedItemStatus as BulkMarkAttendanceStatus)) {
        throw new Error(`INVALID_BULK_STATUS:${normalizedItemStatus}`);
      }
      return {
        userId: item.userId,
        date: targetDate,
        status: normalizedItemStatus as BulkMarkAttendanceStatus,
        notes: item.notes,
      };
    });

    const results = await bulkUpsertAttendance(formattedItems, {
      id: currentUser.id,
      name: currentUser.name || 'Admin',
      role: currentUser.role,
    });

    return res.json({
      success: true,
      message: `Successfully processed attendance for ${results.length} staff members.`,
      records: results,
    });
  } catch (err: any) {
    if (typeof err?.message === 'string' && err.message.startsWith('INVALID_BULK_STATUS:')) {
      return res.status(400).json({
        error: `Invalid attendance status in bulk items. Allowed values: ${ALLOWED_BULK_MARK_STATUSES.join(', ')}.`,
        code: 'INVALID_ATTENDANCE_STATUS',
      });
    }
    console.error('[BULK MARK ERROR]', err);
    return res.status(500).json({ error: 'Failed to complete bulk attendance.' });
  }
});

// ==========================================
// 7. GET /api/attendance/my
// Personal Attendance Record for logged-in user
// ==========================================
router.get('/my', authenticate, authorize(ATTENDANCE_STAFF_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) return res.status(401).json({ error: 'Unauthorized' });

    const time = getNepalBusinessTime();
    const currentMonth = (req.query.month as string) || time.dateString.slice(0, 7);

    const allMyRecords = await getAllAttendanceRecords({ userId: currentUser.id });
    const todayRecord = allMyRecords.find((r) => r.date === time.dateString);
    const monthRecords = allMyRecords.filter((r) => r.date.startsWith(currentMonth));

    let presentDays = 0;
    let absentDays = 0;
    let lateDays = 0;

    monthRecords.forEach((r) => {
      if (r.status === 'PRESENT') presentDays++;
      else if (r.status === 'LATE') {
        lateDays++;
        presentDays++;
      } else if (r.status === 'HALF_DAY') presentDays++;
      else if (r.status === 'ABSENT') absentDays++;
    });

    const totalDays = monthRecords.length;
    const rate = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : null;

    return res.json({
      success: true,
      today: todayRecord || {
        status: 'NOT_MARKED',
        date: time.dateString,
        checkInTime: null,
      },
      stats: {
        month: currentMonth,
        presentDays,
        absentDays,
        lateDays,
        totalRecordedDays: totalDays,
        attendanceRate: rate,
      },
      history: allMyRecords.slice(0, 60),
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve personal attendance.' });
  }
});

// ==========================================
// 8. GET /api/attendance/history
// Filterable Attendance History
// ==========================================
router.get('/history', authenticate, authorize(ATTENDANCE_STAFF_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user;
    if (!currentUser) return res.status(401).json({ error: 'Unauthorized' });

    const isManagement = ATTENDANCE_MANAGEMENT_ROLES.includes(currentUser.role);
    const { date, month, userId, status, search } = req.query as Record<string, string>;

    const filterUserId = isManagement ? userId : currentUser.id;

    const records = await getAllAttendanceRecords({
      date,
      month,
      userId: filterUserId,
      status,
      search,
    });

    const staffList = await getAuthorizedStaffList();
    const userMap = new Map<string, any>();
    staffList.forEach((s) => userMap.set(s.id, s));

    const enriched = records.map((r) => {
      const user = userMap.get(r.userId);
      return {
        ...r,
        user: user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
              department: user.department,
              profileImage: user.profileImage,
            }
          : { id: r.userId, name: 'Staff Member', role: 'STAFF' },
      };
    });

    // Optional text search filter
    let finalRecords = enriched;
    if (search && search.trim()) {
      const s = search.toLowerCase();
      finalRecords = finalRecords.filter(
        (r) =>
          r.user?.name?.toLowerCase().includes(s) ||
          r.user?.email?.toLowerCase().includes(s) ||
          r.user?.role?.toLowerCase().includes(s) ||
          r.notes?.toLowerCase().includes(s) ||
          r.date?.includes(s)
      );
    }

    finalRecords.sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        new Date(b.markedAt).getTime() - new Date(a.markedAt).getTime() ||
        b.id.localeCompare(a.id)
    );

    return res.json({
      success: true,
      count: finalRecords.length,
      records: finalRecords,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve attendance history.' });
  }
});

// ==========================================
// 9. PATCH /api/attendance/:id
// Correct / Update Attendance Record
// ==========================================
router.patch('/:id', authenticate, authorize(ATTENDANCE_MANAGEMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user!;
    const { id } = req.params;
    const { status, notes, correctionReason, checkInTime, checkOutTime } = req.body || {};

    let normalizedPatchStatus: ValidAttendanceStatus | undefined;
    if (status !== undefined) {
      const upper = typeof status === 'string' ? status.trim().toUpperCase() : '';
      if (!VALID_ATTENDANCE_STATUSES.includes(upper as ValidAttendanceStatus)) {
        return res.status(400).json({
          error: `Invalid attendance status. Allowed values: ${VALID_ATTENDANCE_STATUSES.join(', ')}.`,
          code: 'INVALID_ATTENDANCE_STATUS',
        });
      }
      normalizedPatchStatus = upper as ValidAttendanceStatus;
    }

    const existing = await getAttendanceRecordById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    const time = getNepalBusinessTime();
    const isManager = currentUser.role === 'MANAGER';

    // Prevent bypassing pending-request dual control via PATCH for one's own pending record
    if (existing.status === 'PENDING' && existing.userId === currentUser.id) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
        resource: 'Attendance',
        resourceId: id,
        status: 'DENIED',
        details: { reason: 'Users cannot modify or approve their own pending attendance request.' },
      }).catch(() => {});
      return res.status(403).json({
        error: 'You cannot approve or modify your own pending attendance request.',
        code: 'SELF_APPROVAL_PROHIBITED',
      });
    }

    // Manager check: cannot update own attendance record
    if (isManager && existing.userId === currentUser.id) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
        resource: 'Attendance',
        resourceId: id,
        status: 'DENIED',
        details: { reason: 'Managers cannot modify their own attendance records.' },
      }).catch(() => {});
      return res.status(403).json({
        error: 'Managers cannot modify their own attendance records. Only an Administrator or Super Administrator can update Manager attendance.',
        code: 'MANAGER_SELF_UPDATE_PROHIBITED',
      });
    }

    // Manager time window check if modifying others' attendance
    if (isManager && !time.isWithinWindow) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_ATTEMPT',
        resource: 'Attendance',
        resourceId: id,
        status: 'DENIED',
        details: { reason: 'Outside manager attendance window for update.', serverTime: time.timeString },
      }).catch(() => {});
      return res.status(403).json({
        error: `Manager can only update attendance during 10:00 AM – 10:45 AM NPT. (Current NPT: ${time.timeString})`,
        code: 'OUTSIDE_ATTENDANCE_WINDOW',
      });
    }

    const updated = await upsertAttendanceRecord(
      {
        userId: existing.userId,
        date: existing.date,
        status: normalizedPatchStatus || existing.status,
        checkInTime: checkInTime !== undefined ? checkInTime : existing.checkInTime,
        checkOutTime: checkOutTime !== undefined ? checkOutTime : existing.checkOutTime,
        notes: notes !== undefined ? notes : existing.notes,
        correctionReason: correctionReason || 'Administrative correction',
      },
      {
        id: currentUser.id,
        name: currentUser.name || 'Admin',
        role: currentUser.role,
      }
    );

    await logAuditFromRequest(req, {
      action: 'ATTENDANCE_RECORD_UPDATED',
      resource: 'Attendance',
      resourceId: updated.id,
      status: 'SUCCESS',
      details: {
        staffUserId: existing.userId,
        date: existing.date,
        correctionReason: correctionReason || 'Administrative correction',
      },
      previousValue: {
        status: existing.status,
        checkInTime: existing.checkInTime,
        checkOutTime: existing.checkOutTime,
        notes: existing.notes,
      },
      newValue: {
        status: updated.status,
        checkInTime: updated.checkInTime,
        checkOutTime: updated.checkOutTime,
        notes: updated.notes,
      },
    });

    return res.json({
      success: true,
      message: 'Attendance record successfully updated.',
      record: updated,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update attendance record.' });
  }
});

// ==========================================
// 10. DELETE /api/attendance/:id
// Delete Single Attendance Record (Admin / Super Admin)
// ==========================================
router.delete('/:id', authenticate, authorize(ATTENDANCE_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user!;
    const { id } = req.params;

    const existing = await getAttendanceRecordById(id);

    const success = await deleteAttendanceRecord(id, {
      id: currentUser.id,
      name: currentUser.name || 'Admin',
      role: currentUser.role,
    });

    if (!success) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    await logAuditFromRequest(req, {
      action: 'ATTENDANCE_RECORD_DELETED',
      resource: 'Attendance',
      resourceId: id,
      status: 'SUCCESS',
      details: {
        staffUserId: existing?.userId,
        date: existing?.date,
        previousStatus: existing?.status,
      },
      previousValue: existing || undefined,
    });

    return res.json({
      success: true,
      message: 'Attendance record deleted successfully.',
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete attendance record.' });
  }
});

// ==========================================
// 11. GET /api/attendance/export
// Export Attendance Data to CSV
// ==========================================
router.get('/export', authenticate, authorize(ATTENDANCE_MANAGEMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { month } = req.query;
    const time = getNepalBusinessTime();
    const targetMonth = (month as string) || time.dateString.slice(0, 7);

    const records = await getAllAttendanceRecords({ month: targetMonth });
    const staffList = await getAuthorizedStaffList();
    const userMap = new Map<string, any>();
    staffList.forEach((u) => userMap.set(u.id, u));

    const rows = records.map((r) => {
      const u = userMap.get(r.userId) || {};
      return {
        Date: r.date,
        'Staff Name': u.name || 'Staff Member',
        Role: (u.role || 'TECHNICIAN').replace(/_/g, ' '),
        Department: u.department || 'Repair Lab',
        Status: r.status,
        'Check-In': r.checkInTime || '—',
        'Check-Out': r.checkOutTime || '—',
        'Marked By': r.markedByName || 'System',
        'Marked Role': r.markedByRole || '—',
        Notes: r.notes || '—',
        'Correction Reason': r.correctionReason || '—',
      };
    });

    return res.json({
      success: true,
      month: targetMonth,
      count: rows.length,
      rows,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to export attendance records.' });
  }
});

// ==========================================
// 12. GET /api/attendance/audit-logs
// Audit Logs for Attendance Changes
// ==========================================
router.get('/audit-logs', authenticate, authorize(ATTENDANCE_MANAGEMENT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const logs = await getAttendanceAuditLogs({ limit: 500 });
    return res.json({ success: true, auditLogs: logs, logs });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to fetch audit logs.' });
  }
});

// ==========================================
// 13. DELETE /api/attendance/staff/:userId
// Super Admin Only: Purge Staff Attendance Records
// ==========================================
router.delete('/staff/:userId', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = req.user!;
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).json({ error: 'Staff User ID is required.' });
    }

    if (userId === currentUser.id) {
      return res.status(400).json({ error: 'You cannot delete your own Super Admin attendance records.' });
    }

    const count = await purgeUserAttendance(userId, {
      id: currentUser.id,
      name: currentUser.name || 'Super Admin',
      role: currentUser.role,
    });

    await logAuditFromRequest(req, {
      action: 'ATTENDANCE_PURGED',
      resource: 'Attendance',
      resourceId: userId,
      status: 'SUCCESS',
      details: {
        staffUserId: userId,
        recordsDeleted: count,
      },
    });

    return res.json({
      success: true,
      message: `Permanently removed ${count} attendance records for this staff member.`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to purge staff attendance records.' });
  }
});

export default router;
