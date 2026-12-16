import { Router, Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { getSlides, getSlideById } from '../services/slidesStorage';
import { filterPubliclyTrackableRepairs } from '../services/trackingExpiration';
import { createNotification } from '../services/notificationStorage';
import { sendEmail, sendEmailDetailed } from '../services/emailService';
import { getSystemThemeConfig, getSystemThemeConfigAsync } from '../services/systemThemeService';
import { computeRepairDashboardStats } from '../services/repairStatsService';
import { executePublicRepairTracking } from '../services/publicTrackingService';
import { normalizeDeviceBrand } from '../../../src/lib/deviceBrands';
import { serverCache, sendJsonWithEtag } from '../services/serverCache';
import { recordWebVital } from '../services/telemetryService';
import { isLocalSnapshotEnabled } from '../utils/localSnapshot';
import { getLeadershipPhotoOverrides } from '../services/leadershipPhotoStorage';
import fs from 'fs';

import path from 'path';
import crypto from 'crypto';

const router = Router();

// 0. Public Slides Endpoints (GET /api/public/slides, /api/public/home-slides)
const handlePublicSlides = async (req: Request, res: Response) => {
  try {
    const { value: slides, status: cacheStatus } = await serverCache.getOrSet(
      'public-slides:list',
      { namespace: 'public-slides', ttlMs: 30_000, staleTtlMs: 120_000 },
      async () => (await getSlides(true)) || []
    );
    return sendJsonWithEtag(req, res, slides, {
      cacheControl: 'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
      cacheStatus,
    });
  } catch (err: any) {
    console.error('[PUBLIC SLIDES EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to retrieve public slides.' });
  }
};

router.get('/slides', handlePublicSlides);
router.get('/home-slides', handlePublicSlides);

const handlePublicSlideById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined' || id === 'null') {
      return res.status(400).json({ error: 'Valid slide ID is required.' });
    }
    const { value: slide, status: cacheStatus } = await serverCache.getOrSet(
      `public-slides:id:${id}`,
      { namespace: 'public-slides', ttlMs: 30_000, staleTtlMs: 120_000 },
      () => getSlideById(id)
    );
    if (!slide) {
      return res.status(404).json({ error: `Slide with ID '${id}' not found.` });
    }
    return sendJsonWithEtag(req, res, slide, {
      cacheControl: 'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
      cacheStatus,
    });
  } catch (err: any) {
    console.error('[PUBLIC SLIDE BY ID EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to retrieve slide.' });
  }
};

router.get('/slides/:id', handlePublicSlideById);
router.get('/home-slides/:id', handlePublicSlideById);

// 1. GET & POST /api/public/track (or /api/track) - Secure Resilient Public Tracking
const handlePublicTrack = async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const result = await executePublicRepairTracking({
    method: req.method,
    query: req.query as Record<string, any>,
    body: req.body,
    headers: req.headers,
    clientIp: req.ip || req.socket?.remoteAddress,
    supabase: supabaseAdmin,
  });

  if (result.body?.repair?.deviceBrand) {
    result.body.repair.deviceBrand = normalizeDeviceBrand(result.body.repair.deviceBrand) || result.body.repair.deviceBrand;
  }

  if (result.headers) {
    for (const [key, value] of Object.entries(result.headers)) {
      res.setHeader(key, value);
    }
  }

  return res.status(result.statusCode).json(result.body);
};

router.get('/track', handlePublicTrack);
router.post('/track', handlePublicTrack);
router.get('/public/track', handlePublicTrack);
router.post('/public/track', handlePublicTrack);

// 1.5 Public Contact Inquiries (POST /api/contact, /api/public/contact)
interface InquiryRateRecord {
  timestamps: number[];
  lastHash?: string;
  lastSubmitTime?: number;
}
const inquiryRateMap = new Map<string, InquiryRateRecord>();
const INQUIRY_MAX_PER_WINDOW = 5;
const INQUIRY_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const INQUIRY_DUPLICATE_WINDOW_MS = 60 * 1000; // 60 seconds

function checkInquiryRateLimit(ip: string, phone: string, messageHash: string): { allowed: boolean; reason?: string; isDuplicate?: boolean } {
  const now = Date.now();
  const key = `${ip}_${phone}`;
  const record = inquiryRateMap.get(key) || { timestamps: [] };

  // Filter out timestamps older than window
  record.timestamps = record.timestamps.filter(ts => now - ts < INQUIRY_WINDOW_MS);

  // Check duplicate submission within 60 seconds
  if (record.lastHash === messageHash && record.lastSubmitTime && (now - record.lastSubmitTime < INQUIRY_DUPLICATE_WINDOW_MS)) {
    return { allowed: false, isDuplicate: true };
  }

  // Check frequency limit
  if (record.timestamps.length >= INQUIRY_MAX_PER_WINDOW) {
    return { 
      allowed: false, 
      reason: 'Too many inquiries submitted from your connection. Please contact our reception desk directly via phone (+977 9869276668) or WhatsApp.' 
    };
  }

  // Allow and record
  record.timestamps.push(now);
  record.lastHash = messageHash;
  record.lastSubmitTime = now;
  inquiryRateMap.set(key, record);
  return { allowed: true };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const INQUIRIES_FILE = path.join(process.cwd(), 'data', 'inquiries.json');

function saveInquiryRecord(inquiry: any) {
  if (!isLocalSnapshotEnabled()) {
    return;
  }
  try {
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    let list: any[] = [];
    if (fs.existsSync(INQUIRIES_FILE)) {
      try {
        list = JSON.parse(fs.readFileSync(INQUIRIES_FILE, 'utf8'));
      } catch {
        list = [];
      }
    }
    list.unshift(inquiry);
    if (list.length > 300) list = list.slice(0, 300);
    fs.writeFileSync(INQUIRIES_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.warn('[INQUIRY STORAGE WARN]', err);
  }
}

const handlePublicContact = async (req: Request, res: Response) => {
  try {
    const { name, phone, email, subject, message, botTrap, website, companyAddress } = req.body || {};

    // 1. Honeypot check for automated bots
    if (botTrap || website || companyAddress) {
      console.warn('[BOT DETECTED ON CONTACT FORM]');
      return res.status(400).json({ error: 'Invalid submission parameter.' });
    }

    // 2. Strict Input Validation
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (minimum 2 characters).' });
    }

    if (!phone || typeof phone !== 'string') {
      return res.status(400).json({ error: 'Please enter your contact phone number.' });
    }

    const cleanPhone = phone.trim().replace(/[^\d+-\s]/g, '').slice(0, 25);
    const digitsOnly = cleanPhone.replace(/\D/g, '');
    if (digitsOnly.length < 7 || digitsOnly.length > 15) {
      return res.status(400).json({ error: 'Please enter a valid phone number (at least 7 digits).' });
    }

    let cleanEmail = '';
    if (email && typeof email === 'string' && email.trim().length > 0) {
      cleanEmail = email.trim().slice(0, 100);
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        return res.status(400).json({ error: 'Please enter a valid email address format (or leave blank).' });
      }
    }

    if (!message || typeof message !== 'string' || message.trim().length < 10) {
      return res.status(400).json({ error: 'Please enter a message of at least 10 characters describing your device inquiry.' });
    }

    const cleanName = name.trim().slice(0, 100);
    const cleanSubject = typeof subject === 'string' && subject.trim().length > 0 ? subject.trim().slice(0, 150) : 'General Inquiry';
    const cleanMessage = message.trim().slice(0, 3000);

    // 3. Spam and Rate Limiting
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
    const messageHash = crypto.createHash('md5').update(`${cleanPhone}_${cleanSubject}_${cleanMessage}`).digest('hex');
    const rateCheck = checkInquiryRateLimit(clientIp, cleanPhone, messageHash);

    if (!rateCheck.allowed) {
      if (rateCheck.isDuplicate) {
        return res.json({
          success: true,
          message: 'Your inquiry has already been received. Our support team will get back to you shortly.',
          inquiry: {
            name: cleanName,
            phone: cleanPhone,
            email: cleanEmail,
            subject: cleanSubject,
            message: cleanMessage,
            submittedAt: new Date().toISOString()
          }
        });
      }
      return res.status(429).json({ error: rateCheck.reason || 'Too many submissions. Please wait before submitting again.' });
    }

    const inquiryId = `inq_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const submissionTime = new Date().toISOString();

    // 4. Log staff notification for reception / management
    try {
      await createNotification({
        title: `Web Inquiry: ${cleanSubject}`,
        message: `From ${cleanName} (${cleanPhone}${cleanEmail ? `, ${cleanEmail}` : ''}): "${cleanMessage.slice(0, 150)}${cleanMessage.length > 150 ? '...' : ''}"`,
        type: 'GENERAL',
        priority: 'NORMAL',
        targetRole: 'RECEPTIONIST',
        metadata: {
          inquiryId,
          customerName: cleanName,
          customerPhone: cleanPhone,
          customerEmail: cleanEmail,
          subject: cleanSubject,
          fullMessage: cleanMessage,
          source: 'CONTACT_PAGE',
          receivedAt: submissionTime
        }
      });
    } catch (notifErr) {
      console.warn('[CONTACT NOTIFICATION WARN]', notifErr);
    }

    // 5. Build and send email to official support desk
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@mobiletechnologystation.com.np';
    const safeEmailSubject = `[MTS Lab Inquiry] ${cleanSubject} - ${cleanName}`.replace(/[\r\n]+/g, ' ');
    const nepalTimestamp = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kathmandu' });

    const emailText = [
      `New Customer Inquiry — MTS Lab`,
      ``,
      `Customer Name: ${cleanName}`,
      `Phone: ${cleanPhone}`,
      `Email: ${cleanEmail || 'Not provided'}`,
      `Subject: ${cleanSubject}`,
      ``,
      `Message:`,
      `${cleanMessage}`,
      ``,
      `Submitted:`,
      `${nepalTimestamp} (Nepal Time)`
    ].join('\n');

    const emailHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff; color: #1e293b;">
        <div style="border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 20px;">
          <h2 style="margin: 0; font-size: 20px; color: #0f172a;">New Customer Inquiry — MTS Lab</h2>
          <p style="margin: 4px 0 0; font-size: 13px; color: #64748b;">Central Diagnostic & Screen Refurbishment Facility</p>
        </div>
        
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px;">
          <tr>
            <td style="padding: 8px 0; color: #64748b; width: 130px; font-weight: 600;">Customer Name:</td>
            <td style="padding: 8px 0; color: #0f172a; font-weight: bold;">${escapeHtml(cleanName)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Phone Number:</td>
            <td style="padding: 8px 0; color: #0f172a;"><a href="tel:${escapeHtml(cleanPhone)}" style="color: #059669; text-decoration: none; font-weight: bold;">${escapeHtml(cleanPhone)}</a></td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Email Address:</td>
            <td style="padding: 8px 0; color: #0f172a;">${cleanEmail ? `<a href="mailto:${escapeHtml(cleanEmail)}" style="color: #4f46e5; text-decoration: none;">${escapeHtml(cleanEmail)}</a>` : '<span style="color: #94a3b8;">Not provided</span>'}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Inquiry Subject:</td>
            <td style="padding: 8px 0; color: #0f172a; font-weight: 600;">${escapeHtml(cleanSubject)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Submitted Time:</td>
            <td style="padding: 8px 0; color: #64748b; font-size: 12px;">${nepalTimestamp} (Nepal Time)</td>
          </tr>
        </table>

        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 20px;">
          <h4 style="margin: 0 0 10px; font-size: 12px; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;">Customer Message</h4>
          <div style="font-size: 14px; line-height: 1.6; color: #1e293b; white-space: pre-wrap;">${escapeHtml(cleanMessage)}</div>
        </div>

        <div style="border-top: 1px solid #e2e8f0; padding-top: 14px; font-size: 12px; color: #94a3b8;">
          This customer inquiry was submitted through the official MTS Lab Contact Page at <a href="https://mobiletechnologystation.com.np" style="color: #64748b;">mobiletechnologystation.com.np</a>.
        </div>
      </div>
    `;

    // 6. Deliver email to support desk via configured provider
    const emailResult = await sendEmailDetailed({
      to: SUPPORT_EMAIL,
      subject: safeEmailSubject,
      text: emailText,
      html: emailHtml
    });

    // Save inquiry record locally
    saveInquiryRecord({
      id: inquiryId,
      name: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
      subject: cleanSubject,
      message: cleanMessage,
      submittedAt: submissionTime,
      emailStatus: emailResult.success ? 'sent' : 'failed',
      emailProvider: emailResult.provider,
      clientIp
    });

    if (!emailResult.success) {
      console.error('[PUBLIC CONTACT EMAIL FAILURE]', emailResult.error);
      return res.status(502).json({
        error: "We couldn't submit your inquiry right now. Please try again or contact us directly via WhatsApp or phone."
      });
    }

    return res.json({
      success: true,
      message: 'Your inquiry has been submitted successfully. Our support team will get back to you.',
      inquiry: {
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        subject: cleanSubject,
        message: cleanMessage,
        submittedAt: submissionTime
      }
    });
  } catch (err: any) {
    console.error('[PUBLIC CONTACT EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to submit inquiry. Please call our hotline directly.' });
  }
};

router.post('/contact', handlePublicContact);
router.post('/public/contact', handlePublicContact);

// 2. GET /api/manager/stats
router.get('/manager/stats', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'ACCOUNTANT', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN', 'TECHNICIAN', 'TECHNICAL_ASSISTANT', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const role = (req.user?.role || '').toUpperCase().replace(/\s+/g, '_');
    const isFinancialRole = ['SUPER_ADMIN', 'SUPERADMIN', 'ADMIN', 'MANAGER', 'ACCOUNTANT'].includes(role);
    const canSeeReceivables = isFinancialRole || role === 'RECEPTIONIST';

    const stats = await computeRepairDashboardStats({
      preset: (req.query.preset as any) || 'ALL',
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
      technicianId: req.query.technicianId ? String(req.query.technicianId) : undefined,
      branchId: req.query.branchId ? String(req.query.branchId) : undefined,
      userRole: req.user?.role,
      userId: req.user?.id
    });

    const m = isFinancialRole
      ? stats.metrics
      : {
          ...stats.metrics,
          totalRevenue: 0,
          estimatedTotalSum: 0,
          totalPaidSum: 0,
          pendingReceivables: canSeeReceivables ? stats.metrics.pendingReceivables : 0,
        };

    return res.json({
      totalRepairs: m.totalRecords,
      total: m.totalRecords,
      activeTotal: m.activeTotal,
      activeRepairs: m.activeTotal,
      pending: m.pending + m.received,
      pendingOnly: m.pending,
      received: m.received,
      assigned: m.assigned,
      inProgress: m.inProgress,
      repaired: m.repaired,
      ready: m.ready,
      readyForPickup: m.ready,
      repairedOrReady: m.repairedOrReady,
      delivered: m.delivered,
      completed: m.delivered,
      reproblem: m.reProblem,
      reProblem: m.reProblem,
      cannotRepair: m.cannotRepair,
      cancelled: m.cancelled,
      unassigned: m.unassigned,
      urgentCount: m.urgentPriorityCount,
      highCount: m.highPriorityCount,
      totalRevenue: m.totalRevenue,
      pendingReceivables: m.pendingReceivables,
      calendar: stats.calendar,
      metrics: m,
      system: m,
      userAssigned: stats.userAssigned,
      myBench: stats.userAssigned
    });
  } catch (err: any) {
    console.error('[MANAGER STATS ERROR]', err);
    return res.status(500).json({ error: 'Failed to compute manager stats.' });
  }
});

// 3. GET /api/manager/workload
router.get('/manager/workload', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER']), async (req: AuthRequest, res: Response) => {
  try {
    const { data: staff } = await supabaseAdmin
      .from('User')
      .select('id, name, role, department')
      .in('role', ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT'])
      .is('deletedAt', null);

    const { data: repairs } = await supabaseAdmin
      .from('Repair')
      .select('technicianId, status, priority')
      .not('status', 'in', '("COMPLETED","DELIVERED","CANCELLED")');

    const workloadMap: Record<string, { pendingCount: number; inProgressCount: number; repairedCount: number; readyCount: number; urgentCount: number; totalActive: number }> = {};

    (staff || []).forEach((s: any) => {
      workloadMap[s.id] = {
        pendingCount: 0,
        inProgressCount: 0,
        repairedCount: 0,
        readyCount: 0,
        urgentCount: 0,
        totalActive: 0
      };
    });

    (repairs || []).forEach((r: any) => {
      if (r.technicianId && workloadMap[r.technicianId]) {
        const item = workloadMap[r.technicianId];
        const s = (r.status || '').toUpperCase();
        item.totalActive++;

        if (['PENDING', 'RECEIVED'].includes(s)) item.pendingCount++;
        if (['IN_PROCESS', 'DIAGNOSING', 'TESTING', 'WAITING_FOR_PARTS', 'IN_PROGRESS'].includes(s)) item.inProgressCount++;
        if (s === 'REPAIRED') item.repairedCount++;
        if (s === 'READY_FOR_PICKUP') item.readyCount++;
        if (r.priority === 'URGENT') item.urgentCount++;
      }
    });

    const workload = (staff || []).map((s: any) => ({
      technician: {
        id: s.id,
        name: s.name,
        role: s.role,
        department: s.department
      },
      ...workloadMap[s.id]
    }));

    return res.json(workload);
  } catch (err: any) {
    console.error('[MANAGER WORKLOAD ERROR]', err);
    return res.status(500).json({ error: 'Failed to calculate technician workloads.' });
  }
});

// 4. GET /api/dashboard/stats
router.get('/dashboard/stats', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const role = (req.user?.role || '').toUpperCase().replace(/\s+/g, '_');
    const isFinancialRole = ['SUPER_ADMIN', 'SUPERADMIN', 'ADMIN', 'MANAGER', 'ACCOUNTANT'].includes(role);
    const isRestrictedNonOps = ['INVENTORY_MANAGER', 'USER', 'CUSTOMER'].includes(role);

    if (isRestrictedNonOps) {
      return res.json({
        activeRepairs: 0,
        completedRepairs: 0,
        totalRepairs: 0,
        totalCustomers: 0,
        totalStaff: 0,
        totalRevenue: 0,
        metrics: {
          totalRecords: 0,
          activeRepairs: 0,
          delivered: 0,
          totalRevenue: 0,
          pendingReceivables: 0,
          estimatedTotalSum: 0,
          totalPaidSum: 0,
        },
        userAssigned: null,
      });
    }

    const [stats, { count: totalCustomers }, { count: totalStaff }] = await Promise.all([
      computeRepairDashboardStats({
        preset: (req.query.preset as any) || 'ALL',
        startDate: req.query.startDate ? String(req.query.startDate) : undefined,
        endDate: req.query.endDate ? String(req.query.endDate) : undefined,
        userRole: req.user?.role,
        userId: req.user?.id
      }),
      supabaseAdmin.from('Customer').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('User').select('id', { count: 'exact', head: true }).is('deletedAt', null),
    ]);

    const safeMetrics = isFinancialRole
      ? stats.metrics
      : {
          ...stats.metrics,
          totalRevenue: 0,
          estimatedTotalSum: 0,
          totalPaidSum: 0,
          pendingReceivables: role === 'RECEPTIONIST' ? stats.metrics.pendingReceivables : 0,
        };

    return res.json({
      activeRepairs: safeMetrics.activeRepairs,
      completedRepairs: safeMetrics.delivered,
      totalRepairs: safeMetrics.totalRecords,
      totalCustomers: (role === 'TECHNICIAN' || role === 'TECHNICAL_ASSISTANT') ? 0 : (totalCustomers || 0),
      totalStaff: (role === 'TECHNICIAN' || role === 'TECHNICAL_ASSISTANT') ? 0 : (totalStaff || 0),
      totalRevenue: safeMetrics.totalRevenue,
      metrics: safeMetrics,
      userAssigned: stats.userAssigned
    });
  } catch (err: any) {
    console.error('[DASHBOARD STATS ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve dashboard overview.' });
  }
});

// GET /api/public/system-theme and /api/system-theme
const handleGetSystemTheme = async (req: Request, res: Response) => {
  try {
    const { value: themeConfig, status: cacheStatus } = await serverCache.getOrSet(
      'system-theme:config',
      { namespace: 'system-theme', ttlMs: 30_000, staleTtlMs: 120_000 },
      () => getSystemThemeConfigAsync()
    );
    return sendJsonWithEtag(req, res, themeConfig, {
      cacheControl: 'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
      cacheStatus,
    });
  } catch (err: any) {
    try {
      const fallback = getSystemThemeConfig();
      return res.json(fallback);
    } catch (_) {
      return res.status(500).json({ error: 'Failed to read system theme configuration.' });
    }
  }
};

router.get('/system-theme', handleGetSystemTheme);
router.get('/public/system-theme', handleGetSystemTheme);

// POST /api/public/vitals — Zero-PII Real-User Web Vitals Telemetry Ingestion
const vitalsRateMap = new Map<string, { count: number; resetAt: number }>();

const handlePostWebVitals = (req: Request, res: Response) => {
  try {
    const ip =
      ((req.headers['x-forwarded-for'] as string) || req.ip || 'unknown')
        .split(',')[0]
        .trim()
        .slice(0, 64);
    const now = Date.now();
    const bucket = vitalsRateMap.get(ip);
    if (!bucket || now > bucket.resetAt) {
      vitalsRateMap.set(ip, { count: 1, resetAt: now + 60_000 });
      if (vitalsRateMap.size > 2000) {
        for (const [k, v] of vitalsRateMap.entries()) {
          if (now > v.resetAt) vitalsRateMap.delete(k);
        }
      }
    } else if (bucket.count >= 60) {
      return res.status(429).json({ accepted: 0 });
    } else {
      bucket.count += 1;
    }

    const body = req.body;
    const rawList: unknown[] = Array.isArray(body?.metrics)
      ? body.metrics
      : body && typeof body === 'object'
        ? [body]
        : [];

    let accepted = 0;
    for (const item of rawList.slice(0, 12)) {
      if (item && typeof item === 'object' && recordWebVital(item as Record<string, unknown>)) {
        accepted += 1;
      }
    }
    return res.status(202).json({ accepted });
  } catch {
    return res.status(400).json({ accepted: 0 });
  }
};

router.post('/vitals', handlePostWebVitals);
router.post('/public/vitals', handlePostWebVitals);

// GET /api/public/leadership-photos and /api/leadership-photos
const handlePublicLeadershipPhotos = async (req: Request, res: Response) => {
  try {
    const { value: payload, status: cacheStatus } = await serverCache.getOrSet(
      'public-leadership-photos:map',
      { namespace: 'public-leadership-photos', ttlMs: 30_000, staleTtlMs: 120_000 },
      () => getLeadershipPhotoOverrides()
    );
    return sendJsonWithEtag(req, res, payload, {
      cacheControl: 'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
      cacheStatus,
    });
  } catch (err: any) {
    console.error('[PUBLIC LEADERSHIP PHOTOS ERROR]', err?.message || err);
    return res.status(500).json({ error: 'Failed to retrieve leadership photos.' });
  }
};

router.get('/leadership-photos', handlePublicLeadershipPhotos);
router.get('/public/leadership-photos', handlePublicLeadershipPhotos);

export default router;