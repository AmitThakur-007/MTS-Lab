import { Router, Request, Response } from 'express';
import multer from 'multer';
import { broadcastServerChange } from '../services/realtimeSync';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { logAuditFromRequest } from '../services/auditService';
import { sanitizeServiceDescription } from '../../../src/lib/warrantyPolicy';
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

// In-memory persistent registry for custom repair price folders
interface CustomRepairFolder {
  id?: string;
  name: string;
  level: 'brand' | 'model' | 'category';
  brand: string;
  model: string | null;
  category: string | null;
}

const customRepairFoldersRegistry = new Map<string, CustomRepairFolder>();
const inMemoryPricesOverlay = new Map<string, any>();
const deletedPriceIds = new Set<string>();

function getFolderKey(brand: string, model?: string | null, category?: string | null): string {
  return `${(brand || '').trim().toLowerCase()}|${(model || '').trim().toLowerCase()}|${(category || '').trim().toLowerCase()}`;
}

const priceChangeListeners: Array<() => void> = [];
export function onRepairPricesChanged(fn: () => void) {
  priceChangeListeners.push(fn);
}
export function notifyRepairPricesChanged() {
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

// GET /api/repair-prices/export
router.get('/export', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const rawFormat = String(req.query.format || 'xlsx').toLowerCase();
    const format: ExportFormat = rawFormat === 'csv' ? 'csv' : 'xlsx';
    const scope = String(req.query.scope || 'all').toLowerCase() as ExportScope;
    const statusParam = String(req.query.status || 'ALL').toUpperCase();
    const searchParam = String(req.query.search || '').trim();
    const sortBy = String(req.query.sortBy || 'name');

    const selectedBrands = parseCommaOrArrayParam(req.query.brands);
    const selectedModels = parseCommaOrArrayParam(req.query.models);
    const selectedCategories = parseCommaOrArrayParam(req.query.categories);
    const selectedIds = new Set(parseCommaOrArrayParam(req.query.ids));

    const currentBrand = String(req.query.currentBrand || '').trim();
    const currentModel = String(req.query.currentModel || '').trim();
    const currentCategory = String(req.query.currentCategory || '').trim();

    let records = await loadAllRepairPricesSnapshot(getOverlayContext());

    // Status filter
    if (statusParam === 'ACTIVE' || statusParam === 'INACTIVE') {
      records = records.filter((r) => String(r.status || 'ACTIVE').toUpperCase() === statusParam);
    }

    // Scope filter
    if (scope === 'selected') {
      if (selectedIds.size === 0) {
        return res.status(400).json({ error: 'No selected records specified for export.' });
      }
      records = records.filter((r) => selectedIds.has(String(r.id)));
    } else if (scope === 'brands') {
      if (selectedBrands.length === 0) {
        return res.status(400).json({ error: 'Select at least one brand to export.' });
      }
      const brandSet = new Set(selectedBrands.map((b) => b.toLowerCase()));
      records = records.filter((r) => brandSet.has(String(r.brand || '').trim().toLowerCase()));
    } else if (scope === 'models') {
      if (selectedModels.length === 0) {
        return res.status(400).json({ error: 'Select at least one model to export.' });
      }
      const modelSet = new Set(selectedModels.map((m) => m.toLowerCase()));
      records = records.filter((r) => {
        const modelOnly = String(r.model || '').trim().toLowerCase();
        const brandModel = `${String(r.brand || '').trim()}::${String(r.model || '').trim()}`.toLowerCase();
        return modelSet.has(modelOnly) || modelSet.has(brandModel);
      });
    } else if (scope === 'categories') {
      if (selectedCategories.length === 0) {
        return res.status(400).json({ error: 'Select at least one service category to export.' });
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

    // Apply matching sort order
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

    await logAuditFromRequest(req, {
      action: 'EXPORT',
      resource: 'RepairPrice',
      status: 'SUCCESS',
      details: {
        format,
        scope,
        statusFilter: statusParam,
        recordCount: records.length,
        filename: exported.filename,
      },
    });

    return sendSpreadsheetBuffer(res, exported, format);
  } catch (err: any) {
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
      const parsed = parseSpreadsheetBuffer(req.file.buffer, validatedFile.ext, mode);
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

// GET /api/repair-prices/folders
router.get('/folders', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { data: prices } = await supabaseAdmin
      .from('RepairPrice')
      .select('brand, model, category')
      .not('brand', 'is', null);

    const folderMap = new Map<string, CustomRepairFolder>();

    // 1. Add all custom registered folders first
    customRepairFoldersRegistry.forEach((folder, key) => {
      folderMap.set(key, folder);
    });

    // 2. Add all unique folder combinations from items in database
    (prices || []).forEach((item: any) => {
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

    const foldersArray = Array.from(folderMap.values());
    return res.json(foldersArray);
  } catch (err: any) {
    console.error('[REPAIR PRICES GET FOLDERS ERROR]', err);
    return res.json(Array.from(customRepairFoldersRegistry.values()));
  }
});

// POST /api/repair-prices/folders - Create/register new brand, model or category folder
router.post('/folders', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { name, level = 'brand', brand, model, category } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Folder name is required.' });
    }

    const trimmedName = name.trim();
    const targetBrand = (level === 'brand' ? trimmedName : brand ? brand.trim() : trimmedName);
    const targetModel = (level === 'model' ? trimmedName : model && model.trim() ? model.trim() : null);
    const targetCategory = (level === 'category' ? trimmedName : category && category.trim() ? category.trim() : null);

    const key = getFolderKey(targetBrand, targetModel, targetCategory);
    const entry: CustomRepairFolder = {
      id: uuidv4(),
      name: trimmedName,
      level: level as any,
      brand: targetBrand,
      model: targetModel,
      category: targetCategory,
    };

    customRepairFoldersRegistry.set(key, entry);

    return res.status(201).json(entry);
  } catch (err: any) {
    console.error('[CREATE REPAIR FOLDER ERROR]', err);
    return res.status(500).json({ error: 'Failed to create folder.' });
  }
});

// POST /api/repair-prices/rename-folder - Rename folder and update child records
router.post('/rename-folder', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { level, oldValue, newValue, brand, model } = req.body;
    if (!oldValue || !newValue || !newValue.trim()) {
      return res.status(400).json({ error: 'Old value and new value are required.' });
    }

    const oldClean = oldValue.trim();
    const newClean = newValue.trim();

    // Update in database records
    if (level === 'brand') {
      await supabaseAdmin.from('RepairPrice').update({ brand: newClean, updatedAt: new Date().toISOString() }).eq('brand', oldClean);
    } else if (level === 'model') {
      let query = supabaseAdmin.from('RepairPrice').update({ model: newClean, updatedAt: new Date().toISOString() }).eq('model', oldClean);
      if (brand) query = query.eq('brand', brand.trim());
      await query;
    } else if (level === 'category') {
      let query = supabaseAdmin.from('RepairPrice').update({ category: newClean, updatedAt: new Date().toISOString() }).eq('category', oldClean);
      if (brand) query = query.eq('brand', brand.trim());
      if (model) query = query.eq('model', model.trim());
      await query;
    }

    // Update custom registry
    const toUpdate: { oldKey: string; entry: CustomRepairFolder }[] = [];
    customRepairFoldersRegistry.forEach((val, k) => {
      let matched = false;
      const updated = { ...val };
      if (level === 'brand' && val.brand.toLowerCase() === oldClean.toLowerCase()) {
        updated.brand = newClean;
        if (val.level === 'brand') updated.name = newClean;
        matched = true;
      } else if (level === 'model' && val.model && val.model.toLowerCase() === oldClean.toLowerCase()) {
        if (!brand || val.brand.toLowerCase() === brand.toLowerCase()) {
          updated.model = newClean;
          if (val.level === 'model') updated.name = newClean;
          matched = true;
        }
      } else if (level === 'category' && val.category && val.category.toLowerCase() === oldClean.toLowerCase()) {
        if (!brand || val.brand.toLowerCase() === brand.toLowerCase()) {
          if (!model || (val.model && val.model.toLowerCase() === model.toLowerCase())) {
            updated.category = newClean;
            if (val.level === 'category') updated.name = newClean;
            matched = true;
          }
        }
      }
      if (matched) {
        toUpdate.push({ oldKey: k, entry: updated });
      }
    });

    toUpdate.forEach(({ oldKey, entry }) => {
      customRepairFoldersRegistry.delete(oldKey);
      customRepairFoldersRegistry.set(getFolderKey(entry.brand, entry.model, entry.category), entry);
    });

    await broadcastServerChange('RepairPrice', 'UPDATE', 'folders');
    notifyRepairPricesChanged();

    return res.json({ success: true, message: `Folder renamed to "${newClean}".` });
  } catch (err: any) {
    console.error('[RENAME REPAIR FOLDER ERROR]', err);
    return res.status(500).json({ error: 'Failed to rename folder.' });
  }
});

// POST /api/repair-prices/delete-folder - Delete folder and nested repair prices
router.post('/delete-folder', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { brand, model, category } = req.body;
    if (!brand) {
      return res.status(400).json({ error: 'Brand is required to identify folder.' });
    }

    let query = supabaseAdmin.from('RepairPrice').delete().eq('brand', brand.trim());
    if (model) query = query.eq('model', model.trim());
    if (category) query = query.eq('category', category.trim());

    const { data: deleted, error } = await query.select('id');
    const deletedCount = (deleted && deleted.length) || 0;

    // Clean up registry
    const toDelete: string[] = [];
    customRepairFoldersRegistry.forEach((val, k) => {
      if (val.brand.toLowerCase() === brand.toLowerCase().trim()) {
        if (!model || (val.model && val.model.toLowerCase() === model.toLowerCase().trim())) {
          if (!category || (val.category && val.category.toLowerCase() === category.toLowerCase().trim())) {
            toDelete.push(k);
          }
        }
      }
    });
    toDelete.forEach((k) => customRepairFoldersRegistry.delete(k));

    await broadcastServerChange('RepairPrice', 'DELETE', 'folder');
    notifyRepairPricesChanged();

    return res.json({ success: true, message: 'Folder deleted.', deletedCount });
  } catch (err: any) {
    console.error('[DELETE REPAIR FOLDER ERROR]', err);
    return res.status(500).json({ error: 'Failed to delete folder.' });
  }
});

// POST /api/repair-prices/move - Relocate services or folder contents
router.post('/move', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { serviceIds, source, destination } = req.body;
    if (!destination || !destination.brand) {
      return res.status(400).json({ error: 'Destination brand is required.' });
    }

    const destBrand = destination.brand.trim();
    const destModel = destination.model ? destination.model.trim() : null;
    const destCategory = destination.category ? destination.category.trim() : null;

    const updatePayload: any = {
      brand: destBrand,
      updatedAt: new Date().toISOString(),
    };
    if (destModel !== undefined) updatePayload.model = destModel;
    if (destCategory !== undefined) updatePayload.category = destCategory;

    if (serviceIds && Array.isArray(serviceIds) && serviceIds.length > 0) {
      await supabaseAdmin.from('RepairPrice').update(updatePayload).in('id', serviceIds);
    } else if (source && source.brand) {
      let query = supabaseAdmin.from('RepairPrice').update(updatePayload).eq('brand', source.brand.trim());
      if (source.model) query = query.eq('model', source.model.trim());
      if (source.category) query = query.eq('category', source.category.trim());
      await query;
    }

    await broadcastServerChange('RepairPrice', 'UPDATE', 'relocate');
    notifyRepairPricesChanged();

    return res.json({ success: true, message: 'Services relocated successfully.' });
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
      const s = String(search).trim();
      query = query.or(`brand.ilike.%${s}%,model.ilike.%${s}%,serviceName.ilike.%${s}%,category.ilike.%${s}%,problem.ilike.%${s}%`);
    }

    const { data: rawPrices, error } = await query.order('brand', { ascending: true }).order('model', { ascending: true });

    if (error) {
      console.error('[REPAIR PRICES GET ERROR]', error);
      return res.status(500).json({ error: 'Failed to fetch repair prices.' });
    }

    // Merge in-memory overlay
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
    if (brand && brand !== 'ALL') allMerged = allMerged.filter((p) => (p.brand || '').toLowerCase() === String(brand).toLowerCase());
    if (model && model !== 'ALL') allMerged = allMerged.filter((p) => (p.model || '').toLowerCase() === String(model).toLowerCase());
    if (category && category !== 'ALL') allMerged = allMerged.filter((p) => (p.category || '').toLowerCase() === String(category).toLowerCase());
    if (status && status !== 'ALL') {
      allMerged = allMerged.filter((p) => p.status === String(status));
    } else if (isPublic) {
      allMerged = allMerged.filter((p) => p.status === 'ACTIVE');
    }
    if (search) {
      const s = String(search).toLowerCase().trim();
      allMerged = allMerged.filter((p) =>
        (p.brand || '').toLowerCase().includes(s) ||
        (p.model || '').toLowerCase().includes(s) ||
        (p.serviceName || '').toLowerCase().includes(s) ||
        (p.category || '').toLowerCase().includes(s) ||
        (p.problem || '').toLowerCase().includes(s)
      );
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

    if (isPublic) {
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    } else {
      res.setHeader('Cache-Control', 'private, no-cache');
    }
    return res.json(parsedPrices);
  } catch (err: any) {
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
    } = req.body;

    if (!brand || !model || !serviceName || price === undefined) {
      return res.status(400).json({ error: 'Brand, model, service name, and price are required.' });
    }

    const serializedNotes = serializeServiceNotes(notes, {
      originalPrice,
      rating,
      ratingCount,
      deviceType,
      icon,
    });

    const newPrice: any = {
      id: uuidv4(),
      brand: brand.trim(),
      model: model.trim(),
      variant: variant ? variant.trim() : 'Standard',
      category: category ? category.trim() : 'General',
      problem: problem ? problem.trim() : serviceName.trim(),
      serviceName: serviceName.trim(),
      description: description ? description.trim() : null,
      price: parseFloat(price) || 0,
      priceType,
      status,
      notes: serializedNotes,
      estimatedTime: estimatedTime || '1-2 Hours',
      createdBy: req.user?.id || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    let finalItem = newPrice;
    try {
      const { data: created, error } = await supabaseAdmin.from('RepairPrice').insert([newPrice]).select('*').single();
      if (!error && created) {
        finalItem = created;
      }
    } catch (_) {}

    inMemoryPricesOverlay.set(finalItem.id, finalItem);
    deletedPriceIds.delete(finalItem.id);

    const parsedCreated = parseServiceItem(finalItem, false);
    await broadcastServerChange('RepairPrice', 'CREATE', finalItem.id, parsedCreated);
    notifyRepairPricesChanged();

    return res.status(201).json(parsedCreated);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to save repair price.' });
  }
});

// 3. PUT /api/repair-prices/:id & PATCH /api/repair-prices/:id
const handleUpdatePrice = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const body = { ...req.body };
    delete body.id;

    // Check if metadata fields are passed
    const hasMeta = (
      body.originalPrice !== undefined ||
      body.rating !== undefined ||
      body.ratingCount !== undefined ||
      body.deviceType !== undefined ||
      body.icon !== undefined
    );

    let notesToSave = body.notes;
    if (hasMeta) {
      // If notes wasn't sent, fetch current notes
      if (notesToSave === undefined) {
        const existingMem = inMemoryPricesOverlay.get(id);
        if (existingMem?.notes) {
          notesToSave = existingMem.notes;
        } else {
          try {
            const { data: current } = await supabaseAdmin.from('RepairPrice').select('notes').eq('id', id).single();
            notesToSave = current?.notes || '';
          } catch (_) {}
        }
      }
      notesToSave = serializeServiceNotes(notesToSave, {
        originalPrice: body.originalPrice,
        rating: body.rating,
        ratingCount: body.ratingCount,
        deviceType: body.deviceType,
        icon: body.icon,
      });
      body.notes = notesToSave;
    }

    // Strip unmapped fields before sending to Supabase
    delete body.originalPrice;
    delete body.rating;
    delete body.ratingCount;
    delete body.deviceType;
    delete body.icon;

    if (body.price !== undefined) {
      body.price = parseFloat(body.price) || 0;
    }

    body.updatedAt = new Date().toISOString();
    body.updatedBy = req.user?.id || null;

    let finalItem: any = null;
    try {
      const { data: updated, error } = await supabaseAdmin
        .from('RepairPrice')
        .update(body)
        .eq('id', id)
        .select('*')
        .single();
      if (!error && updated) {
        finalItem = updated;
      }
    } catch (_) {}

    if (!finalItem) {
      const existing = inMemoryPricesOverlay.get(id) || {};
      finalItem = { ...existing, ...body, id };
    }

    inMemoryPricesOverlay.set(id, finalItem);

    const parsedUpdated = parseServiceItem(finalItem, false);
    await broadcastServerChange('RepairPrice', 'UPDATE', id, parsedUpdated);
    notifyRepairPricesChanged();

    return res.json(parsedUpdated);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update price item.' });
  }
};

router.put('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), handleUpdatePrice);
router.patch('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), handleUpdatePrice);

// 4. PATCH /api/repair-prices/:id/toggle-status
router.patch('/:id/toggle-status', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    let existingStatus = inMemoryPricesOverlay.get(id)?.status;
    if (!existingStatus) {
      const { data: existing } = await supabaseAdmin.from('RepairPrice').select('status').eq('id', id).single();
      existingStatus = existing?.status;
    }
    if (!existingStatus) return res.status(404).json({ error: 'Price item not found.' });

    const newStatus = existingStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    let finalItem: any = null;
    try {
      const { data: updated, error } = await supabaseAdmin
        .from('RepairPrice')
        .update({ status: newStatus, updatedAt: new Date().toISOString(), updatedBy: req.user?.id || null })
        .eq('id', id)
        .select('*')
        .single();
      if (!error && updated) finalItem = updated;
    } catch (_) {}

    if (!finalItem) {
      const mem = inMemoryPricesOverlay.get(id) || {};
      finalItem = { ...mem, status: newStatus, id };
    }

    inMemoryPricesOverlay.set(id, finalItem);

    const parsedUpdated = parseServiceItem(finalItem, false);
    await broadcastServerChange('RepairPrice', 'UPDATE', id, parsedUpdated);
    notifyRepairPricesChanged();

    return res.json(parsedUpdated);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to toggle status.' });
  }
});

// 5. DELETE /api/repair-prices/:id
router.delete('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    inMemoryPricesOverlay.delete(id);
    deletedPriceIds.add(id);

    try {
      await supabaseAdmin.from('RepairPrice').delete().eq('id', id);
    } catch (_) {}

    await broadcastServerChange('RepairPrice', 'DELETE', id);
    notifyRepairPricesChanged();

    return res.json({ success: true, message: 'Repair price deleted.' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete price record.' });
  }
});

// 6. POST /api/repair-prices/bulk-delete
router.post('/bulk-delete', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']), async (req: AuthRequest, res: Response) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids)) return res.status(400).json({ error: 'No IDs specified.' });

    ids.forEach((id: string) => {
      inMemoryPricesOverlay.delete(id);
      deletedPriceIds.add(id);
    });

    try {
      await supabaseAdmin.from('RepairPrice').delete().in('id', ids);
    } catch (_) {}

    for (const id of ids) {
      await broadcastServerChange('RepairPrice', 'DELETE', id);
    }
    notifyRepairPricesChanged();

    return res.json({ success: true, message: `Deleted ${ids.length} price items.` });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to process bulk delete.' });
  }
});

export default router;
