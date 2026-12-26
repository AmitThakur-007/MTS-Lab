import { Router, Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import {
  uploadToCloudinary,
  uploadBase64ToCloudinary,
  uploadPdfToCloudinary,
  deleteFromCloudinary,
  pingCloudinary,
  testCloudinaryUpload,
  extractPublicIdFromUrl,
  isCloudinaryConfigured,
  normalizeCloudinaryUrl,
} from '../services/cloudinaryService';
import { supabaseAdmin } from '../config/supabase';
import { logAuditFromRequest } from '../services/auditService';
import { validateSafeUploadedBuffer } from '../utils/securityHelpers';
import { isLocalSnapshotEnabled } from '../utils/localSnapshot';

const router = Router();

const UPLOAD_STAFF_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'INVENTORY_MANAGER',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
  'ACCOUNTANT',
];
const UPLOAD_ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];
const UPLOAD_DOC_READ_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'ACCOUNTANT'];

// Allowed MIME types (SVG strictly prohibited to prevent stored XSS)
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

const ALLOWED_PDF_ONLY = new Set(['application/pdf']);

const ALLOWED_FOLDERS = new Set([
  'mts_lab',
  'mts_lab/service-slips',
  'mts_lab/battery-warranties',
  'mts_lab/repairs',
  'mts_lab/inventory',
  'mts_lab/slides',
  'mts_lab/profiles',
  'mts_lab/products',
  'mts_lab/documents',
  'mts_lab/test',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB
  fileFilter: (_req, file, cb) => {
    const normalized = String(file.mimetype || '').toLowerCase().trim();
    if (ALLOWED_MIME_TYPES.has(normalized) || normalized === 'image/jpg') {
      cb(null, true);
    } else {
      cb(new Error('File type is not permitted. Only verified JPEG, PNG, WebP, GIF, and PDF files are allowed.'));
    }
  },
});

function parseValidatedBase64Payload(
  base64Data: string,
  allowedMimes: ReadonlySet<string>
): { valid: true; buffer: Buffer; mime: string; ext: string; normalizedDataUri: string } | { valid: false; error: string } {
  const trimmed = String(base64Data || '').trim();
  const matches = trimmed.match(/^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  let claimedMime: string | undefined;
  let b64Payload: string;

  if (matches && matches.length === 3) {
    claimedMime = matches[1].toLowerCase().trim();
    b64Payload = matches[2].replace(/\s+/g, '');
  } else {
    b64Payload = trimmed.replace(/\s+/g, '');
  }

  if (claimedMime === 'image/svg+xml') {
    return { valid: false, error: 'SVG uploads are prohibited for security reasons.' };
  }

  const buffer = Buffer.from(b64Payload, 'base64');
  if (!buffer.length || buffer.length > 25 * 1024 * 1024) {
    return { valid: false, error: 'Uploaded file is empty or exceeds the 25MB limit.' };
  }

  const verified = validateSafeUploadedBuffer(buffer, claimedMime, allowedMimes);
  if (verified.valid === false) {
    return { valid: false, error: verified.error };
  }

  return {
    valid: true,
    buffer,
    mime: verified.mime,
    ext: verified.ext,
    normalizedDataUri: `data:${verified.mime};base64,${buffer.toString('base64')}`,
  };
}

// Local storage fallback helpers when Cloudinary is not configured.
// Always uses CSPRNG UUID filename and server-verified MIME extension (ignores client originalname).
class StorageUnavailableError extends Error {
  status = 503;
  constructor(message: string) {
    super(message);
    this.name = 'StorageUnavailableError';
  }
}

function saveVerifiedBufferLocally(buffer: Buffer, mime: string, ext: string) {
  if (!isLocalSnapshotEnabled()) {
    throw new StorageUnavailableError(
      'Cloud media storage (Cloudinary) is not configured in this production environment. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
    );
  }
  const uploadsDir = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (_) {}
  }
  const filename = `${Date.now()}-${crypto.randomUUID()}${ext}`;
  const filePath = path.join(uploadsDir, filename);
  fs.writeFileSync(filePath, buffer);
  return {
    url: `/uploads/${filename}`,
    secureUrl: `/uploads/${filename}`,
    publicId: filename,
    format: ext.replace('.', ''),
    bytes: buffer.length,
    resourceType: mime === 'application/pdf' ? 'raw' : 'image',
  };
}

// 1. GET /api/upload/status — Connection & health check
router.get('/status', authenticate, authorize(UPLOAD_STAFF_ROLES), async (_req, res: Response) => {
  try {
    const status = await pingCloudinary();
    return res.json({
      success: true,
      storage: status.connected ? 'CLOUDINARY' : 'LOCAL_STORAGE',
      ...status,
    });
  } catch (err: any) {
    console.error('[CLOUDINARY STATUS CHECK ERROR]', err);
    return res.json({
      success: true,
      storage: 'LOCAL_STORAGE',
      connected: false,
      error: 'Cloudinary offline, falling back to local storage',
    });
  }
});

// 1.1 POST /api/upload/test — Active end-to-end upload & latency check (Management only)
router.post('/test', authenticate, authorize(UPLOAD_ADMIN_ROLES), async (_req: AuthRequest, res: Response) => {
  try {
    const isConfigured = isCloudinaryConfigured();
    if (!isConfigured) {
      return res.json({
        success: false,
        storage: 'LOCAL_STORAGE',
        connected: false,
        message: 'Cloudinary is not configured in this environment. Falling back to local storage.',
      });
    }

    const testResult = await testCloudinaryUpload();
    return res.json({
      success: testResult.success,
      storage: 'CLOUDINARY',
      connected: testResult.success,
      latencyMs: testResult.latencyMs,
      testUrl: testResult.url,
      error: testResult.error,
    });
  } catch (err: any) {
    console.error('[CLOUDINARY TEST UPLOAD ERROR]', err);
    return res.status(500).json({
      success: false,
      error: 'Cloudinary test upload failed.',
    });
  }
});

function isMissingTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || err.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

// 1.2 GET /api/upload/documents — Query archived documents (Service Slips, Warranties)
router.get('/documents', authenticate, authorize(UPLOAD_DOC_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const referenceNumber = (req.query.referenceNumber as string || '').trim();
    const docType = (req.query.docType as string || '').trim().toUpperCase();

    // 1. Authoritative dedicated table lookup (UploadedDocument)
    let docQuery = supabaseAdmin
      .from('UploadedDocument')
      .select('id, docType, referenceNumber, url, secureUrl, publicId, storageProvider, bytes, format, createdAt, uploadedByName')
      .order('createdAt', { ascending: false });

    if (referenceNumber) {
      docQuery = docQuery.eq('referenceNumber', referenceNumber);
    }
    if (docType) {
      docQuery = docQuery.eq('docType', docType);
    } else {
      docQuery = docQuery.neq('docType', 'LEADERSHIP_PHOTO');
    }

    const { data: docRows, error: docError } = await docQuery.limit(50);

    if (!docError) {
      const documents = (docRows || []).map((d: any) => ({
        id: d.id,
        docType: d.docType,
        referenceNumber: d.referenceNumber,
        url: d.url || d.secureUrl,
        secureUrl: d.secureUrl || d.url,
        publicId: d.publicId,
        storageProvider: d.storageProvider || 'UNKNOWN',
        bytes: d.bytes,
        format: d.format,
        uploadedAt: d.createdAt,
        uploadedByName: d.uploadedByName || 'System',
      }));
      return res.json({ success: true, documents });
    }

    if (!isMissingTableError(docError)) {
      console.warn('[QUERY DOCUMENTS WARN]', docError);
      return res.json({ success: true, documents: [] });
    }

    // 2. Pre-migration fallback ONLY if UploadedDocument table has not been created yet
    let query = supabaseAdmin
      .from('AuditLog')
      .select('id, resource, resourceId, metadata, createdAt, userName')
      .eq('action', 'DOCUMENT_UPLOAD')
      .order('createdAt', { ascending: false });

    if (referenceNumber) {
      query = query.eq('resourceId', referenceNumber);
    }
    if (docType) {
      query = query.eq('resource', docType);
    }

    const { data: logs, error } = await query.limit(50);
    if (error) {
      console.warn('[QUERY DOCUMENTS FALLBACK WARN]', error);
      return res.json({ success: true, documents: [] });
    }

    const documents = (logs || []).map((l: any) => {
      let meta: any = {};
      try {
        meta = typeof l.metadata === 'string' ? JSON.parse(l.metadata) : (l.metadata || {});
      } catch (_) {}
      return {
        id: l.id,
        docType: l.resource,
        referenceNumber: l.resourceId,
        url: meta.url || meta.secureUrl,
        secureUrl: meta.secureUrl || meta.url,
        publicId: meta.publicId,
        storageProvider: meta.storageProvider || 'UNKNOWN',
        bytes: meta.bytes,
        format: meta.format,
        uploadedAt: l.createdAt,
        uploadedByName: l.userName || 'System',
      };
    });

    return res.json({ success: true, documents });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve documents.' });
  }
});

// 2. POST /api/upload — Upload media file (multipart/form-data or Base64)
router.post('/', authenticate, authorize(UPLOAD_STAFF_ROLES), upload.single('file') as any, async (req: AuthRequest, res: Response) => {
  try {
    const useCloudinary = isCloudinaryConfigured();

    let folder = ((req.query.folder as string) || req.body?.folder || 'mts_lab').trim();
    if (!ALLOWED_FOLDERS.has(folder)) {
      folder = 'mts_lab';
    }

    // 1. Binary file upload via multipart/form-data
    if (req.file) {
      const verified = validateSafeUploadedBuffer(req.file.buffer, req.file.mimetype, ALLOWED_MIME_TYPES);
      if (verified.valid === false) {
        return res.status(400).json({ error: verified.error });
      }

      if (useCloudinary) {
        const isPdf = verified.mime === 'application/pdf';
        const resourceType = isPdf ? 'auto' : 'image';

        const result = await uploadToCloudinary(req.file.buffer, {
          folder,
          resourceType,
        });

        const secureUrl = normalizeCloudinaryUrl(result.secure_url || result.url);
        return res.json({
          success: true,
          storageProvider: 'CLOUDINARY',
          url: secureUrl,
          secureUrl,
          publicId: result.public_id,
          format: result.format,
          bytes: result.bytes,
          resourceType: result.resource_type,
          folder,
          width: result.width,
          height: result.height,
        });
      } else {
        const local = saveVerifiedBufferLocally(req.file.buffer, verified.mime, verified.ext);
        return res.json({
          success: true,
          storageProvider: 'LOCAL_STORAGE',
          ...local,
          folder,
        });
      }
    }

    // 2. Base64 payload upload
    const base64Data = req.body?.base64Image || req.body?.image || req.body?.file;
    if (base64Data && typeof base64Data === 'string') {
      const parsed = parseValidatedBase64Payload(base64Data, ALLOWED_MIME_TYPES);
      if (parsed.valid === false) {
        return res.status(400).json({ error: parsed.error });
      }

      if (useCloudinary) {
        const isPdf = parsed.mime === 'application/pdf';
        const resourceType = isPdf ? 'auto' : 'image';

        const result = await uploadBase64ToCloudinary(parsed.normalizedDataUri, {
          folder,
          resourceType,
        });

        const secureUrl = normalizeCloudinaryUrl(result.secure_url || result.url);
        return res.json({
          success: true,
          storageProvider: 'CLOUDINARY',
          url: secureUrl,
          secureUrl,
          publicId: result.public_id,
          format: result.format,
          bytes: result.bytes,
          resourceType: result.resource_type,
          folder,
          width: result.width,
          height: result.height,
        });
      } else {
        const local = saveVerifiedBufferLocally(parsed.buffer, parsed.mime, parsed.ext);
        return res.json({
          success: true,
          storageProvider: 'LOCAL_STORAGE',
          ...local,
          folder,
        });
      }
    }

    return res.status(400).json({ error: 'No file or image content provided in request.' });
  } catch (err: any) {
    console.error('[UPLOAD ROUTE ERROR]', err);
    const status = typeof err?.status === 'number' ? err.status : 500;
    return res.status(status).json({
      error: status < 500 && err?.message ? err.message : 'Failed to upload asset.',
    });
  }
});

// 3. POST /api/upload/pdf — Dedicated PDF upload for Service Slips and Battery Warranties
router.post('/pdf', authenticate, authorize(UPLOAD_STAFF_ROLES), upload.single('file') as any, async (req: AuthRequest, res: Response) => {
  try {
    const useCloudinary = isCloudinaryConfigured();
    const docType = (req.body?.docType || req.query.docType || 'GENERAL').toUpperCase();
    const referenceNumber = String(req.body?.referenceNumber || req.query.referenceNumber || 'doc')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 80) || 'doc';

    let pdfBuffer: Buffer;
    let normalizedPdfDataUri: string;

    if (req.file) {
      const verified = validateSafeUploadedBuffer(req.file.buffer, req.file.mimetype, ALLOWED_PDF_ONLY);
      if (verified.valid === false) {
        return res.status(400).json({ error: 'Only valid PDF documents (%PDF-) are accepted on this endpoint.' });
      }
      pdfBuffer = req.file.buffer;
      normalizedPdfDataUri = `data:application/pdf;base64,${pdfBuffer.toString('base64')}`;
    } else if (req.body?.pdfBase64 || req.body?.base64) {
      const parsed = parseValidatedBase64Payload(req.body.pdfBase64 || req.body.base64, ALLOWED_PDF_ONLY);
      if (parsed.valid === false) {
        return res.status(400).json({ error: 'Only valid PDF documents (%PDF-) are accepted on this endpoint.' });
      }
      pdfBuffer = parsed.buffer;
      normalizedPdfDataUri = parsed.normalizedDataUri;
    } else {
      return res.status(400).json({ error: 'No PDF file or base64 data provided.' });
    }

    let uploadedDoc: {
      url: string;
      secureUrl: string;
      publicId: string;
      format: string;
      bytes: number;
      resourceType: string;
      storageProvider: 'CLOUDINARY' | 'LOCAL_STORAGE';
    };

    const mappedDocType = docType === 'SERVICE_SLIP'
      ? 'SERVICE_SLIP'
      : docType === 'BATTERY_WARRANTY'
      ? 'BATTERY_WARRANTY'
      : 'GENERAL';

    if (useCloudinary) {
      const result = await uploadPdfToCloudinary(
        req.file ? pdfBuffer : normalizedPdfDataUri,
        mappedDocType,
        referenceNumber
      );

      uploadedDoc = {
        url: result.secure_url,
        secureUrl: result.secure_url,
        publicId: result.public_id,
        format: result.format || 'pdf',
        bytes: result.bytes,
        resourceType: result.resource_type,
        storageProvider: 'CLOUDINARY',
      };
    } else {
      const local = saveVerifiedBufferLocally(pdfBuffer, 'application/pdf', '.pdf');
      uploadedDoc = {
        url: local.url,
        secureUrl: local.secureUrl,
        publicId: local.publicId,
        format: local.format || 'pdf',
        bytes: local.bytes,
        resourceType: local.resourceType,
        storageProvider: 'LOCAL_STORAGE',
      };
    }

    // Persist authoritative document record in dedicated UploadedDocument table
    const docId = crypto.randomUUID();
    const uploadedAtIso = new Date().toISOString();
    const docMetadata = {
      ...uploadedDoc,
      docType,
      referenceNumber,
      uploadedAt: uploadedAtIso,
      uploadedById: req.user?.id || null,
      uploadedByName: req.user?.name || null,
    };

    try {
      const { error: docInsertErr } = await supabaseAdmin.from('UploadedDocument').insert({
        id: docId,
        docType,
        referenceNumber,
        url: uploadedDoc.url,
        secureUrl: uploadedDoc.secureUrl,
        publicId: uploadedDoc.publicId,
        storageProvider: uploadedDoc.storageProvider,
        bytes: uploadedDoc.bytes || 0,
        format: uploadedDoc.format || 'pdf',
        resourceType: uploadedDoc.resourceType || 'raw',
        metadataJson: docMetadata,
        uploadedById: req.user?.id || null,
        uploadedByName: req.user?.name || null,
        createdAt: uploadedAtIso,
        updatedAt: uploadedAtIso,
      });
      if (docInsertErr && !isMissingTableError(docInsertErr)) {
        console.warn('[UPLOADED DOCUMENT INSERT WARN]', docInsertErr);
      }
    } catch (docErr) {
      console.warn('[UPLOADED DOCUMENT INSERT ERR]', docErr);
    }

    // Write non-authoritative informational audit trail (protected from purge)
    try {
      await supabaseAdmin.from('AuditLog').insert({
        id: docId,
        userId: req.user?.id || null,
        userEmail: req.user?.email || null,
        userName: req.user?.name || null,
        userRole: req.user?.role || null,
        action: 'DOCUMENT_UPLOAD',
        resource: docType,
        resourceId: referenceNumber,
        status: 'SUCCESS',
        details: `Uploaded ${docType} PDF (${referenceNumber}) via ${uploadedDoc.storageProvider}`,
        metadata: JSON.stringify(docMetadata),
      });
    } catch (auditErr) {
      console.warn('[DOC AUDIT LOG INSERT WARN]', auditErr);
    }

    return res.json({
      success: true,
      id: docId,
      ...uploadedDoc,
      docType,
      referenceNumber,
    });
  } catch (err: any) {
    console.error('[PDF UPLOAD ERROR]', err);
    const status = typeof err?.status === 'number' ? err.status : 500;
    return res.status(status).json({
      error: status < 500 && err?.message ? err.message : 'Failed to upload PDF.',
    });
  }
});

// 4. DELETE /api/upload — Delete asset from Cloudinary (Restricted to Management roles)
router.delete('/', authenticate, authorize(UPLOAD_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { publicId, url, resourceType = 'image' } = req.body || {};
    const target = publicId || (url ? extractPublicIdFromUrl(url) : null);

    if (!target || typeof target !== 'string') {
      return res.status(400).json({ error: 'Target publicId or url is required for deletion.' });
    }

    const sanitizedTarget = target.trim();
    if (!sanitizedTarget.startsWith('mts_lab/') || sanitizedTarget.includes('..')) {
      return res.status(400).json({ error: 'Invalid asset publicId scope. Only mts_lab assets can be deleted.' });
    }

    const deletion = await deleteFromCloudinary(sanitizedTarget, resourceType as any);

    await logAuditFromRequest(req, {
      action: 'ASSET_DELETED',
      resource: 'Upload',
      resourceId: sanitizedTarget,
      status: 'SUCCESS',
      details: { resourceType, target: sanitizedTarget },
    }).catch(() => {});

    return res.json({
      success: true,
      ...deletion,
    });
  } catch (err: any) {
    console.error('[DELETE UPLOAD ERROR]', err);
    return res.status(500).json({
      error: 'Failed to delete asset from Cloudinary.',
    });
  }
});

export default router;
