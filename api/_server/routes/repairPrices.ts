import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { broadcastServerChange } from '../services/realtimeSync';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { logAuditFromRequest } from '../services/auditService';
import { serverCache, sendJsonWithEtag } from '../services/serverCache';
import { sanitizeServiceDescription } from '../../../src/lib/warrantyPolicy';
import { sanitizePostgrestLikeTerm } from '../utils/securityHelpers';
import { isDevPermissionFallbackError, isLocalSnapshotEnabled } from '../utils/localSnapshot';
import { registerRepairServicesLoaderForShowcase } from '../services/shopStorage';
import {
  IMPORT_MAX_FILE_SIZE_BYTES,
  parseServiceItem as parseServiceItemBase,
  serializeServiceNotes as serializeServiceNotesBase,
  validateUploadFile,
  parseSpreadsheetBuffer,
  loadAllRepairPricesSnapshot,
  evaluateImportRows,
  executeRepairPriceImport,
  buildExportFile,
  buildTemplateFile,
  buildErrorReportFile,
  buildImportResultReportFile,
  type ImportMode,
  type ExportFormat,
  type ExportScope,
  type TemplateType,
  type RepairPriceOverlayContext,
} from '../services/repairPriceImportExportService';

const router = Router();

// Persistent registry for custom repair price folders
export interface CustomRepairFolder {
  id?: string;
  name: string;
  level: 'brand' | 'model' | 'category';
  brand: string;
  model: string | null;
  category: string | null;
  createdAt?: string;
}

const customRepairFoldersRegistry = new Map<string, CustomRepairFolder>();
const inMemoryPricesOverlay = new Map<string, any>();
const deletedPriceIds = new Set<string>();
let foldersHydrated = false;

function normSeg(value?: string | null): string {
  return String(value ?? '').trim().toLowerCase();
}

function getFolderKey(brand: string, model?: string | null, category?: string | null): string {
  return `${normSeg(brand)}|${normSeg(model)}|${normSeg(category)}`;
}

function getFolderStoreCandidatePaths(): string[] {
  if (!isLocalSnapshotEnabled()) {
    return [];
  }
  const candidates: string[] = [];
  try {
    candidates.push(path.join(process.cwd(), 'data', 'repair_price_folders.json'));
  } catch (_) {}
  try {
    const tmpDir = process.env.TEMP || process.env.TMPDIR || '/tmp';
    candidates.push(path.join(tmpDir, 'repair_price_folders.json'));
  } catch (_) {}
  return candidates;
}

function ensureFoldersHydrated(): void {
  if (foldersHydrated) return;
  foldersHydrated = true;
  if (!isLocalSnapshotEnabled()) return;
  for (const filePath of getFolderStoreCandidatePaths()) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((f: any) => {
            if (f && typeof f.brand === 'string' && f.brand.trim()) {
              const entry: CustomRepairFolder = {
                id: f.id || uuidv4(),
                name: String(f.name || f.category || f.model || f.brand).trim(),
                level: f.level === 'category' || f.level === 'model' ? f.level : 'brand',
                brand: f.brand.trim(),
                model: f.model && String(f.model).trim() ? String(f.model).trim() : null,
                category: f.category && String(f.category).trim() ? String(f.category).trim() : null,
                createdAt: f.createdAt || undefined,
              };
              customRepairFoldersRegistry.set(getFolderKey(entry.brand, entry.model, entry.category), entry);
            }
          });
          return;
        }
      }
    } catch (_) {}
  }
}

function persistCustomFolders(): void {
  if (!isLocalSnapshotEnabled()) {
    return;
  }
  const list = Array.from(customRepairFoldersRegistry.values());
  const payload = JSON.stringify(list, null, 2);
  for (const filePath of getFolderStoreCandidatePaths()) {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, payload, 'utf-8');
    } catch (_) {
      // Fall back cleanly if read-only filesystem
    }
  }
}

function matchesSegment(actual?: string | null, expected?: string | null): boolean {
  const exp = normSeg(expected);
  if (!exp) return true;
  const act = normSeg(actual);
  if (exp === 'general') {
    return act === 'general' || act === '';
  }
  return act === exp;
}

function matchesFolderScope(
  row: { brand?: string | null; model?: string | null; category?: string | null },
  scope: { brand: string; model?: string | null; category?: string | null }
): boolean {
  if (normSeg(row.brand) !== normSeg(scope.brand)) return false;
  if (scope.model !== undefined && scope.model !== null && normSeg(scope.model) !== '') {
    if (!matchesSegment(row.model, scope.model)) return false;
  }
  if (scope.category !== undefined && scope.category !== null && normSeg(scope.category) !== '') {
    if (!matchesSegment(row.category, scope.category)) return false;
  }
  return true;
}

const priceChangeListeners: Array<() => void> = [];
export function onRepairPricesChanged(fn: () => void) {
  priceChangeListeners.push(fn);
}
export function notifyRepairPricesChanged() {
  serverCache.invalidateNamespace('repair-prices');
  priceChangeListeners.forEach((fn) => {
    try { fn(); } catch (_) {}
  });
}

// ==========================================
// Metadata & Sanitization Helpers
// ==========================================
export function parseServiceItem(item: any, isPublic: boolean = false) {
  return parseServiceItemBase(item, isPublic, sanitizeServiceDescription);
}

export function serializeServiceNotes(
  notes: string | null | undefined,
  meta: {
    originalPrice?: number | null;
    rating?: number | null;
    ratingCount?: number | null;
    deviceType?: string | null;
    icon?: string | null;
  }
): string | null {
  return serializeServiceNotesBase(notes, meta);
}

function getOverlayContext(): RepairPriceOverlayContext {
  return {
    inMemoryPricesOverlay,
    deletedPriceIds,
    notifyChanged: notifyRepairPricesChanged,
  };
}

registerRepairServicesLoaderForShowcase(() => loadAllRepairPricesSnapshot(getOverlayContext()));

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: IMPORT_MAX_FILE_SIZE_BYTES,
  },
});

function parseCommaOrArrayParam(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.flatMap((v) => String(v).split(',')).map((s) => s.trim()).filter(Boolean);
  }
  return String(raw).split(',').map((s) => s.trim()).filter(Boolean);
}

function sendSpreadsheetBuffer(
  res: Response,
  file: { buffer: Buffer; filename: string; contentType: string },
  format: ExportFormat
) {
  const buf = Buffer.isBuffer(file.buffer) ? file.buffer : Buffer.from(file.buffer);
  if (!buf || buf.length === 0) {
    return res.status(500).json({ error: 'Generated export file is empty.' });
  }
  if (format === 'xlsx' && (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b)) {
    return res.status(500).json({ error: 'Generated Excel workbook failed signature verification.' });
  }
  if (format === 'csv' && (buf.length < 3 || buf[0] !== 0xef || buf[1] !== 0xbb || buf[2] !== 0xbf)) {
    return res.status(500).json({ error: 'Generated CSV file failed UTF-8 BOM verification.' });
  }

  const safeName = file.filename.replace(/["\\\r\n]/g, '_');
  res.setHeader('Content-Type', file.contentType);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
  );
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).end(buf);
}

// ==========================================
// 0. BULK EXPORT & IMPORT WORKFLOW (Placed before /:id)
// ==========================================

export class ExportValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface RepairPricesExportParams {
  format?: string;
  scope?: string;
  status?: string;
  search?: string;
  sortBy?: string;
  brands?: unknown;
  models?: unknown;
  categories?: unknown;
  ids?: unknown;
  currentBrand?: string;
  currentModel?: string;
  currentCategory?: string;
}

export async function exportRepairPricesFile(params: RepairPricesExportParams = {}) {
  const rawFormat = String(params.format || 'xlsx').toLowerCase();
  const format: ExportFormat = rawFormat === 'csv' ? 'csv' : 'xlsx';
  const scope = String(params.scope || 'all').toLowerCase() as ExportScope;
  const statusParam = String(params.status || 'ALL').toUpperCase();
  const searchParam = String(params.search || '').trim();
  const sortBy = String(params.sortBy || 'name');

  const selectedBrands = parseCommaOrArrayParam(params.brands);
  const selectedModels = parseCommaOrArrayParam(params.models);
  const selectedCategories = parseCommaOrArrayParam(params.categories);
  const selectedIds = new Set(parseCommaOrArrayParam(params.ids));

  const currentBrand = String(params.currentBrand || '').trim();
  const currentModel = String(params.currentModel || '').trim();
  const currentCategory = String(params.currentCategory || '').trim();

  let records = await loadAllRepairPricesSnapshot(getOverlayContext());

  if (statusParam === 'ACTIVE' || statusParam === 'INACTIVE') {
    records = records.filter((r) => String(r.status || 'ACTIVE').toUpperCase() === statusParam);
  }

  if (scope === 'selected') {
    if (selectedIds.size === 0) {
      throw new ExportValidationError('No selected records specified for export.', 400);
    }
    records = records.filter((r) => selectedIds.has(String(r.id)));
  } else if (scope === 'brands') {
    if (selectedBrands.length === 0) {
      throw new ExportValidationError('Select at least one brand to export.', 400);
    }
    const brandSet = new Set(selectedBrands.map((b) => b.toLowerCase()));
    records = records.filter((r) => brandSet.has(String(r.brand || '').trim().toLowerCase()));
  } else if (scope === 'models') {
    if (selectedModels.length === 0) {
      throw new ExportValidationError('Select at least one model to export.', 400);
    }
    const modelSet = new Set(selectedModels.map((m) => m.toLowerCase()));
    records = records.filter((r) => {
      const modelOnly = String(r.model || '').trim().toLowerCase();
      const brandModel = `${String(r.brand || '').trim()}::${String(r.model || '').trim()}`.toLowerCase();
      return modelSet.has(modelOnly) || modelSet.has(brandModel);
    });
  } else if (scope === 'categories') {
    if (selectedCategories.length === 0) {
      throw new ExportValidationError('Select at least one service category to export.', 400);
    }
    const catSet = new Set(selectedCategories.map((c) => c.toLowerCase()));
    records = records.filter((r) => catSet.has(String(r.category || '').trim().toLowerCase()));
  } else if (scope === 'current_view') {
    if (searchParam) {
      const queryTokens = searchParam.toLowerCase().split(/\s+/).filter(Boolean);
      records = records.filter((item) => {
        const text = [
          item.brand,
          item.model,
          item.variant || '',
          item.category,
          item.problem || '',
          item.serviceName || '',
          item.description || '',
          item.notes || '',
          String(item.price ?? ''),
        ]
          .join(' ')
          .toLowerCase();
        return queryTokens.every((t) => text.includes(t));
      });
    } else {
      if (currentBrand) {
        records = records.filter((r) => String(r.brand || '').toLowerCase() === currentBrand.toLowerCase());
      }
      if (currentModel) {
        records = records.filter((r) => String(r.model || '').toLowerCase() === currentModel.toLowerCase());
      }
      if (currentCategory) {
        records = records.filter((r) => String(r.category || '').toLowerCase() === currentCategory.toLowerCase());
      }
    }
  } else if (scope === 'filtered') {
    if (searchParam) {
      const queryTokens = searchParam.toLowerCase().split(/\s+/).filter(Boolean);
      records = records.filter((item) => {
        const text = [
          item.brand,
          item.model,
          item.variant || '',
          item.category,
          item.problem || '',
          item.serviceName || '',
          item.description || '',
          item.notes || '',
          String(item.price ?? ''),
        ]
          .join(' ')
          .toLowerCase();
        return queryTokens.every((t) => text.includes(t));
      });
    }
  }

  records = [...records].sort((a, b) => {
    if (sortBy === 'priceAsc') return Number(a.price || 0) - Number(b.price || 0);
    if (sortBy === 'priceDesc') return Number(b.price || 0) - Number(a.price || 0);
    if (sortBy === 'updatedAt') {
      const dateA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const dateB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      return dateB - dateA;
    }
    const brandCmp = String(a.brand || '').localeCompare(String(b.brand || ''));
    if (brandCmp !== 0) return brandCmp;
    const modelCmp = String(a.model || '').localeCompare(String(b.model || ''));
    if (modelCmp !== 0) return modelCmp;
    return String(a.serviceName || a.problem || '').localeCompare(String(b.serviceName || b.problem || ''));
  });

  const exported = await buildExportFile(records, format);
  return {
    ...exported,
    format,
    scope,
    statusParam,
    rowCount: records.length,
  };
}

// GET /api/repair-prices/export
router.get('/export', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const exported = await exportRepairPricesFile({
      format: req.query.format as string | undefined,
      scope: req.query.scope as string | undefined,
      status: req.query.status as string | undefined,
      search: req.query.search as string | undefined,
      sortBy: req.query.sortBy as string | undefined,
      brands: req.query.brands,
      models: req.query.models,
      categories: req.query.categories,
      ids: req.query.ids,
      currentBrand: req.query.currentBrand as string | undefined,
      currentModel: req.query.currentModel as string | undefined,
      currentCategory: req.query.currentCategory as string | undefined,
    });

    await logAuditFromRequest(req, {
      action: 'EXPORT',
      resource: 'RepairPrice',
      status: 'SUCCESS',
      details: {
        format: exported.format,
        scope: exported.scope,
        statusFilter: exported.statusParam,
        recordCount: exported.rowCount,
        filename: exported.filename,
      },
    });

    return sendSpreadsheetBuffer(res, exported, exported.format);
  } catch (err: any) {
    if (err instanceof ExportValidationError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('[REPAIR PRICES EXPORT ERROR]', err);
    return res.status(500).json({ error: err.message || 'Failed to export repair prices.' });
  }
});

// GET /api/repair-prices/import/template
router.get('/import/template', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const rawType = String(req.query.type || 'complete').toLowerCase();
    const type: TemplateType =
      rawType === 'price-update' ? 'price-update' : rawType === 'new-models' ? 'new-models' : 'complete';
    const rawFormat = String(req.query.format || 'xlsx').toLowerCase();
    const format: ExportFormat = rawFormat === 'csv' ? 'csv' : 'xlsx';

    const template = await buildTemplateFile(type, format);
    return sendSpreadsheetBuffer(res, template, format);
  } catch (err: any) {
    console.error('[REPAIR PRICES TEMPLATE ERROR]', err);
    return res.status(500).json({ error: 'Failed to generate import template.' });
  }
});

// POST /api/repair-prices/import/preview
router.post(
  '/import/preview',
  authenticate,
  authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']),
  (req: AuthRequest, res: Response, next) => {
    importUpload.single('file')(req, res, (err: any) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            error: `File exceeds the ${Math.round(IMPORT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB limit.`,
          });
        }
        return res.status(400).json({ error: err.message || 'Invalid file upload.' });
      }
      next();
    });
  },
  async (req: AuthRequest, res: Response) => {
    try {
      const rawMode = String(req.body?.mode || 'ADD_AND_UPDATE').toUpperCase();
      const mode: ImportMode =
        rawMode === 'ADD_ONLY' || rawMode === 'UPDATE_ONLY' || rawMode === 'ADD_AND_UPDATE'
          ? (rawMode as ImportMode)
          : 'ADD_AND_UPDATE';

      if (!req.file) {
        return res.status(400).json({ error: 'Please select an Excel (.xlsx) or CSV (.csv) file to upload.' });
      }

      const validatedFile = validateUploadFile(req.file);
      const parsed = await parseSpreadsheetBuffer(req.file.buffer, validatedFile.ext, mode);
      const snapshot = await loadAllRepairPricesSnapshot(getOverlayContext());
      const evaluated = evaluateImportRows(parsed.rows, snapshot, mode);

      return res.json({
        mode,
        fileName: validatedFile.fileName,
        fileSize: validatedFile.fileSize,
        detectedColumns: parsed.detectedColumns,
        unexpectedColumns: parsed.unexpectedColumns,
        missingColumns: parsed.missingColumns,
        summary: evaluated.summary,
        rows: evaluated.rows,
        normalizedInputs: parsed.rows.map(({ rawRow: _rawRow, ...rest }) => rest),
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Failed to validate uploaded file.' });
    }
  }
);

// POST /api/repair-prices/import/confirm
router.post('/import/confirm', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const rawMode = String(req.body?.mode || 'ADD_AND_UPDATE').toUpperCase();
    const mode: ImportMode =
      rawMode === 'ADD_ONLY' || rawMode === 'UPDATE_ONLY' || rawMode === 'ADD_AND_UPDATE'
        ? (rawMode as ImportMode)
        : 'ADD_AND_UPDATE';

    const submissionId = String(req.body?.submissionId || '').trim();
    if (!submissionId || submissionId.length < 8) {
      return res.status(400).json({ error: 'A valid import submissionId is required to prevent duplicate imports.' });
    }

    const fileName = String(req.body?.fileName || 'import.xlsx').trim();
    const fileSize = Number(req.body?.fileSize || 0);
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];

    if (rows.length === 0) {
      return res.status(400).json({ error: 'No validated rows submitted for import.' });
    }

    const result = await executeRepairPriceImport({
      mode,
      submissionId,
      fileName,
      fileSize,
      rows,
      userId: req.user?.id || null,
      overlay: getOverlayContext(),
    });

    await logAuditFromRequest(req, {
      action: 'BULK_IMPORT',
      resource: 'RepairPrice',
      resourceId: submissionId,
      status: result.status === 'FAILED' ? 'FAILED' : 'SUCCESS',
      details: {
        fileName: result.fileName,
        fileSize: result.fileSize,
        mode: result.mode,
        totalRows: result.totalRows,
        createdCount: result.createdCount,
        updatedCount: result.updatedCount,
        skippedCount: result.skippedCount,
        unchangedCount: result.unchangedCount,
        failedCount: result.failedCount,
        deduplicated: Boolean(result.deduplicated),
        completedAt: result.completedAt,
      },
    });

    return res.json(result);
  } catch (err: any) {
    console.error('[REPAIR PRICES IMPORT CONFIRM ERROR]', err);
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    return res.status(status).json({ error: err.message || 'Failed to apply repair price import.' });
  }
});

// POST /api/repair-prices/import/error-report
router.post('/import/error-report', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const rawFormat = String(req.body?.format || 'xlsx').toLowerCase();
    const format: ExportFormat = rawFormat === 'csv' ? 'csv' : 'xlsx';
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const sourceFileName = String(req.body?.fileName || '').trim();

    if (rows.length === 0) {
      return res.status(400).json({ error: 'No invalid rows provided to generate error report.' });
    }

    const file = await buildErrorReportFile(rows, format, sourceFileName);
    return sendSpreadsheetBuffer(res, file, format);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to generate error report.' });
  }
});

// POST /api/repair-prices/import/report
router.post('/import/report', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const rawFormat = String(req.body?.format || 'xlsx').toLowerCase();
    const format: ExportFormat = rawFormat === 'csv' ? 'csv' : 'xlsx';
    const report = req.body?.report;

    if (!report || typeof report !== 'object') {
      return res.status(400).json({ error: 'Import summary report payload is required.' });
    }

    const file = await buildImportResultReportFile(report, format);
    return sendSpreadsheetBuffer(res, file, format);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to generate import summary report.' });
  }
});

// ==========================================
// 1. FOLDERS CATALOG (Placed before /:id)
// ==========================================

const ALLOWED_PRICE_TYPES = new Set(['FIXED', 'STARTING_FROM', 'ON_INSPECTION', 'CONTACT_FOR_PRICE']);
const ALLOWED_STATUSES = new Set(['ACTIVE', 'INACTIVE']);

// GET /api/repair-prices/folders
router.get('/folders', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']), async (_req: AuthRequest, res: Response) => {
  try {
    ensureFoldersHydrated();

    const { data: prices, error } = await supabaseAdmin
      .from('RepairPrice')
      .select('id, brand, model, category')
      .not('brand', 'is', null);

    if (error) {
      console.error('[REPAIR PRICES GET FOLDERS ERROR]', error);
      return res.status(500).json({ error: 'Failed to retrieve repair price folders.' });
    }

    const rowMap = new Map<string, { brand?: string | null; model?: string | null; category?: string | null }>();
    (prices || []).forEach((item: any) => {
      if (item?.id && !deletedPriceIds.has(item.id)) {
        rowMap.set(item.id, item);
      }
    });
    inMemoryPricesOverlay.forEach((val, id) => {
      if (!deletedPriceIds.has(id)) {
        rowMap.set(id, { ...(rowMap.get(id) || {}), ...val });
      }
    });

    const folderMap = new Map<string, CustomRepairFolder>();

    // 1. Add all custom registered folders first
    customRepairFoldersRegistry.forEach((folder, key) => {
      folderMap.set(key, folder);
    });

    // 2. Add all unique folder combinations from live non-deleted items
    rowMap.forEach((item) => {
      const b = (item.brand || '').trim();
      const m = (item.model || '').trim();
      const c = (item.category || '').trim();
      if (b) {
        const key = getFolderKey(b, m, c);
        if (!folderMap.has(key)) {
          folderMap.set(key, {
            name: c || m || b,
            level: c ? 'category' : m ? 'model' : 'brand',
            brand: b,
            model: m || null,
            category: c || null,
          });
        }
      }
    });

    res.setHeader('Cache-Control', 'private, no-cache');
    return res.json(Array.from(folderMap.values()));
  } catch (err: any) {
    console.error('[REPAIR PRICES GET FOLDERS ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve repair price folders.' });
  }
});

// POST /api/repair-prices/folders - Create/register new brand, model or category folder
router.post('/folders', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    ensureFoldersHydrated();

    const { name, level = 'brand', brand, model, category } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Folder name is required.' });
    }
    if (!['brand', 'model', 'category'].includes(String(level))) {
      return res.status(400).json({ error: 'Invalid folder level.' });
    }

    const trimmedName = String(name).trim();
    const targetBrand = level === 'brand' ? trimmedName : String(brand || '').trim();
    if (!targetBrand) {
      return res.status(400).json({ error: 'Parent brand is required.' });
    }
    const targetModel = level === 'model' ? trimmedName : (model && String(model).trim() ? String(model).trim() : null);
    if (level === 'category' && !targetModel) {
      return res.status(400).json({ error: 'Parent model is required for category folders.' });
    }
    const targetCategory = level === 'category' ? trimmedName : (category && String(category).trim() ? String(category).trim() : null);

    const key = getFolderKey(targetBrand, targetModel, targetCategory);

    // Prevent duplicates in custom folders or live RepairPrice records
    if (customRepairFoldersRegistry.has(key)) {
      return res.status(409).json({ error: `Folder "${trimmedName}" already exists at this location.` });
    }

    const { data: existingRows, error: checkErr } = await supabaseAdmin
      .from('RepairPrice')
      .select('id, brand, model, category');
    if (checkErr) {
      console.error('[CREATE REPAIR FOLDER CHECK ERROR]', checkErr);
      return res.status(500).json({ error: 'Failed to verify existing folders.' });
    }

    const liveRows = new Map<string, any>();
    (existingRows || []).forEach((r: any) => {
      if (r?.id && !deletedPriceIds.has(r.id)) liveRows.set(r.id, r);
    });
    inMemoryPricesOverlay.forEach((v, id) => {
      if (!deletedPriceIds.has(id)) liveRows.set(id, v);
    });

    const alreadyExistsInRecords = Array.from(liveRows.values()).some((r) => {
      if (level === 'brand') return normSeg(r.brand) === normSeg(targetBrand);
      if (level === 'model') return normSeg(r.brand) === normSeg(targetBrand) && normSeg(r.model) === normSeg(targetModel);
      return normSeg(r.brand) === normSeg(targetBrand) && normSeg(r.model) === normSeg(targetModel) && normSeg(r.category) === normSeg(targetCategory);
    });

    if (alreadyExistsInRecords) {
      return res.status(409).json({ error: `Folder "${trimmedName}" already exists at this location.` });
    }

    const entry: CustomRepairFolder = {
      id: uuidv4(),
      name: trimmedName,
      level: level as 'brand' | 'model' | 'category',
      brand: targetBrand,
      model: targetModel,
      category: targetCategory,
      createdAt: new Date().toISOString(),
    };

    customRepairFoldersRegistry.set(key, entry);
    persistCustomFolders();

    await logAuditFromRequest(req, {
      action: 'CREATE_FOLDER',
      resource: 'RepairPrice',
      resourceId: entry.id,
      status: 'SUCCESS',
      details: { level: entry.level, brand: entry.brand, model: entry.model, category: entry.category },
    });

    await broadcastServerChange('RepairPrice', 'UPDATE', 'folders', entry);
    notifyRepairPricesChanged();

    return res.status(201).json(entry);
  } catch (err: any) {
    console.error('[CREATE REPAIR FOLDER ERROR]', err);
    return res.status(500).json({ error: 'Failed to create folder.' });
  }
});

// POST /api/repair-prices/rename-folder - Rename folder and update child records
router.post('/rename-folder', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    ensureFoldersHydrated();

    const { level, oldValue, newValue, brand, model } = req.body || {};
    if (!['brand', 'model', 'category'].includes(String(level))) {
      return res.status(400).json({ error: 'Valid folder level (brand, model, or category) is required.' });
    }
    if (!oldValue || !newValue || !String(newValue).trim()) {
      return res.status(400).json({ error: 'Old value and new value are required.' });
    }

    const oldClean = String(oldValue).trim();
    const newClean = String(newValue).trim();
    const parentBrand = brand ? String(brand).trim() : undefined;
    const parentModel = model ? String(model).trim() : undefined;

    if (level === 'model' && !parentBrand) {
      return res.status(400).json({ error: 'Parent brand is required when renaming a model folder.' });
    }
    if (level === 'category' && (!parentBrand || !parentModel)) {
      return res.status(400).json({ error: 'Parent brand and model are required when renaming a category folder.' });
    }

    if (oldClean === newClean) {
      return res.json({ success: true, updatedCount: 0, message: `Folder name is already "${newClean}".` });
    }

    // Resolve matching rows safely (case-insensitive, wildcard-safe)
    const { data: allRows, error: fetchErr } = await supabaseAdmin
      .from('RepairPrice')
      .select('id, brand, model, category');

    if (fetchErr) {
      console.error('[RENAME REPAIR FOLDER QUERY ERROR]', fetchErr);
      return res.status(500).json({ error: 'Failed to query repair prices for folder rename.' });
    }

    const matchScope =
      level === 'brand'
        ? { brand: oldClean }
        : level === 'model'
        ? { brand: parentBrand!, model: oldClean }
        : { brand: parentBrand!, model: parentModel!, category: oldClean };

    const matchingDbIds = (allRows || [])
      .filter((r: any) => r?.id && !deletedPriceIds.has(r.id) && matchesFolderScope(r, matchScope))
      .map((r: any) => r.id);

    const nowIso = new Date().toISOString();
    const updateFields: Record<string, any> = {
      updatedAt: nowIso,
      updatedBy: req.user?.id || null,
    };
    if (level === 'brand') updateFields.brand = newClean;
    if (level === 'model') updateFields.model = newClean;
    if (level === 'category') updateFields.category = newClean;

    for (let i = 0; i < matchingDbIds.length; i += 200) {
      const chunk = matchingDbIds.slice(i, i + 200);
      const { error: updErr } = await supabaseAdmin
        .from('RepairPrice')
        .update(updateFields)
        .in('id', chunk);

      if (updErr) {
        console.error('[RENAME REPAIR FOLDER UPDATE ERROR]', updErr);
        return res.status(500).json({ error: updErr.message || 'Failed to rename folder records in database.' });
      }
    }

    // Update overlay records consistently
    inMemoryPricesOverlay.forEach((val, id) => {
      if (!deletedPriceIds.has(id) && matchesFolderScope(val, matchScope)) {
        inMemoryPricesOverlay.set(id, { ...val, ...updateFields });
      }
    });

    // Update custom registry
    const toUpdate: { oldKey: string; entry: CustomRepairFolder }[] = [];
    customRepairFoldersRegistry.forEach((val, k) => {
      const updated = { ...val };
      let matched = false;
      if (level === 'brand' && normSeg(val.brand) === normSeg(oldClean)) {
        updated.brand = newClean;
        if (val.level === 'brand') updated.name = newClean;
        matched = true;
      } else if (level === 'model' && matchesSegment(val.model, oldClean) && normSeg(val.brand) === normSeg(parentBrand)) {
        updated.model = newClean;
        if (val.level === 'model') updated.name = newClean;
        matched = true;
      } else if (
        level === 'category' &&
        matchesSegment(val.category, oldClean) &&
        normSeg(val.brand) === normSeg(parentBrand) &&
        matchesSegment(val.model, parentModel)
      ) {
        updated.category = newClean;
        if (val.level === 'category') updated.name = newClean;
        matched = true;
      }
      if (matched) {
        toUpdate.push({ oldKey: k, entry: updated });
      }
    });

    toUpdate.forEach(({ oldKey }) => customRepairFoldersRegistry.delete(oldKey));
    toUpdate.forEach(({ entry }) => {
      customRepairFoldersRegistry.set(getFolderKey(entry.brand, entry.model, entry.category), entry);
    });
    persistCustomFolders();

    await logAuditFromRequest(req, {
      action: 'RENAME_FOLDER',
      resource: 'RepairPrice',
      status: 'SUCCESS',
      details: { level, oldValue: oldClean, newValue: newClean, brand: parentBrand || null, model: parentModel || null, updatedCount: matchingDbIds.length },
    });

    await broadcastServerChange('RepairPrice', 'UPDATE', 'folders');
    notifyRepairPricesChanged();

    return res.json({ success: true, updatedCount: matchingDbIds.length, message: `Folder renamed to "${newClean}".` });
  } catch (err: any) {
    console.error('[RENAME REPAIR FOLDER ERROR]', err);
    return res.status(500).json({ error: 'Failed to rename folder.' });
  }
});

// POST /api/repair-prices/delete-folder - Delete folder and all nested repair prices permanently
router.post('/delete-folder', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    ensureFoldersHydrated();

    const { brand, model, category } = req.body || {};
    if (!brand || !String(brand).trim()) {
      return res.status(400).json({ error: 'Brand is required to identify folder.' });
    }

    const targetScope = {
      brand: String(brand).trim(),
      model: model && String(model).trim() ? String(model).trim() : null,
      category: category && String(category).trim() ? String(category).trim() : null,
    };

    // 1. Resolve matching DB rows safely (case-insensitive & wildcard-safe)
    const { data: allRows, error: fetchErr } = await supabaseAdmin
      .from('RepairPrice')
      .select('id, brand, model, category');

    if (fetchErr) {
      console.error('[DELETE REPAIR FOLDER QUERY ERROR]', fetchErr);
      return res.status(500).json({ error: 'Failed to query folder contents for deletion.' });
    }

    const matchingDbIds = (allRows || [])
      .filter((r: any) => r?.id && !deletedPriceIds.has(r.id) && matchesFolderScope(r, targetScope))
      .map((r: any) => String(r.id));

    // 2. Delete matching rows from Supabase and check for errors (never fake success)
    const confirmedDeletedDbIds: string[] = [];
    for (let i = 0; i < matchingDbIds.length; i += 200) {
      const chunk = matchingDbIds.slice(i, i + 200);
      const { data: deletedRows, error: delErr } = await supabaseAdmin
        .from('RepairPrice')
        .delete()
        .in('id', chunk)
        .select('id');

      if (delErr) {
        console.error('[DELETE REPAIR FOLDER DB ERROR]', delErr);
        return res.status(500).json({ error: delErr.message || 'Database failed to delete folder services.' });
      }
      (deletedRows || []).forEach((d: any) => {
        if (d?.id) confirmedDeletedDbIds.push(String(d.id));
      });
    }

    // 3. Purge any matching overlay items & mark deleted IDs as tombstones
    const overlayDeletedIds: string[] = [];
    inMemoryPricesOverlay.forEach((val, id) => {
      if (matchesFolderScope(val, targetScope)) {
        overlayDeletedIds.push(id);
      }
    });

    const allRemovedIds = Array.from(new Set([...matchingDbIds, ...confirmedDeletedDbIds, ...overlayDeletedIds]));
    allRemovedIds.forEach((id) => {
      inMemoryPricesOverlay.delete(id);
      deletedPriceIds.add(id);
    });

    // 4. Clean up custom folder registry entries matching scope & persist
    const customKeysToDelete: string[] = [];
    customRepairFoldersRegistry.forEach((val, k) => {
      if (matchesFolderScope(val, targetScope)) {
        customKeysToDelete.push(k);
      }
    });
    customKeysToDelete.forEach((k) => customRepairFoldersRegistry.delete(k));
    persistCustomFolders();

    const deletedCount = allRemovedIds.length;

    await logAuditFromRequest(req, {
      action: 'DELETE_FOLDER',
      resource: 'RepairPrice',
      status: 'SUCCESS',
      details: {
        brand: targetScope.brand,
        model: targetScope.model,
        category: targetScope.category,
        deletedCount,
        removedCustomFolders: customKeysToDelete.length,
      },
    });

    await broadcastServerChange('RepairPrice', 'DELETE', 'folder', {
      brand: targetScope.brand,
      model: targetScope.model,
      category: targetScope.category,
      deletedIds: allRemovedIds,
    });
    notifyRepairPricesChanged();

    return res.json({
      success: true,
      message: deletedCount > 0 ? `Folder and ${deletedCount} nested services deleted.` : 'Folder deleted.',
      deletedCount,
      removedCustomFolders: customKeysToDelete.length,
    });
  } catch (err: any) {
    console.error('[DELETE REPAIR FOLDER ERROR]', err);
    return res.status(500).json({ error: err.message || 'Failed to delete folder.' });
  }
});

// POST /api/repair-prices/move - Relocate services or folder contents
router.post('/move', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    ensureFoldersHydrated();

    const { serviceIds, source, destination } = req.body || {};
    if (!destination || !destination.brand || !String(destination.brand).trim()) {
      return res.status(400).json({ error: 'Destination brand is required.' });
    }

    const hasServiceIds = Array.isArray(serviceIds) && serviceIds.length > 0;
    const hasSourceBrand = Boolean(source && source.brand && String(source.brand).trim());
    if (!hasServiceIds && !hasSourceBrand) {
      return res.status(400).json({ error: 'Specify services or a source folder to move.' });
    }

    const destBrand = String(destination.brand).trim();
    const destModel = destination.model && String(destination.model).trim() ? String(destination.model).trim() : null;
    const destCategory = destination.category && String(destination.category).trim() ? String(destination.category).trim() : null;

    const nowIso = new Date().toISOString();
    // RepairPrice.model and RepairPrice.category are NOT NULL in DB; only overwrite when destination specifies them
    const updatePayload: Record<string, any> = {
      brand: destBrand,
      updatedAt: nowIso,
      updatedBy: req.user?.id || null,
    };
    if (destModel) updatePayload.model = destModel;
    if (destCategory) updatePayload.category = destCategory;

    let targetIds: string[] = [];

    if (hasServiceIds) {
      targetIds = serviceIds.map((id: any) => String(id).trim()).filter(Boolean);
    } else if (hasSourceBrand) {
      const sourceScope = {
        brand: String(source.brand).trim(),
        model: source.model && String(source.model).trim() ? String(source.model).trim() : null,
        category: source.category && String(source.category).trim() ? String(source.category).trim() : null,
      };
      const { data: allRows, error: fetchErr } = await supabaseAdmin
        .from('RepairPrice')
        .select('id, brand, model, category');
      if (fetchErr) {
        console.error('[MOVE REPAIR SERVICES QUERY ERROR]', fetchErr);
        return res.status(500).json({ error: 'Failed to load items to relocate.' });
      }
      targetIds = (allRows || [])
        .filter((r: any) => r?.id && !deletedPriceIds.has(r.id) && matchesFolderScope(r, sourceScope))
        .map((r: any) => String(r.id));

      inMemoryPricesOverlay.forEach((val, id) => {
        if (!deletedPriceIds.has(id) && matchesFolderScope(val, sourceScope) && !targetIds.includes(id)) {
          targetIds.push(id);
        }
      });

      // Migrate matching empty/custom folders too
      const foldersToMigrate: { oldKey: string; entry: CustomRepairFolder }[] = [];
      customRepairFoldersRegistry.forEach((val, k) => {
        if (matchesFolderScope(val, sourceScope)) {
          const nextEntry: CustomRepairFolder = {
            ...val,
            brand: destBrand,
            model: destModel ?? val.model,
            category: destCategory ?? val.category,
          };
          foldersToMigrate.push({ oldKey: k, entry: nextEntry });
        }
      });
      foldersToMigrate.forEach(({ oldKey }) => customRepairFoldersRegistry.delete(oldKey));
      foldersToMigrate.forEach(({ entry }) => {
        customRepairFoldersRegistry.set(getFolderKey(entry.brand, entry.model, entry.category), entry);
      });
      if (foldersToMigrate.length > 0) {
        persistCustomFolders();
      }
    }

    for (let i = 0; i < targetIds.length; i += 200) {
      const chunk = targetIds.slice(i, i + 200);
      const { error: moveErr } = await supabaseAdmin
        .from('RepairPrice')
        .update(updatePayload)
        .in('id', chunk);

      if (moveErr) {
        console.error('[MOVE REPAIR SERVICES DB ERROR]', moveErr);
        return res.status(500).json({ error: moveErr.message || 'Failed to move services in database.' });
      }
    }

    // Keep overlay synced
    targetIds.forEach((id) => {
      if (inMemoryPricesOverlay.has(id)) {
        inMemoryPricesOverlay.set(id, { ...inMemoryPricesOverlay.get(id), ...updatePayload });
      }
    });

    await logAuditFromRequest(req, {
      action: 'MOVE_SERVICES',
      resource: 'RepairPrice',
      status: 'SUCCESS',
      details: { movedCount: targetIds.length, destination: { brand: destBrand, model: destModel, category: destCategory } },
    });

    await broadcastServerChange('RepairPrice', 'UPDATE', 'relocate');
    notifyRepairPricesChanged();

    return res.json({ success: true, movedCount: targetIds.length, message: 'Services relocated successfully.' });
  } catch (err: any) {
    console.error('[MOVE REPAIR SERVICES ERROR]', err);
    return res.status(500).json({ error: 'Failed to move services.' });
  }
});

// ==========================================
// 2. GET /api/public/repair-prices & GET /api/repair-prices
// ==========================================
const handleGetPrices = async (req: Request, res: Response) => {
  try {
    const { brand, model, category, search, status, deviceType } = req.query;
    const isPublic = req.path.includes('/public/') || req.baseUrl.includes('/public');

    const computePrices = async () => {
      let query = supabaseAdmin.from('RepairPrice').select('*');

      if (status && status !== 'ALL') {
        query = query.eq('status', String(status));
      } else if (isPublic) {
        query = query.eq('status', 'ACTIVE');
      }

      if (brand && brand !== 'ALL') query = query.eq('brand', String(brand));
      if (model && model !== 'ALL') query = query.eq('model', String(model));
      if (category && category !== 'ALL') query = query.eq('category', String(category));

      if (search) {
        const safeSearch = sanitizePostgrestLikeTerm(search, 120);
        if (safeSearch) {
          query = query.or(`brand.ilike.%${safeSearch}%,model.ilike.%${safeSearch}%,serviceName.ilike.%${safeSearch}%,category.ilike.%${safeSearch}%,problem.ilike.%${safeSearch}%`);
        }
      }

      const { data: queriedPrices, error } = await query.order('brand', { ascending: true }).order('model', { ascending: true });

      if (error && !isDevPermissionFallbackError(error)) {
        throw error;
      }
      const rawPrices = error ? [] : queriedPrices;

      // Merge in-memory overlay excluding permanently deleted IDs
      const existingMap = new Map<string, any>();
      (rawPrices || []).forEach((p: any) => {
        if (!deletedPriceIds.has(p.id)) {
          existingMap.set(p.id, p);
        }
      });

      inMemoryPricesOverlay.forEach((val, id) => {
        if (!deletedPriceIds.has(id)) {
          existingMap.set(id, { ...(existingMap.get(id) || {}), ...val });
        }
      });

      let allMerged = Array.from(existingMap.values());
      if (brand && brand !== 'ALL') allMerged = allMerged.filter((p) => normSeg(p.brand) === normSeg(String(brand)));
      if (model && model !== 'ALL') allMerged = allMerged.filter((p) => normSeg(p.model) === normSeg(String(model)));
      if (category && category !== 'ALL') allMerged = allMerged.filter((p) => normSeg(p.category) === normSeg(String(category)));
      if (status && status !== 'ALL') {
        allMerged = allMerged.filter((p) => p.status === String(status));
      } else if (isPublic) {
        allMerged = allMerged.filter((p) => p.status === 'ACTIVE');
      }
      if (search) {
        const tokens = String(search).toLowerCase().trim().split(/\s+/).filter(Boolean);
        allMerged = allMerged.filter((p) => {
          const haystack = [p.brand, p.model, p.variant, p.serviceName, p.category, p.problem, p.description]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return tokens.every((t) => haystack.includes(t));
        });
      }

      let parsedPrices = allMerged.map((item: any) => parseServiceItem(item, isPublic));

      // Optional deviceType filtering
      if (deviceType && deviceType !== 'ALL' && deviceType !== 'all') {
        const targetDevice = String(deviceType).toLowerCase().trim();
        parsedPrices = parsedPrices.filter((item: any) => {
          const itemType = (item.deviceType || 'Smartphone').toLowerCase();
          if (targetDevice === 'tablet') {
            return itemType === 'tablet' || itemType === 'ipad';
          }
          if (targetDevice === 'tv' || targetDevice === 'smart tv') {
            return itemType === 'smart tv' || itemType === 'tv';
          }
          return itemType === targetDevice;
        });
      }

      return parsedPrices;
    };

    if (isPublic) {
      const cacheKey = `repair-prices:${String(brand || '')}:${String(model || '')}:${String(category || '')}:${String(deviceType || '')}:${String(search || '').slice(0, 80)}:${String(status || '')}`;
      const { value: parsedPrices, status: cacheStatus } = await serverCache.getOrSet(
        cacheKey,
        { namespace: 'repair-prices', ttlMs: 30_000, staleTtlMs: 120_000 },
        computePrices
      );
      return sendJsonWithEtag(req, res, parsedPrices, {
        cacheControl: 'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
        cacheStatus,
      });
    }

    const parsedPrices = await computePrices();
    res.setHeader('Cache-Control', 'private, no-cache');
    return res.json(parsedPrices);
  } catch (err: any) {
    console.error('[REPAIR PRICES GET ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve repair pricing directory.' });
  }
};

router.get('/', handleGetPrices);

// 2. POST /api/repair-prices
router.post('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const {
      brand,
      model,
      variant = 'Standard',
      category,
      problem,
      serviceName,
      description,
      price,
      originalPrice,
      rating,
      ratingCount,
      deviceType,
      icon,
      priceType = 'FIXED',
      status = 'ACTIVE',
      notes,
      estimatedTime = '1-2 Hours',
    } = req.body || {};

    if (!brand || !String(brand).trim() || !model || !String(model).trim() || !serviceName || !String(serviceName).trim()) {
      return res.status(400).json({ error: 'Brand, model, and service name are required.' });
    }

    const normalizedPriceType = ALLOWED_PRICE_TYPES.has(String(priceType)) ? String(priceType) : 'FIXED';
    const normalizedStatus = ALLOWED_STATUSES.has(String(status)) ? String(status) : 'ACTIVE';
    const numericPrice = price !== undefined && price !== null && String(price).trim() !== '' ? Number(price) : 0;
    if (Number.isNaN(numericPrice) || numericPrice < 0) {
      return res.status(400).json({ error: 'Price must be a non-negative number.' });
    }
    if ((normalizedPriceType === 'FIXED' || normalizedPriceType === 'STARTING_FROM') && (price === undefined || price === null || String(price).trim() === '')) {
      return res.status(400).json({ error: 'Price is required for Fixed and Starting From pricing types.' });
    }
    if (originalPrice !== undefined && originalPrice !== null && String(originalPrice).trim() !== '' && (Number.isNaN(Number(originalPrice)) || Number(originalPrice) < 0)) {
      return res.status(400).json({ error: 'Original price must be a non-negative number.' });
    }
    if (rating !== undefined && rating !== null && String(rating).trim() !== '' && (Number.isNaN(Number(rating)) || Number(rating) < 1 || Number(rating) > 5)) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    }

    const serializedNotes = serializeServiceNotes(notes, {
      originalPrice,
      rating,
      ratingCount,
      deviceType,
      icon,
    });

    const nowIso = new Date().toISOString();
    const newPrice: any = {
      id: uuidv4(),
      brand: String(brand).trim(),
      model: String(model).trim(),
      variant: variant && String(variant).trim() ? String(variant).trim() : 'Standard',
      category: category && String(category).trim() ? String(category).trim() : 'General',
      problem: problem && String(problem).trim() ? String(problem).trim() : String(serviceName).trim(),
      serviceName: String(serviceName).trim(),
      description: description && String(description).trim() ? String(description).trim() : null,
      price: numericPrice,
      priceType: normalizedPriceType,
      status: normalizedStatus,
      notes: serializedNotes,
      estimatedTime: estimatedTime && String(estimatedTime).trim() ? String(estimatedTime).trim() : '1-2 Hours',
      createdBy: req.user?.id || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const { data: created, error } = await supabaseAdmin.from('RepairPrice').insert([newPrice]).select('*').single();
    if (error || !created) {
      console.error('[CREATE REPAIR PRICE DB ERROR]', error);
      return res.status(500).json({ error: error?.message || 'Failed to save repair price to database.' });
    }

    inMemoryPricesOverlay.set(created.id, created);
    deletedPriceIds.delete(created.id);

    const parsedCreated = parseServiceItem(created, false);

    await logAuditFromRequest(req, {
      action: 'CREATE',
      resource: 'RepairPrice',
      resourceId: created.id,
      status: 'SUCCESS',
      details: { brand: created.brand, model: created.model, category: created.category, serviceName: created.serviceName, price: created.price },
    });

    await broadcastServerChange('RepairPrice', 'CREATE', created.id, parsedCreated);
    notifyRepairPricesChanged();

    return res.status(201).json(parsedCreated);
  } catch (err: any) {
    console.error('[CREATE REPAIR PRICE ERROR]', err);
    return res.status(500).json({ error: 'Failed to save repair price.' });
  }
});

// 3. PUT /api/repair-prices/:id & PATCH /api/repair-prices/:id
const handleUpdatePrice = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const raw = req.body || {};

    const updatePayload: Record<string, any> = {};
    if (raw.brand !== undefined) {
      const b = String(raw.brand).trim();
      if (!b) return res.status(400).json({ error: 'Brand cannot be empty.' });
      updatePayload.brand = b;
    }
    if (raw.model !== undefined) {
      const m = String(raw.model).trim();
      if (!m) return res.status(400).json({ error: 'Model cannot be empty.' });
      updatePayload.model = m;
    }
    if (raw.variant !== undefined) {
      updatePayload.variant = raw.variant && String(raw.variant).trim() ? String(raw.variant).trim() : null;
    }
    if (raw.category !== undefined) {
      const c = String(raw.category).trim();
      if (!c) return res.status(400).json({ error: 'Category cannot be empty.' });
      updatePayload.category = c;
    }
    if (raw.serviceName !== undefined) {
      const s = String(raw.serviceName).trim();
      if (!s) return res.status(400).json({ error: 'Service name cannot be empty.' });
      updatePayload.serviceName = s;
    }
    if (raw.problem !== undefined) {
      const p = String(raw.problem).trim();
      if (p) updatePayload.problem = p;
    }
    if (raw.description !== undefined) {
      updatePayload.description = raw.description && String(raw.description).trim() ? String(raw.description).trim() : null;
    }
    if (raw.estimatedTime !== undefined) {
      updatePayload.estimatedTime = raw.estimatedTime && String(raw.estimatedTime).trim() ? String(raw.estimatedTime).trim() : null;
    }
    if (raw.priceType !== undefined) {
      if (!ALLOWED_PRICE_TYPES.has(String(raw.priceType))) {
        return res.status(400).json({ error: 'Invalid price type.' });
      }
      updatePayload.priceType = String(raw.priceType);
    }
    if (raw.status !== undefined) {
      if (!ALLOWED_STATUSES.has(String(raw.status))) {
        return res.status(400).json({ error: 'Invalid service status.' });
      }
      updatePayload.status = String(raw.status);
    }
    if (raw.price !== undefined) {
      const num = Number(raw.price);
      if (Number.isNaN(num) || num < 0) {
        return res.status(400).json({ error: 'Price must be a non-negative number.' });
      }
      updatePayload.price = num;
    }
    if (raw.originalPrice !== undefined && raw.originalPrice !== null && String(raw.originalPrice).trim() !== '' && (Number.isNaN(Number(raw.originalPrice)) || Number(raw.originalPrice) < 0)) {
      return res.status(400).json({ error: 'Original price must be a non-negative number.' });
    }
    if (raw.rating !== undefined && raw.rating !== null && String(raw.rating).trim() !== '' && (Number.isNaN(Number(raw.rating)) || Number(raw.rating) < 1 || Number(raw.rating) > 5)) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    }

    const hasMeta =
      raw.originalPrice !== undefined ||
      raw.rating !== undefined ||
      raw.ratingCount !== undefined ||
      raw.deviceType !== undefined ||
      raw.icon !== undefined;

    if (hasMeta || raw.notes !== undefined) {
      let baseNotes = raw.notes;
      if (baseNotes === undefined) {
        const existingMem = inMemoryPricesOverlay.get(id);
        if (existingMem?.notes !== undefined) {
          baseNotes = existingMem.notes;
        } else {
          const { data: current } = await supabaseAdmin.from('RepairPrice').select('notes').eq('id', id).maybeSingle();
          baseNotes = current?.notes || '';
        }
      }
      updatePayload.notes = serializeServiceNotes(baseNotes, {
        originalPrice: raw.originalPrice,
        rating: raw.rating,
        ratingCount: raw.ratingCount,
        deviceType: raw.deviceType,
        icon: raw.icon,
      });
    }

    updatePayload.updatedAt = new Date().toISOString();
    updatePayload.updatedBy = req.user?.id || null;

    const { data: updated, error } = await supabaseAdmin
      .from('RepairPrice')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      console.error('[UPDATE REPAIR PRICE DB ERROR]', error);
      return res.status(500).json({ error: error.message || 'Failed to update price item.' });
    }
    if (!updated) {
      return res.status(404).json({ error: 'Repair price item not found.' });
    }

    inMemoryPricesOverlay.set(id, updated);
    deletedPriceIds.delete(id);

    const parsedUpdated = parseServiceItem(updated, false);

    await logAuditFromRequest(req, {
      action: 'UPDATE',
      resource: 'RepairPrice',
      resourceId: id,
      status: 'SUCCESS',
      details: { brand: updated.brand, model: updated.model, serviceName: updated.serviceName, price: updated.price, status: updated.status },
    });

    await broadcastServerChange('RepairPrice', 'UPDATE', id, parsedUpdated);
    notifyRepairPricesChanged();

    return res.json(parsedUpdated);
  } catch (err: any) {
    console.error('[UPDATE REPAIR PRICE ERROR]', err);
    return res.status(500).json({ error: 'Failed to update price item.' });
  }
};

router.put('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), handleUpdatePrice);
router.patch('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), handleUpdatePrice);

// 4. PATCH /api/repair-prices/:id/toggle-status
router.patch('/:id/toggle-status', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('RepairPrice')
      .select('id, status')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      console.error('[TOGGLE REPAIR PRICE FETCH ERROR]', fetchErr);
      return res.status(500).json({ error: 'Failed to look up service status.' });
    }

    const existingStatus = existing?.status || inMemoryPricesOverlay.get(id)?.status;
    if (!existing || !existingStatus || deletedPriceIds.has(id)) {
      return res.status(404).json({ error: 'Price item not found.' });
    }

    const newStatus = existingStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('RepairPrice')
      .update({ status: newStatus, updatedAt: new Date().toISOString(), updatedBy: req.user?.id || null })
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (updateErr) {
      console.error('[TOGGLE REPAIR PRICE UPDATE ERROR]', updateErr);
      return res.status(500).json({ error: updateErr.message || 'Failed to toggle status.' });
    }
    if (!updated) {
      return res.status(404).json({ error: 'Price item not found.' });
    }

    inMemoryPricesOverlay.set(id, updated);

    const parsedUpdated = parseServiceItem(updated, false);

    await logAuditFromRequest(req, {
      action: 'TOGGLE_STATUS',
      resource: 'RepairPrice',
      resourceId: id,
      status: 'SUCCESS',
      details: { previousStatus: existingStatus, newStatus },
    });

    await broadcastServerChange('RepairPrice', 'UPDATE', id, parsedUpdated);
    notifyRepairPricesChanged();

    return res.json(parsedUpdated);
  } catch (err: any) {
    console.error('[TOGGLE REPAIR PRICE ERROR]', err);
    return res.status(500).json({ error: 'Failed to toggle status.' });
  }
});

// 5. DELETE /api/repair-prices/:id
router.delete('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: deleted, error } = await supabaseAdmin
      .from('RepairPrice')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) {
      console.error('[DELETE REPAIR PRICE DB ERROR]', error);
      return res.status(500).json({ error: error.message || 'Failed to delete repair price from database.' });
    }

    const existedInOverlay = inMemoryPricesOverlay.has(id);
    if ((!deleted || deleted.length === 0) && !existedInOverlay) {
      return res.status(404).json({ error: 'Repair price item not found.' });
    }

    inMemoryPricesOverlay.delete(id);
    deletedPriceIds.add(id);

    await logAuditFromRequest(req, {
      action: 'DELETE',
      resource: 'RepairPrice',
      resourceId: id,
      status: 'SUCCESS',
    });

    await broadcastServerChange('RepairPrice', 'DELETE', id);
    notifyRepairPricesChanged();

    return res.json({ success: true, message: 'Repair price deleted.' });
  } catch (err: any) {
    console.error('[DELETE REPAIR PRICE ERROR]', err);
    return res.status(500).json({ error: 'Failed to delete price record.' });
  }
});

// 6. POST /api/repair-prices/bulk-delete
router.post('/bulk-delete', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const rawIds = req.body?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return res.status(400).json({ error: 'At least one service ID must be specified.' });
    }
    const ids = Array.from(new Set(rawIds.map((id: unknown) => String(id).trim()).filter(Boolean)));
    if (ids.length === 0) {
      return res.status(400).json({ error: 'No valid service IDs specified.' });
    }

    let dbDeletedCount = 0;
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const { data: deletedRows, error } = await supabaseAdmin
        .from('RepairPrice')
        .delete()
        .in('id', chunk)
        .select('id');

      if (error) {
        console.error('[BULK DELETE REPAIR PRICES DB ERROR]', error);
        return res.status(500).json({ error: error.message || 'Failed to bulk delete repair prices.' });
      }
      dbDeletedCount += deletedRows?.length || 0;
    }

    ids.forEach((id) => {
      inMemoryPricesOverlay.delete(id);
      deletedPriceIds.add(id);
    });

    await logAuditFromRequest(req, {
      action: 'BULK_DELETE',
      resource: 'RepairPrice',
      status: 'SUCCESS',
      details: { requestedCount: ids.length, deletedCount: dbDeletedCount || ids.length },
    });

    for (const id of ids) {
      await broadcastServerChange('RepairPrice', 'DELETE', id);
    }
    notifyRepairPricesChanged();

    return res.json({
      success: true,
      deletedCount: dbDeletedCount || ids.length,
      message: `Deleted ${dbDeletedCount || ids.length} price items.`,
    });
  } catch (err: any) {
    console.error('[BULK DELETE REPAIR PRICES ERROR]', err);
    return res.status(500).json({ error: 'Failed to process bulk delete.' });
  }
});

export default router;
