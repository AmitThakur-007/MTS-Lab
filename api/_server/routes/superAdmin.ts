import { Router, Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { broadcastServerChange } from '../services/realtimeSync';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin, supabasePublic } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { logAudit } from '../services/auditService';
import { sendEmail } from '../services/emailService';
import { getSystemThemeConfig, getSystemThemeConfigAsync, updateSystemThemeConfig, parseKathmanduTimestamp } from '../services/systemThemeService';
import { 
  deleteSingleLogRecord, 
  bulkDeleteLogRecords, 
  clearLogCategoryRecords, 
  assertSuperAdmin,
  AuthorizationError,
  NotFoundError,
  ValidationError 
} from '../services/logDeletionService';
import { getProtectedAuditEvidence } from '../services/protectedAuditStorage';
import { getPerformanceSummary } from '../services/telemetryService';
import { escapeHtml, sanitizePostgrestLikeTerm } from '../utils/securityHelpers';
import { hashOtpCode, legacyOtpHashIfTransitioning } from '../utils/otpHash';
import { deleteAuthSessionsByUserId } from '../services/sessionSecurity';
import {
  isCloudinaryConfigured,
  uploadToCloudinary,
  normalizeCloudinaryUrl,
} from '../services/cloudinaryService';
import { isLocalSnapshotEnabled } from '../utils/localSnapshot';
import {
  LEADERSHIP_TARGETS,
  saveLeadershipPhotoOverride,
} from '../services/leadershipPhotoStorage';
import { serverCache } from '../services/serverCache';

const router = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

// 1. GET /api/admin/audit-logs
router.get('/audit-logs', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { action, resource, userId, role, status, search, page = '1', limit = '15', startDate, endDate } = req.query;
    let pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(Math.max(1, parseInt(limit as string, 10) || 15), 100);
    const offset = (pageNum - 1) * limitNum;

    const buildAuditLogQuery = () => {
      let query = supabaseAdmin
        .from('AuditLog')
        .select('*, user:User(id, name, email, role)', { count: 'exact' });

      // Filter by specific user if provided
      if (userId && userId !== 'ALL') {
        query = query.eq('userId', String(userId));
      }

      // Filter by status (SUCCESS / FAILED)
      if (status && status !== 'ALL') {
        const stat = String(status).toUpperCase().trim();
        if (stat === 'FAILED') {
          query = query.in('status', ['FAILED', 'DENIED', 'BLOCKED', 'ERROR']);
        } else {
          query = query.eq('status', stat);
        }
      }

      // Filter by role (SUPER_ADMIN, ADMIN, MANAGER, etc.)
      if (role && role !== 'ALL') {
        const normalizedRole = String(role).toUpperCase().trim();
        if (normalizedRole === 'SUPER_ADMIN') {
          query = query.in('userRole', ['SUPER_ADMIN', 'SUPERADMIN']);
        } else if (normalizedRole === 'LEAD_TECHNICIAN') {
          query = query.in('userRole', ['LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'LEADTECHNICIAN']);
        } else {
          query = query.eq('userRole', normalizedRole);
        }
      }

      // Filter by action with alias & family expansion
      if (action && action !== 'ALL') {
        const act = String(action).toUpperCase().trim();
        if (act === 'LOGIN_SUCCESS') {
          query = query.in('action', ['LOGIN_SUCCESS', 'LOGIN', '2FA_VERIFIED', 'OTP_VERIFICATION_SUCCESS']);
        } else if (act === 'LOGIN_FAILED') {
          query = query.in('action', ['LOGIN_FAILED', 'FAILED_LOGIN', 'LOGIN_BLOCKED_DEVICE', 'LOGIN_DISABLED_ACCOUNT']);
        } else if (act === 'OTP_REQUESTED') {
          query = query.in('action', ['OTP_REQUESTED', '2FA_CHALLENGE']);
        } else if (act === 'OTP_VERIFICATION_SUCCESS') {
          query = query.in('action', ['OTP_VERIFICATION_SUCCESS', '2FA_VERIFIED', '2FA_ENABLED', 'LOGIN_2FA_SUCCESS']);
        } else if (act === 'OTP_VERIFICATION_FAILED') {
          query = query.in('action', ['OTP_VERIFICATION_FAILED', '2FA_FAILED']);
        } else if (act === 'PASSWORD_CHANGED') {
          query = query.in('action', ['PASSWORD_CHANGED', 'PASSWORD_UPDATED']);
        } else if (act === 'PASSWORD_RESET') {
          query = query.in('action', ['PASSWORD_RESET', 'PASSWORD_RESET_COMPLETED', 'PASSWORD_RESET_REQUESTED', 'PASSWORD_RESET_OTP_VERIFIED']);
        } else if (act === 'EMAIL_CHANGED') {
          query = query.in('action', ['EMAIL_CHANGED', 'STAFF_EMAIL_VERIFIED', 'EMAIL_VERIFIED_BY_SUPER_ADMIN']);
        } else if (act === 'USER_CREATED') {
          query = query.in('action', ['USER_CREATED', 'STAFF_CREATED', 'CREATE']);
        } else if (act === 'USER_UPDATED') {
          query = query.in('action', ['USER_UPDATED', 'STAFF_UPDATED', 'UPDATE', 'STAFF_ROLE_CHANGED', 'USER_ENABLED', 'USER_DISABLED']);
        } else if (act === 'USER_DELETED') {
          query = query.in('action', ['USER_DELETED', 'STAFF_DELETED', 'DELETE', 'DELETE_REPAIR', 'REPAIRS_DELETED']);
        } else if (act === 'ROLE_CHANGED') {
          query = query.in('action', ['ROLE_CHANGED', 'STAFF_ROLE_CHANGED']);
        } else if (act === 'REPAIR_CREATED') {
          query = query.in('action', ['REPAIR_CREATED', 'BATCH_REGISTER_REPAIRS']);
        } else if (act === 'REPAIR_STATUS_CHANGED') {
          query = query.in('action', ['REPAIR_STATUS_CHANGED', 'UPDATE_STATUS', 'ASSIGN_TECHNICIAN', 'REPAIR_PRIORITY_UPDATED', 'REPAIR_TRANSFERRED']);
        } else if (act === 'LOGOUT') {
          query = query.in('action', ['LOGOUT', 'LOGOUT_ALL_DEVICES']);
        } else {
          query = query.eq('action', act);
        }
      }

      // Filter by resource with case-insensitive / table matching
      if (resource && resource !== 'ALL') {
        const resVal = String(resource).toUpperCase().trim();
        if (resVal === 'USER') {
          query = query.or('resource.eq.USER,resource.eq.User,resource.ilike.%User%');
        } else if (resVal === 'REPAIR') {
          query = query.or('resource.eq.REPAIR,resource.eq.Repair,resource.ilike.%Repair%');
        } else if (resVal === 'CUSTOMER') {
          query = query.or('resource.eq.CUSTOMER,resource.eq.Customer,resource.ilike.%Customer%');
        } else if (resVal === 'INVENTORY') {
          query = query.or('resource.ilike.%Inventory%,resource.ilike.%INVENTORY%');
        } else if (resVal === 'AUTH') {
          query = query.or('resource.eq.AUTH,resource.eq.Auth,resource.ilike.%Auth%');
        } else if (resVal === 'PAYMENT') {
          query = query.or('resource.ilike.%Payment%,resource.ilike.%PAYMENT%');
        } else {
          const safeRes = sanitizePostgrestLikeTerm(resVal, 80);
          if (safeRes) {
            query = query.ilike('resource', `%${safeRes}%`);
          }
        }
      }

      // Search query across multiple fields
      if (search && String(search).trim()) {
        const s = sanitizePostgrestLikeTerm(search, 120);
        if (s) {
          query = query.or(`userName.ilike.%${s}%,userEmail.ilike.%${s}%,action.ilike.%${s}%,resource.ilike.%${s}%,ipAddress.ilike.%${s}%,details.ilike.%${s}%`);
        }
      }

      if (startDate) {
        const startIso = String(startDate).includes('T') ? String(startDate) : `${String(startDate)}T00:00:00.000Z`;
        query = query.gte('createdAt', startIso);
      }
      if (endDate) {
        const endIso = String(endDate).includes('T') ? String(endDate) : `${String(endDate)}T23:59:59.999Z`;
        query = query.lte('createdAt', endIso);
      }

      return query
        .order('createdAt', { ascending: false })
        .order('id', { ascending: false });
    };

    let { data: logs, count, error } = await buildAuditLogQuery()
      .range(offset, offset + limitNum - 1);

    if (error) {
      console.error('[AUDIT LOGS ERROR]', error);
      return res.status(500).json({ success: false, error: 'Failed to fetch audit logs from database.' });
    }

    const totalCount = count || 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / limitNum));
    if (totalCount > 0 && offset >= totalCount) {
      pageNum = totalPages;
      const safeOffset = (pageNum - 1) * limitNum;
      const clampedRes = await buildAuditLogQuery().range(safeOffset, safeOffset + limitNum - 1);
      if (clampedRes.error) {
        console.error('[AUDIT LOGS CLAMPED ERROR]', clampedRes.error);
        return res.status(500).json({ success: false, error: 'Failed to fetch audit logs from database.' });
      }
      logs = clampedRes.data || [];
    }

    const enrichedLogs = (logs || []).map((l: any) => ({
      ...l,
      userName: l.userName || l.user?.name || (l.userId ? 'Staff Member' : 'System'),
      userEmail: l.userEmail || l.user?.email || null,
      userRole: l.userRole || l.user?.role || null,
    }));

    return res.json({
      success: true,
      logs: enrichedLogs,
      total: totalCount,
      page: pageNum,
      limit: limitNum,
      totalPages,
    });
  } catch (err: any) {
    console.error('[AUDIT LOGS UNEXPECTED ERROR]', err);
    return res.status(500).json({ success: false, error: 'Failed to retrieve system audit logs.' });
  }
});

// 2. GET /api/admin/deletion-history (Enhanced with Protected Audit Trail)
router.get('/deletion-history', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { data: logs, error } = await supabaseAdmin
      .from('AuditLog')
      .select('*')
      .ilike('action', '%DELETE%')
      .order('createdAt', { ascending: false })
      .order('id', { ascending: false })
      .limit(500);

    const protectedEvidence = await getProtectedAuditEvidence(200);
    const mappedEvidence = protectedEvidence.map(p => ({
      id: p.id,
      action: p.action,
      resource: `ProtectedAuditEvidence [${p.targetCategory}]`,
      resourceId: p.targetIds?.slice(0, 3).join(', ') || null,
      status: 'SUCCESS',
      userName: p.actorName || 'Super Admin',
      userEmail: p.actorEmail || null,
      userRole: p.actorRole,
      userId: p.actorId,
      details: `${p.action}: ${p.targetCount} records permanently removed. Reason: ${p.reason}`,
      ipAddress: p.ipAddress,
      createdAt: p.timestamp,
      isProtectedEvidence: true,
    }));

    const combined = [...mappedEvidence, ...(logs || [])].sort(
      (a, b) =>
        (new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) ||
        String(b.id || '').localeCompare(String(a.id || ''))
    );

    return res.json(combined.slice(0, 500));
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve deletion records.' });
  }
});

// 2b. GET /api/admin/protected-audit-evidence — Strictly restricted to SUPER_ADMIN
router.get('/protected-audit-evidence', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const evidence = await getProtectedAuditEvidence(100);
    return res.json({ success: true, evidence, total: evidence.length });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to fetch protected audit evidence.' });
  }
});

// 2c. DELETE /api/admin/audit-logs/:id — Strictly restricted to SUPER_ADMIN
router.delete('/audit-logs/:id', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { reason, category } = req.body || {};

    const ipAddress = req.ip || (req.headers['x-forwarded-for'] as string) || null;
    const userAgent = (req.headers['user-agent'] as string) || null;

    const result = await deleteSingleLogRecord(id, req.user!, {
      ipAddress,
      userAgent,
      reason,
      category,
    });

    return res.json(result);
  } catch (err: any) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ error: 'Forbidden', message: err.message });
    }
    if (err instanceof NotFoundError) {
      return res.status(err.statusCode).json({ error: 'Not Found', message: err.message });
    }
    if (err instanceof ValidationError) {
      return res.status(err.statusCode).json({ error: 'Bad Request', message: err.message });
    }
    console.error('[SUPER ADMIN DELETE LOG ERROR]', err);
    return res.status(500).json({ error: 'Internal Server Error', message: 'Failed to delete audit log record.' });
  }
});

// 2d. POST /api/admin/audit-logs/bulk-delete — Strictly restricted to SUPER_ADMIN
router.post('/audit-logs/bulk-delete', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { ids, reason, category } = req.body || {};

    const ipAddress = req.ip || (req.headers['x-forwarded-for'] as string) || null;
    const userAgent = (req.headers['user-agent'] as string) || null;

    const result = await bulkDeleteLogRecords(ids, req.user!, {
      ipAddress,
      userAgent,
      reason,
      category,
    });

    return res.json(result);
  } catch (err: any) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ error: 'Forbidden', message: err.message });
    }
    if (err instanceof ValidationError) {
      return res.status(err.statusCode).json({ error: 'Bad Request', message: err.message });
    }
    console.error('[SUPER ADMIN BULK DELETE LOGS ERROR]', err);
    return res.status(500).json({ error: 'Internal Server Error', message: 'Failed to bulk-delete audit log records.' });
  }
});

// 2e. POST /api/admin/audit-logs/clear — Strictly restricted to SUPER_ADMIN
router.post('/audit-logs/clear', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { category, userId, startDate, endDate, confirmPhrase, reason } = req.body || {};

    const ipAddress = req.ip || (req.headers['x-forwarded-for'] as string) || null;
    const userAgent = (req.headers['user-agent'] as string) || null;

    const result = await clearLogCategoryRecords(
      {
        category,
        userId,
        startDate,
        endDate,
        confirmPhrase,
      },
      req.user!,
      {
        ipAddress,
        userAgent,
        reason,
      }
    );

    return res.json(result);
  } catch (err: any) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ error: 'Forbidden', message: err.message });
    }
    if (err instanceof ValidationError) {
      return res.status(err.statusCode).json({ error: 'Bad Request', message: err.message });
    }
    console.error('[SUPER ADMIN CLEAR LOGS ERROR]', err);
    return res.status(500).json({ error: 'Internal Server Error', message: 'Failed to clear log records.' });
  }
});

// 3. POST /api/admin/delete-data — Strictly restricted to SUPER_ADMIN
router.post('/delete-data', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { table, ids, reason } = req.body;
    if (!table || !ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Table name and target ID list are required.' });
    }

    if (table === 'AuditLog') {
      const ipAddress = req.ip || (req.headers['x-forwarded-for'] as string) || null;
      const userAgent = (req.headers['user-agent'] as string) || null;
      const result = await bulkDeleteLogRecords(ids, req.user!, {
        ipAddress,
        userAgent,
        reason,
        category: 'AuditLog',
      });
      return res.json(result);
    }

    const validTables = ['Repair', 'Customer', 'BatteryWarranty', 'InventoryItem', 'Attendance', 'RepairRelatedDamage', 'RepairPrice', 'Product', 'HomeSlide'];
    if (!validTables.includes(table)) {
      return res.status(400).json({ error: `Deletion not permitted on table ${table}.` });
    }

    const { error } = await supabaseAdmin.from(table).delete().in('id', ids);
    if (error) {
      console.error(`[SUPERADMIN BULK DELETE ERROR] table=${table}`, error);
      return res.status(500).json({ error: `Failed to delete from ${table}.` });
    }

    await logAudit({
      userId: req.user!.id,
      action: `SUPERADMIN_BULK_DELETE_${table.toUpperCase()}`,
      resource: table,
      details: { deletedCount: ids.length, ids, reason: reason || 'Administrative cleanup' },
    });

    for (const id of ids) {
      await broadcastServerChange(table, 'DELETE', id);
    }

    return res.json({ success: true, message: `Safely removed ${ids.length} records from ${table}.` });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to execute data deletion.' });
  }
});

// Interface for shared applet records
interface AppletShareItem {
  id: string;
  shareToken: string;
  title: string;
  appletName: string;
  description: string;
  visibility: string;
  permissions: string[];
  sharingTarget?: string | null;
  allowFork?: boolean;
  expiresAt?: string;
  createdById?: string;
  createdAt: string;
  url: string;
}

// In-process resilient memory store for applet shares
const memoryShareStore: AppletShareItem[] = [];

// 4. GET /api/share/history & GET /api/admin/share/history
router.get(['/history', '/share/history'], authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const listMap = new Map<string, any>();

    // 1. Add items from memory store
    for (const item of memoryShareStore) {
      listMap.set(item.shareToken || item.id, item);
    }

    // 2. Fetch from dedicated AppletShare table first (authoritative)
    try {
      const { data: shares } = await supabaseAdmin
        .from('AppletShare')
        .select('*')
        .order('createdAt', { ascending: false })
        .order('id', { ascending: false })
        .limit(200);

      if (Array.isArray(shares)) {
        for (const s of shares) {
          const payload = s.payload || {};
          const token = s.shareToken || payload.shareToken || s.id;
          if (!listMap.has(token)) {
            listMap.set(token, {
              id: s.id,
              appletName: s.title || s.appletName || 'MTS Lab System',
              title: s.title || s.appletName || 'MTS Lab System',
              description: s.description || '',
              visibility: s.visibility || payload.visibility || 'PUBLIC',
              permissions: s.permissionsJson || s.permissions || payload.permissions || ['READ'],
              shareToken: token,
              url: s.url || payload.url || `/share/${token}`,
              expiresAt: s.expiresAt || null,
              createdById: s.createdById || s.userId || payload.createdById || null,
              createdAt: s.createdAt,
            });
          }
        }
      }
    } catch (shareTableErr) {
      console.warn('[SHARE HISTORY DB FETCH WARN]', shareTableErr);
    }

    // 3. Pre-migration fallback: include any un-migrated historical AuditLog shares
    try {
      const { data: auditLogs } = await supabaseAdmin
        .from('AuditLog')
        .select('*')
        .eq('action', 'APPLET_SHARE')
        .order('createdAt', { ascending: false })
        .order('id', { ascending: false })
        .limit(200);

      if (Array.isArray(auditLogs)) {
        for (const log of auditLogs) {
          const d = typeof log.details === 'string'
            ? (() => { try { return JSON.parse(log.details); } catch { return {}; } })()
            : (log.details || {});
          const key = d.shareToken || d.id || log.resourceId || log.id;
          if (!listMap.has(key)) {
            listMap.set(key, {
              id: d.id || log.resourceId || log.id,
              appletName: d.appletName || d.title || 'MTS Lab System',
              title: d.title || d.appletName || 'MTS Lab System',
              description: d.description || '',
              visibility: d.visibility || 'PUBLIC',
              permissions: d.permissions || ['READ'],
              shareToken: d.shareToken || key,
              url: d.url || `/share/${d.shareToken || key}`,
              createdAt: d.createdAt || log.createdAt,
            });
          }
        }
      }
    } catch (auditErr) {
      console.warn('[SHARE HISTORY AUDIT FETCH WARN]', auditErr);
    }

    // Convert map to array sorted by createdAt desc
    const combined = Array.from(listMap.values()).sort(
      (a, b) =>
        (new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()) ||
        String(b.id || '').localeCompare(String(a.id || ''))
    );

    return res.json({ success: true, data: combined, items: combined });
  } catch (err: any) {
    return res.json({ success: true, data: [], items: [] });
  }
});

// 5. POST /api/share/applet & POST /api/share
router.post(['/applet', '/share/applet', '/'], authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { title, description, permissions, expiresAt, appletName, visibility, sharingTarget, allowFork } = req.body;
    const shareId = uuidv4();
    const shareToken = uuidv4().replace(/-/g, '');
    const cleanTitle = title || appletName || 'MTS Lab System';
    const cleanVisibility = visibility || 'PUBLIC';
    const cleanPermissions = permissions || (cleanVisibility === 'PUBLIC' ? ['READ'] : ['TEAM_READ']);
    const nowIso = new Date().toISOString();
    const expiryIso = expiresAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const shareUrl = `/share/${shareToken}`;

    const newShare: AppletShareItem = {
      id: shareId,
      shareToken,
      title: cleanTitle,
      appletName: cleanTitle,
      description: description || '',
      visibility: cleanVisibility,
      permissions: cleanPermissions,
      sharingTarget: sharingTarget || null,
      allowFork: allowFork !== undefined ? !!allowFork : true,
      expiresAt: expiryIso,
      createdById: req.user!.id,
      createdAt: nowIso,
      url: shareUrl,
    };

    // 1. Add to in-process memory store
    memoryShareStore.unshift(newShare);
    if (memoryShareStore.length > 200) {
      memoryShareStore.pop();
    }

    // 2. Authoritative insert into dedicated AppletShare table
    try {
      await supabaseAdmin.from('AppletShare').insert([{
        id: shareId,
        userId: req.user!.id,
        appletName: cleanTitle,
        title: cleanTitle,
        description: description || '',
        visibility: cleanVisibility,
        sharingTarget: sharingTarget || null,
        permissionsJson: cleanPermissions,
        shareToken,
        url: shareUrl,
        allowFork: newShare.allowFork,
        expiresAt: expiryIso,
        createdById: req.user!.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      }]);
    } catch (_) {
      // Fallback safely on pre-migration schema
    }

    // 3. Write informational audit log (protected from purge)
    try {
      await logAudit({
        userId: req.user!.id,
        action: 'APPLET_SHARE',
        resource: 'AppletShare',
        resourceId: shareId,
        details: newShare,
      });
    } catch (auditErr) {
      console.warn('[SHARE AUDIT LOG WARN]', auditErr);
    }

    return res.status(201).json({
      success: true,
      message: 'Applet shared successfully!',
      shareToken,
      url: shareUrl,
      data: newShare,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to create share link.', message: 'Failed to create share link.' });
  }
});

// Leadership target allowlist imported from leadershipPhotoStorage

// Strict file signature (magic bytes) validation for images
function validateImageSignature(buffer: Buffer): { valid: boolean; format?: string } {
  if (!buffer || buffer.length < 12) return { valid: false };

  // Reject files containing dangerous script tags / code in initial buffer (polyglot rejection)
  const headerSample = buffer.subarray(0, Math.min(buffer.length, 4096)).toString('utf8').toLowerCase();
  if (
    headerSample.includes('<script') ||
    headerSample.includes('<?php') ||
    headerSample.includes('<html') ||
    headerSample.includes('<!doctype') ||
    headerSample.includes('<svg') ||
    headerSample.includes('javascript:') ||
    headerSample.includes('onerror=') ||
    headerSample.includes('onload=')
  ) {
    return { valid: false };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, format: 'jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { valid: true, format: 'png' };
  }

  // WebP: 'RIFF' at 0..3 and 'WEBP' at 8..11
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { valid: true, format: 'webp' };
  }

  return { valid: false };
}

// 6. POST /api/admin/team/update-photo (Replaces leadership photo with strict RBAC and atomic write)
router.post(
  ['/team/update-photo', '/update-photo'],
  authenticate,
  authorize(['SUPER_ADMIN', 'ADMIN']),
  upload.single('file') as any,
  async (req: AuthRequest, res: Response) => {
    try {
      const rawTarget = (req.body.target || '').toString().toLowerCase().trim();
      const targetConfig = LEADERSHIP_TARGETS[rawTarget];

      // Prevent IDOR and Path Traversal: enforce strict target allowlist
      if (!targetConfig) {
        return res.status(400).json({
          error: 'Invalid leadership target. Permitted targets: CEO, Founder, Technical Head.',
        });
      }

      let fileBuffer: Buffer | null = null;
      if (req.file && req.file.buffer) {
        fileBuffer = req.file.buffer;
      } else if (req.body.base64) {
        const base64Data = req.body.base64.replace(/^data:image\/\w+;base64,/, '');
        fileBuffer = Buffer.from(base64Data, 'base64');
      }

      if (!fileBuffer || fileBuffer.length === 0) {
        return res.status(400).json({ error: 'No image file or base64 payload provided.' });
      }

      // Enforce 5MB limit
      const MAX_PHOTO_SIZE = 5 * 1024 * 1024;
      if (fileBuffer.length > MAX_PHOTO_SIZE) {
        return res.status(400).json({ error: 'File size exceeds 5MB limit for leadership photos.' });
      }

      // Enforce true binary image format validation (reject SVG, HTML, PHP, EXE, etc.)
      const signatureCheck = validateImageSignature(fileBuffer);
      if (!signatureCheck.valid) {
        return res.status(400).json({
          error: 'Invalid file format. Only authentic JPEG, PNG, and WebP images are permitted for leadership photos.',
        });
      }

      const filename = targetConfig.filename;
      const canonicalKey = targetConfig.canonicalKey;
      let publicUrl = '';
      let uploadedPublicId: string | null = null;
      let storageProvider: 'CLOUDINARY' | 'LOCAL_STORAGE' = 'LOCAL_STORAGE';

      if (isCloudinaryConfigured()) {
        const result = await uploadToCloudinary(fileBuffer, {
          folder: 'mts_lab/leadership',
          publicId: canonicalKey,
          overwrite: true,
          resourceType: 'image',
          tags: ['mts_lab', 'leadership', canonicalKey],
        });
        publicUrl = normalizeCloudinaryUrl(result.secure_url || result.url);
        uploadedPublicId = result.public_id || null;
        storageProvider = 'CLOUDINARY';
      } else {
        if (!isLocalSnapshotEnabled()) {
          return res.status(503).json({
            error:
              'Cloud media storage (Cloudinary) is not configured in this production environment. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
          });
        }

        const publicDir = path.join(process.cwd(), 'public', 'images', 'team');
        const publicFilePath = path.join(publicDir, filename);
        const tempFilename = `.${filename}.${Date.now()}-${uuidv4().substring(0, 8)}.tmp`;
        const tempFilePath = path.join(publicDir, tempFilename);

        try {
          if (!fs.existsSync(publicDir)) {
            fs.mkdirSync(publicDir, { recursive: true });
          }

          // Step 1: Write to temporary file first (preserves existing image if write fails)
          fs.writeFileSync(tempFilePath, fileBuffer);

          // Step 2: Verify written file integrity
          if (!fs.existsSync(tempFilePath) || fs.statSync(tempFilePath).size !== fileBuffer.length) {
            throw new Error('Verification of written temporary image failed.');
          }

          // Step 3: Atomically overwrite existing image
          fs.renameSync(tempFilePath, publicFilePath);
        } catch (writeErr: any) {
          if (fs.existsSync(tempFilePath)) {
            try { fs.unlinkSync(tempFilePath); } catch (_) {}
          }
          const code = writeErr?.code;
          console.error('[LEADERSHIP PHOTO STORAGE ERROR]', writeErr?.message || writeErr);
          if (code === 'EROFS' || code === 'EACCES' || code === 'EPERM') {
            return res.status(503).json({
              error: 'Server filesystem is read-only in this deployment. Configure persistent cloud media storage for runtime photo updates.',
            });
          }
          return res.status(500).json({ error: 'Failed to safely store the new leadership photo.' });
        }

        // Mirror to dist directory if production build exists
        const distRoot = path.join(process.cwd(), 'dist');
        if (fs.existsSync(distRoot)) {
          try {
            const distDir = path.join(distRoot, 'images', 'team');
            if (!fs.existsSync(distDir)) {
              fs.mkdirSync(distDir, { recursive: true });
            }
            const distFilePath = path.join(distDir, filename);
            const distTemp = path.join(distDir, tempFilename);
            fs.writeFileSync(distTemp, fileBuffer);
            fs.renameSync(distTemp, distFilePath);
          } catch (_) {}
        }

        // Mirror to src/assets/team backup if present
        const assetDir = path.join(process.cwd(), 'src', 'assets', 'team');
        if (fs.existsSync(assetDir)) {
          try {
            const assetFilePath = path.join(assetDir, filename);
            fs.writeFileSync(assetFilePath, fileBuffer);
          } catch (_) {}
        }

        publicUrl = `/images/team/${filename}?v=${Date.now()}`;
      }

      // Persist authoritative URL override across restarts / serverless invocations
      await saveLeadershipPhotoOverride({
        canonicalKey,
        url: publicUrl,
        publicId: uploadedPublicId,
        storageProvider,
        bytes: fileBuffer.length,
        format: signatureCheck.format || 'jpg',
        uploadedById: req.user?.id || null,
        uploadedByName: req.user?.name || req.user?.email || null,
      });

      serverCache.invalidateNamespace('public-leadership-photos');

      // Secure audit logging
      await logAudit({
        userId: req.user?.id || 'system',
        userEmail: req.user?.email || 'admin@mtslab.com',
        action: 'UPDATE_LEADERSHIP_PHOTO',
        resource: 'LeadershipTeam',
        resourceId: canonicalKey,
        details: {
          target: rawTarget,
          canonicalKey,
          role: targetConfig.roleLabel,
          filename,
          url: publicUrl,
          publicId: uploadedPublicId,
          storageProvider,
          size: fileBuffer.length,
          actorRole: req.user?.role,
          format: signatureCheck.format,
        },
      });

      // Realtime broadcast
      await broadcastServerChange('AppSetting', 'UPDATE', `team-photo-${canonicalKey}`);

      return res.json({
        success: true,
        message: `Successfully updated ${targetConfig.roleLabel} photo.`,
        url: publicUrl,
        storageProvider,
        target: canonicalKey,
      });
    } catch (err: any) {
      console.error('[UPDATE LEADERSHIP PHOTO ERROR]', err?.message || err);
      return res.status(500).json({ error: 'An unexpected error occurred while updating the leadership photo.' });
    }
  }
);

// 8. GET /api/admin/system-theme
router.get('/system-theme', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (_req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const config = await getSystemThemeConfigAsync();
    return res.json(config);
  } catch (err: any) {
    try {
      const fallback = getSystemThemeConfig();
      return res.json(fallback);
    } catch (_) {
      return res.status(500).json({ error: 'Failed to retrieve system theme settings.' });
    }
  }
});

// 9. POST /api/admin/system-theme — Strictly restricted to SUPER_ADMIN
router.post('/system-theme', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { 
      activeTheme, 
      festivalGreeting, 
      customMessage, 
      schedule,
      festivalModeEnabled, 
      activeFestival 
    } = req.body;

    const allowedThemes = [
      'light',
      'dark',
      'night',
      'neutral-default',
      'dashain',
      'tihar',
      'holi',
      'nepali-new-year',
      'christmas',
      'international-new-year',
      'chhath'
    ];

    if (activeTheme !== undefined && !allowedThemes.includes(activeTheme)) {
      return res.status(400).json({ 
        error: `Invalid theme '${activeTheme}'. Allowed themes: ${allowedThemes.join(', ')}.` 
      });
    }

    if (activeFestival !== undefined && !allowedThemes.includes(activeFestival)) {
      return res.status(400).json({ 
        error: `Invalid festival '${activeFestival}'. Allowed themes: ${allowedThemes.join(', ')}.` 
      });
    }

    // Schedule validation
    if (schedule && schedule.enabled) {
      if (schedule.themeId && !allowedThemes.includes(schedule.themeId)) {
        return res.status(400).json({ 
          error: `Invalid schedule theme '${schedule.themeId}'. Must be one of: ${allowedThemes.join(', ')}.` 
        });
      }
      if (!schedule.startDate || !schedule.endDate) {
        return res.status(400).json({ 
          error: 'Both startDate and endDate are required when festival scheduling is enabled.' 
        });
      }
      const startMs = parseKathmanduTimestamp(schedule.startDate);
      const endMs = parseKathmanduTimestamp(schedule.endDate);
      if (isNaN(startMs) || isNaN(endMs) || startMs >= endMs) {
        return res.status(400).json({ 
          error: 'Invalid schedule timeframe. Start date must be earlier than end date.' 
        });
      }
    }

    const updated = await updateSystemThemeConfig(
      {
        activeTheme: activeTheme || undefined,
        festivalGreeting: festivalGreeting !== undefined ? String(festivalGreeting).trim() : undefined,
        customMessage: customMessage !== undefined ? String(customMessage).trim() : undefined,
        schedule: schedule !== undefined ? schedule : undefined,
        festivalModeEnabled: typeof festivalModeEnabled === 'boolean' ? festivalModeEnabled : undefined,
        activeFestival: activeFestival || undefined,
      },
      {
        id: req.user?.id,
        name: req.user?.name,
        role: req.user?.role,
      }
    );

    serverCache.invalidateNamespace('system-theme');

    // Audit log with valid foreign key constraint
    const validUserId = (req.user?.id && typeof req.user.id === 'string' && req.user.id.length === 36)
      ? req.user.id
      : null;

    await logAudit({
      userId: validUserId,
      userEmail: req.user?.email || 'superadmin@mtslab.com',
      userName: req.user?.name || null,
      userRole: req.user?.role || null,
      action: 'SUPERADMIN_THEME_UPDATE',
      resource: 'SystemTheme',
      details: {
        activeTheme: updated.activeTheme,
        effectiveTheme: updated.effectiveTheme,
        festivalGreeting: updated.festivalGreeting,
        customMessage: updated.customMessage,
        isScheduledActive: updated.isScheduledActive,
        schedule: updated.schedule,
        updatedBy: updated.updatedBy,
        updatedByName: updated.updatedByName,
      },
    });

    const themeNameMap: Record<string, string> = {
      light: 'Light Mode',
      dark: 'Dark Mode',
      night: 'Night Mode',
      'neutral-default': 'Neutral Default',
      dashain: 'Dashain Festival',
      tihar: 'Tihar Festival',
      holi: 'Holi Festival',
      'nepali-new-year': 'Nepali New Year',
      christmas: 'Christmas Festival',
      'international-new-year': 'International New Year',
      chhath: 'Chhath Puja'
    };

    const label = themeNameMap[updated.effectiveTheme] || updated.effectiveTheme;

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      message: `Global theme '${label}' successfully applied across all staff workspaces & public pages!`,
      themeConfig: updated,
    });
  } catch (err: any) {
    console.error('[UPDATE SYSTEM THEME ERROR]', err);
    return res.status(500).json({ error: 'Failed to update system theme settings.' });
  }
});

// ============================================================================
// 10. Super Admin Two-Step Verified Email Change Flow
// ============================================================================
function maskSuperAdminEmail(email: string): string {
  const parts = String(email || '').split('@');
  if (parts.length !== 2) return email;
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

router.post('/change-email/request', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { currentPassword } = req.body || {};
    if (!currentPassword) {
      return res.status(400).json({ error: 'Current password is required.' });
    }

    const { data: user, error: userErr } = await supabaseAdmin
      .from('User')
      .select('*')
      .eq('id', req.user!.id)
      .is('deletedAt', null)
      .single();

    if (userErr || !user) {
      return res.status(404).json({ error: 'Super Admin account not found.' });
    }

    let passwordMatches = false;
    try {
      const { data: authData, error: authErr } = await supabasePublic.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
      if (!authErr && authData?.user) passwordMatches = true;
    } catch (_) {}

    if (!passwordMatches && user.password) {
      passwordMatches = await bcrypt.compare(currentPassword, user.password);
    }

    if (!passwordMatches) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const { data: issueRows, error: issueErr } = await supabaseAdmin.rpc('check_and_record_otp_issue', {
      p_user_id: user.id,
      p_purpose: 'SUPERADMIN_EMAIL_CHANGE_CURRENT',
      p_max_issues: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });
    if (issueErr) {
      console.error('[SUPERADMIN CHANGE EMAIL OTP LIMIT ERROR]', issueErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    const issueState = Array.isArray(issueRows) ? issueRows[0] : issueRows;
    if (!issueState?.allowed) {
      if (issueState?.retry_after_seconds) {
        res.setHeader('Retry-After', String(Math.max(1, Number(issueState.retry_after_seconds))));
      }
      return res.status(429).json({ error: 'Too many verification code requests. Please wait before trying again.' });
    }

    await supabaseAdmin
      .from('OTPVerification')
      .update({ isUsed: true })
      .eq('userId', user.id)
      .eq('purpose', 'SUPERADMIN_EMAIL_CHANGE_CURRENT')
      .eq('isUsed', false);

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashOtpCode(code, 'SUPERADMIN_EMAIL_CHANGE_CURRENT');
    const ticketId = uuidv4();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await supabaseAdmin.from('OTPVerification').insert([
      {
        id: ticketId,
        userId: user.id,
        email: user.email,
        codeHash,
        purpose: 'SUPERADMIN_EMAIL_CHANGE_CURRENT',
        expiresAt,
        isUsed: false,
        attempts: 0,
        createdAt: new Date().toISOString(),
      },
    ]);

    const sent = await sendEmail({
      to: user.email,
      subject: 'MTS Lab — Super Admin Email Change Verification (Step 1)',
      html: `
        <div style="font-family: sans-serif; max-width: 560px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #0f172a; margin-top: 0;">Verify Current Email Address</h2>
          <p>Hello <strong>${escapeHtml(user.name)}</strong>,</p>
          <p>Use this verification code to authorize Step 1 of your primary Super Admin email change:</p>
          <div style="background: #f8fafc; padding: 16px; text-align: center; border-radius: 8px; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #0f172a;">
            ${code}
          </div>
          <p style="color: #64748b; font-size: 13px; margin-top: 16px;">This code expires in 10 minutes.</p>
        </div>
      `,
    });

    if (!sent) {
      await supabaseAdmin.from('OTPVerification').update({ isUsed: true }).eq('id', ticketId);
      return res.status(502).json({ error: 'Failed to deliver verification code to your current email.' });
    }

    await logAudit({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userRole: user.role,
      action: 'OTP_REQUESTED',
      resource: 'User',
      resourceId: user.id,
      status: 'SUCCESS',
      details: { purpose: 'SUPERADMIN_EMAIL_CHANGE_CURRENT' },
    });

    return res.json({
      success: true,
      currentTicket: ticketId,
      emailMasked: maskSuperAdminEmail(user.email),
    });
  } catch (err: any) {
    console.error('[SUPERADMIN CHANGE EMAIL REQUEST ERROR]', err);
    return res.status(500).json({ error: 'Failed to initiate Super Admin email change.' });
  }
});

router.post('/change-email/verify-current', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { currentTicket, code, newEmail } = req.body || {};
    if (!currentTicket || !code || !newEmail) {
      return res.status(400).json({ error: 'Verification ticket, 6-digit code, and new email are required.' });
    }

    const cleanCode = String(code).trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ error: 'Please provide a valid 6-digit verification code.' });
    }
    const normalizedNewEmail = String(newEmail).trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedNewEmail)) {
      return res.status(400).json({ error: 'Please provide a valid new email address.' });
    }

    // Check email uniqueness before consuming Step 1 ticket
    const { data: existingWithNew } = await supabaseAdmin
      .from('User')
      .select('id')
      .ilike('email', normalizedNewEmail)
      .neq('id', req.user!.id)
      .is('deletedAt', null)
      .limit(1);

    if (existingWithNew && existingWithNew.length > 0) {
      return res.status(409).json({ error: 'Another staff account already uses this email address.' });
    }

    const inputHash = hashOtpCode(cleanCode, 'SUPERADMIN_EMAIL_CHANGE_CURRENT');
    const legacyHash = legacyOtpHashIfTransitioning(cleanCode);
    const { data: verifyRows, error: verifyErr } = await supabaseAdmin.rpc('verify_and_consume_otp', {
      p_otp_id: String(currentTicket).trim(),
      p_purpose: 'SUPERADMIN_EMAIL_CHANGE_CURRENT',
      p_user_id: req.user!.id,
      p_expected_hash: inputHash,
      p_legacy_hash: legacyHash,
      p_max_attempts: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });
    if (verifyErr) {
      console.error('[SUPERADMIN VERIFY CURRENT OTP RPC ERROR]', verifyErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    const vResult = Array.isArray(verifyRows) ? verifyRows[0] : verifyRows;
    const outcome = vResult?.outcome;
    if (!vResult || outcome === 'NOT_FOUND' || outcome === 'ALREADY_USED') {
      return res.status(400).json({ error: 'Invalid or already used verification session.' });
    }
    if (outcome === 'EXPIRED') {
      return res.status(400).json({ error: 'Verification code has expired.' });
    }
    if (outcome === 'USER_LIMIT_EXCEEDED' || outcome === 'MAX_ATTEMPTS') {
      if (vResult.retry_after_seconds) {
        res.setHeader('Retry-After', String(Math.max(1, Number(vResult.retry_after_seconds))));
      }
      return res.status(429).json({ error: 'Too many failed verification attempts. Please request a new code later.' });
    }
    if (outcome !== 'OK') {
      return res.status(400).json({ error: 'Incorrect verification code for current email.' });
    }

    const { data: issueNewRows, error: issueNewErr } = await supabaseAdmin.rpc('check_and_record_otp_issue', {
      p_user_id: req.user!.id,
      p_purpose: 'SUPERADMIN_EMAIL_CHANGE_NEW',
      p_max_issues: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });
    if (issueNewErr) {
      console.error('[SUPERADMIN NEW EMAIL OTP LIMIT ERROR]', issueNewErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    const issueNewState = Array.isArray(issueNewRows) ? issueNewRows[0] : issueNewRows;
    if (!issueNewState?.allowed) {
      if (issueNewState?.retry_after_seconds) {
        res.setHeader('Retry-After', String(Math.max(1, Number(issueNewState.retry_after_seconds))));
      }
      return res.status(429).json({ error: 'Too many confirmation code requests. Please wait before trying again.' });
    }

    await supabaseAdmin
      .from('OTPVerification')
      .update({ isUsed: true })
      .eq('userId', req.user!.id)
      .eq('purpose', 'SUPERADMIN_EMAIL_CHANGE_NEW')
      .eq('isUsed', false);

    const newCode = crypto.randomInt(100000, 1000000).toString();
    const newCodeHash = hashOtpCode(newCode, 'SUPERADMIN_EMAIL_CHANGE_NEW');
    const newTicket = uuidv4();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await supabaseAdmin
      .from('User')
      .update({
        emailChangePending: normalizedNewEmail,
        emailChangeCodeHash: newCodeHash,
        emailChangeExpiresAt: expiresAt,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', req.user!.id);

    await supabaseAdmin.from('OTPVerification').insert([
      {
        id: newTicket,
        userId: req.user!.id,
        email: normalizedNewEmail,
        codeHash: newCodeHash,
        purpose: 'SUPERADMIN_EMAIL_CHANGE_NEW',
        expiresAt,
        isUsed: false,
        attempts: 0,
        createdAt: new Date().toISOString(),
      },
    ]);

    const sent = await sendEmail({
      to: normalizedNewEmail,
      subject: 'MTS Lab — Confirm New Super Admin Email Address (Step 2)',
      html: `
        <div style="font-family: sans-serif; max-width: 560px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #0f172a; margin-top: 0;">Confirm New Email Address</h2>
          <p>Use this confirmation code to finalize changing your primary Super Admin email to <strong>${escapeHtml(normalizedNewEmail)}</strong>:</p>
          <div style="background: #f8fafc; padding: 16px; text-align: center; border-radius: 8px; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #059669;">
            ${newCode}
          </div>
          <p style="color: #64748b; font-size: 13px; margin-top: 16px;">This code expires in 10 minutes.</p>
        </div>
      `,
    });

    if (!sent) {
      await supabaseAdmin.from('OTPVerification').update({ isUsed: true }).eq('id', newTicket);
      return res.status(502).json({ error: 'Failed to send confirmation code to the new email address.' });
    }

    return res.json({
      success: true,
      newEmailTicket: newTicket,
      newEmail: normalizedNewEmail,
    });
  } catch (err: any) {
    console.error('[SUPERADMIN VERIFY CURRENT EMAIL ERROR]', err);
    return res.status(500).json({ error: 'Failed to verify current email code.' });
  }
});

router.post('/change-email/confirm', authenticate, authorize(['SUPER_ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { newEmailTicket, code } = req.body || {};
    if (!newEmailTicket || !code) {
      return res.status(400).json({ error: 'Confirmation ticket and 6-digit code are required.' });
    }

    const cleanCode = String(code).trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ error: 'Please provide a valid 6-digit confirmation code.' });
    }

    const inputHash = hashOtpCode(cleanCode, 'SUPERADMIN_EMAIL_CHANGE_NEW');
    const legacyHash = legacyOtpHashIfTransitioning(cleanCode);
    const { data: verifyRows, error: verifyErr } = await supabaseAdmin.rpc('verify_and_consume_otp', {
      p_otp_id: String(newEmailTicket).trim(),
      p_purpose: 'SUPERADMIN_EMAIL_CHANGE_NEW',
      p_user_id: req.user!.id,
      p_expected_hash: inputHash,
      p_legacy_hash: legacyHash,
      p_max_attempts: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });
    if (verifyErr) {
      console.error('[SUPERADMIN CONFIRM OTP RPC ERROR]', verifyErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    const vResult = Array.isArray(verifyRows) ? verifyRows[0] : verifyRows;
    const outcome = vResult?.outcome;
    if (!vResult || outcome === 'NOT_FOUND' || outcome === 'ALREADY_USED') {
      return res.status(400).json({ error: 'Invalid or expired confirmation session.' });
    }
    if (outcome === 'EXPIRED') {
      return res.status(400).json({ error: 'Confirmation code has expired.' });
    }
    if (outcome === 'USER_LIMIT_EXCEEDED' || outcome === 'MAX_ATTEMPTS') {
      if (vResult.retry_after_seconds) {
        res.setHeader('Retry-After', String(Math.max(1, Number(vResult.retry_after_seconds))));
      }
      return res.status(429).json({ error: 'Too many failed confirmation attempts. Please request a new code later.' });
    }
    if (outcome !== 'OK') {
      return res.status(400).json({ error: 'Incorrect confirmation code for new email.' });
    }

    const { data: user } = await supabaseAdmin
      .from('User')
      .select('*')
      .eq('id', req.user!.id)
      .single();

    if (!user) {
      return res.status(404).json({ error: 'Super Admin account not found.' });
    }

    const nextEmail = String(user.emailChangePending || vResult.email || '').trim().toLowerCase();
    if (!nextEmail) {
      return res.status(400).json({ error: 'No pending email change found.' });
    }

    const { error: updateErr } = await supabaseAdmin
      .from('User')
      .update({
        email: nextEmail,
        emailVerified: true,
        emailChangePending: null,
        emailChangeCodeHash: null,
        emailChangeExpiresAt: null,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', user.id);

    if (updateErr) {
      return res.status(500).json({ error: 'Failed to update primary email.' });
    }

    if (user.supabaseUid) {
      try {
        await supabaseAdmin.auth.admin.updateUserById(user.supabaseUid, {
          email: nextEmail,
          email_confirm: true,
        });
      } catch (_) {}
    }

    try {
      await deleteAuthSessionsByUserId(user.id);
    } catch (_) {}

    await logAudit({
      userId: user.id,
      userEmail: nextEmail,
      userName: user.name,
      userRole: user.role,
      action: 'EMAIL_CHANGED',
      resource: 'User',
      resourceId: user.id,
      status: 'SUCCESS',
      details: { previousEmail: user.email, newEmail: nextEmail },
      previousValue: { email: user.email },
      newValue: { email: nextEmail },
    });

    await broadcastServerChange('User', 'UPDATE', user.id, { id: user.id, email: nextEmail });

    return res.json({
      success: true,
      email: nextEmail,
      message: 'Super Admin primary email updated! Please sign in with your new email.',
    });
  } catch (err: any) {
    console.error('[SUPERADMIN CONFIRM EMAIL ERROR]', err);
    return res.status(500).json({ error: 'Failed to finalize email change.' });
  }
});

// 11. GET /api/admin/performance — Real-time Server Latency, Cache & Web Vitals Telemetry
router.get('/performance', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), (_req: AuthRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      ...getPerformanceSummary(),
    });
  } catch (err: any) {
    console.error('[ADMIN PERFORMANCE TELEMETRY ERROR]', err?.message || err);
    return res.status(500).json({ error: 'Failed to retrieve performance telemetry.' });
  }
});

export default router;

