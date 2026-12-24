import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize, normalizeRole } from '../middleware/rbac';
import { logAudit } from '../services/auditService';
import { broadcastServerChange } from '../services/realtimeSync';
import {
  isSafeHttpOrUploadUrl,
  sanitizePostgrestTerm,
  sanitizeSafeMediaUrl,
} from '../utils/securityHelpers';

const router = Router();

const INVENTORY_READ_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'INVENTORY_MANAGER',
  'RECEPTIONIST',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
];
const INVENTORY_MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'INVENTORY_MANAGER', 'RECEPTIONIST', 'LEAD_TECHNICIAN', 'TECHNICIAN'];
const INVENTORY_DESTRUCTIVE_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'INVENTORY_MANAGER'];
const INVENTORY_STOCK_OUT_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'INVENTORY_MANAGER', 'LEAD_TECHNICIAN', 'TECHNICIAN', 'RECEPTIONIST'];
const ALLOWED_INVENTORY_STATUSES = new Set(['ACTIVE', 'ARCHIVED', 'INACTIVE', 'OUT_OF_STOCK']);
const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

function extractIdempotencyKey(req: AuthRequest): { ok: boolean; key: string | null; error?: string } {
  const headerVal = req.headers['idempotency-key'];
  const bodyVal = req.body && typeof req.body === 'object' ? (req.body as any).idempotencyKey : undefined;
  const raw = headerVal !== undefined ? headerVal : bodyVal;

  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, key: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, key: null, error: 'Invalid idempotency key.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, key: null };
  }
  if (trimmed.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    return { ok: false, key: null, error: 'Idempotency key is too long.' };
  }
  return { ok: true, key: trimmed };
}

function parseStrictInteger(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^-?\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

function firstRpcRow<T = any>(data: T | T[] | null | undefined): T | null {
  if (Array.isArray(data)) return data.length > 0 ? data[0] : null;
  return data ?? null;
}

function formatSafeRpcError(err: any): { code?: string; message?: string } {
  if (!err || typeof err !== 'object') return { message: 'Unknown RPC error' };
  return {
    code: typeof err.code === 'string' ? err.code : undefined,
    message: typeof err.message === 'string' ? err.message : undefined,
  };
}

// In-memory cache fallback for custom-created folders
interface CustomFolderEntry {
  id?: string;
  brand: string;
  model: string | null;
  category: string | null;
  subcategory?: string | null;
  status?: string;
  createdAt?: string;
}

const customFoldersRegistry = new Map<string, CustomFolderEntry>();

function getFolderKey(brand: string, model?: string | null, category?: string | null): string {
  return `${(brand || '').trim().toLowerCase()}|${(model || '').trim().toLowerCase()}|${(category || '').trim().toLowerCase()}`;
}

/**
 * Helper to ensure a specific folder metadata record is persisted in Supabase database
 */
async function ensureFolderMetadataInDatabase(
  brand: string,
  model: string | null,
  category: string | null,
  userId: string
): Promise<string> {
  const trimmedBrand = (brand || '').trim();
  const trimmedModel = model && typeof model === 'string' && model.trim() ? model.trim() : null;
  const trimmedCategory = category && typeof category === 'string' && category.trim() ? category.trim() : null;

  if (!trimmedBrand) {
    throw new Error('Brand name is required for folder metadata.');
  }

  // Build exact query for existing .folder_metadata row
  let checkQuery = supabaseAdmin
    .from('InventoryItem')
    .select('id, status, name, brand, model, category')
    .eq('name', '.folder_metadata')
    .ilike('brand', trimmedBrand);

  if (trimmedModel) {
    checkQuery = checkQuery.ilike('model', trimmedModel);
  } else {
    checkQuery = checkQuery.is('model', null);
  }

  if (trimmedCategory) {
    checkQuery = checkQuery.ilike('category', trimmedCategory);
  } else {
    checkQuery = checkQuery.is('category', null);
  }

  const { data: existing, error: checkErr } = await checkQuery.limit(1);
  if (checkErr) {
    console.warn('[INVENTORY FOLDER CHECK DB WARN]', checkErr);
  }

  if (existing && existing.length > 0) {
    const row = existing[0];
    // If it was archived, reactivate it back to FOLDER_METADATA
    if (row.status === 'ARCHIVED') {
      await supabaseAdmin
        .from('InventoryItem')
        .update({ status: 'FOLDER_METADATA', updatedAt: new Date().toISOString() })
        .eq('id', row.id);
    }
    return row.id;
  }

  // Insert fresh persistent folder metadata
  const newId = uuidv4();
  const now = new Date().toISOString();
  const { data: inserted, error: insertErr } = await supabaseAdmin
    .from('InventoryItem')
    .insert([
      {
        id: newId,
        name: '.folder_metadata',
        brand: trimmedBrand,
        model: trimmedModel,
        category: trimmedCategory,
        status: 'FOLDER_METADATA',
        currentStock: 0,
        minStockLevel: 0,
        unit: 'Piece',
        createdById: userId,
        createdAt: now,
        updatedAt: now,
      },
    ])
    .select('id')
    .single();

  if (insertErr) {
    console.error('[INVENTORY FOLDER DB INSERT ERROR]', insertErr);
    throw new Error('Failed to save folder record in database: ' + insertErr.message);
  }

  return inserted?.id || newId;
}

export function getDeviceType(item: {
  subcategory?: string | null;
  name?: string | null;
  model?: string | null;
  brand?: string | null;
  category?: string | null;
  compatibility?: string | null;
}): 'Smartphone' | 'Tablet' | 'iPad' | 'Laptop' | 'TV' | 'Other' {
  if (item.subcategory) {
    const sub = item.subcategory.trim().toLowerCase();
    if (sub === 'smartphone' || sub === 'phone') return 'Smartphone';
    if (sub === 'tablet') return 'Tablet';
    if (sub === 'ipad') return 'iPad';
    if (sub === 'laptop' || sub === 'macbook' || sub === 'notebook') return 'Laptop';
    if (sub === 'tv' || sub === 'television') return 'TV';
  }

  const text = `${item.name || ''} ${item.model || ''} ${item.brand || ''} ${item.compatibility || ''}`.toLowerCase();
  if (text.includes('ipad')) return 'iPad';
  if (text.includes('macbook') || text.includes('laptop') || text.includes('thinkpad') || text.includes('zenbook') || text.includes('notebook') || text.includes('legion') || text.includes('inspiron')) return 'Laptop';
  if (text.includes('tab ') || text.includes('tablet') || text.includes('surface pro') || text.includes('pad 6') || text.includes('xiaomi pad')) return 'Tablet';
  if (text.includes(' tv') || text.includes('bravia') || text.includes('television') || text.includes('smart tv') || text.includes('qled') || text.includes('oled tv')) return 'TV';
  if (text.includes('iphone') || text.includes('galaxy') || text.includes('pixel') || text.includes('redmi') || text.includes('realme') || text.includes('xiaomi') || text.includes('oppo') || text.includes('vivo') || text.includes('oneplus') || text.includes('motorola') || text.includes('huawei') || text.includes('nokia') || text.includes('phone')) return 'Smartphone';

  return 'Other';
}

// ==========================================
// 1. DYNAMIC CATALOG METADATA (Placed before /:id)
// ==========================================

// GET /api/inventory/folders - Retrieve all folder hierarchy branches (Brand, Model, Category)
router.get('/folders', authenticate, authorize(INVENTORY_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { status = 'ALL' } = req.query;
    let query = supabaseAdmin
      .from('InventoryItem')
      .select('id, name, brand, model, category, subcategory, status, createdAt')
      .not('brand', 'is', null)
      .neq('status', 'INVENTORY_FILE')
      .limit(5000);

    if (status && status !== 'ALL') {
      if (status === 'ACTIVE') {
        query = query.in('status', ['ACTIVE', 'FOLDER_METADATA']);
      } else {
        query = query.eq('status', String(status));
      }
    }

    const { data: items, error } = await query;
    if (error) {
      console.warn('[INVENTORY GET FOLDERS DB WARN]', error);
    }

    const folderMap = new Map<string, CustomFolderEntry>();

    // 1. Sort items so .folder_metadata items take priority to assign accurate persistent IDs
    const sortedItems = [...(items || [])].sort((a: any, b: any) => {
      const aIsMeta = a.name === '.folder_metadata';
      const bIsMeta = b.name === '.folder_metadata';
      if (aIsMeta && !bIsMeta) return -1;
      if (!aIsMeta && bIsMeta) return 1;
      return 0;
    });

    // 2. Process all items from database (both .folder_metadata rows and actual stock parts)
    sortedItems.forEach((item: any) => {
      const b = (item.brand || '').trim();
      const m = (item.model || '').trim();
      const c = (item.category || '').trim();
      if (!b) return;

      const isArchived = item.status === 'ARCHIVED';
      const branchStatus = isArchived ? 'ARCHIVED' : 'ACTIVE';
      const isMeta = item.name === '.folder_metadata';

      // Always register the Brand-level branch
      const brandKey = getFolderKey(b, null, null);
      if (!folderMap.has(brandKey)) {
        folderMap.set(brandKey, {
          id: isMeta && !m && !c ? item.id : undefined,
          brand: b,
          model: null,
          category: null,
          subcategory: item.subcategory || null,
          status: branchStatus,
          createdAt: item.createdAt,
        });
      } else if (isMeta && !m && !c) {
        const entry = folderMap.get(brandKey)!;
        entry.id = item.id;
        entry.status = branchStatus;
        entry.createdAt = item.createdAt;
      }

      // If model is present, register the Model-level branch
      if (m) {
        const modelKey = getFolderKey(b, m, null);
        if (!folderMap.has(modelKey)) {
          folderMap.set(modelKey, {
            id: isMeta && m && !c ? item.id : undefined,
            brand: b,
            model: m,
            category: null,
            subcategory: item.subcategory || null,
            status: branchStatus,
            createdAt: item.createdAt,
          });
        } else if (isMeta && m && !c) {
          const entry = folderMap.get(modelKey)!;
          entry.id = item.id;
          entry.status = branchStatus;
          entry.createdAt = item.createdAt;
        }
      }

      // If category is present, register the Category-level branch
      if (c) {
        const catKey = getFolderKey(b, m || null, c);
        if (!folderMap.has(catKey)) {
          folderMap.set(catKey, {
            id: isMeta && c ? item.id : undefined,
            brand: b,
            model: m || null,
            category: c,
            subcategory: item.subcategory || null,
            status: branchStatus,
            createdAt: item.createdAt,
          });
        } else if (isMeta && c) {
          const entry = folderMap.get(catKey)!;
          entry.id = item.id;
          entry.status = branchStatus;
          entry.createdAt = item.createdAt;
        }
      }
    });

    // 3. Include in-memory custom folders registry if any
    customFoldersRegistry.forEach((folder, key) => {
      const folderStatus = folder.status || 'ACTIVE';
      if (status === 'ALL' || (status === 'ACTIVE' && folderStatus === 'ACTIVE') || (status === 'ARCHIVED' && folderStatus === 'ARCHIVED')) {
        if (!folderMap.has(key)) {
          folderMap.set(key, folder);
        }
      }
    });

    const foldersArray = Array.from(folderMap.values());
    return res.json(foldersArray);
  } catch (err: any) {
    console.error('[INVENTORY GET FOLDERS ERROR]', err);
    return res.status(500).json({ error: 'Failed to retrieve inventory folders.' });
  }
});

// POST /api/inventory/folders - Create/register new brand, model or category branch with database persistence
router.post('/folders', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { brand, model, category } = req.body;
    if (!brand || !brand.trim()) {
      return res.status(400).json({ error: 'Brand name is required.' });
    }

    const trimmedBrand = brand.trim();
    let trimmedModel = model && typeof model === 'string' && model.trim() ? model.trim() : null;
    const trimmedCategory = category && typeof category === 'string' && category.trim() ? category.trim() : null;

    // If Category is provided but Model is not, assign to 'Universal / All' model branch so category is accessible
    if (trimmedCategory && !trimmedModel) {
      trimmedModel = 'Universal / All';
    }

    // 1. Ensure Brand branch exists in database
    const brandFolderId = await ensureFolderMetadataInDatabase(trimmedBrand, null, null, req.user!.id);

    // 2. If Model provided, ensure Model branch exists in database
    let modelFolderId: string | null = null;
    if (trimmedModel) {
      modelFolderId = await ensureFolderMetadataInDatabase(trimmedBrand, trimmedModel, null, req.user!.id);
    }

    // 3. If Category provided, ensure Category branch exists in database
    let categoryFolderId: string | null = null;
    if (trimmedCategory) {
      categoryFolderId = await ensureFolderMetadataInDatabase(trimmedBrand, trimmedModel, trimmedCategory, req.user!.id);
    }

    const key = getFolderKey(trimmedBrand, trimmedModel, trimmedCategory);
    const entry: CustomFolderEntry = {
      id: categoryFolderId || modelFolderId || brandFolderId,
      brand: trimmedBrand,
      model: trimmedModel,
      category: trimmedCategory,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };

    // Keep in-memory cache synchronized
    customFoldersRegistry.set(key, entry);
    if (!customFoldersRegistry.has(getFolderKey(trimmedBrand, null, null))) {
      customFoldersRegistry.set(getFolderKey(trimmedBrand, null, null), {
        id: brandFolderId,
        brand: trimmedBrand,
        model: null,
        category: null,
        status: 'ACTIVE',
      });
    }
    if (trimmedModel && !customFoldersRegistry.has(getFolderKey(trimmedBrand, trimmedModel, null))) {
      customFoldersRegistry.set(getFolderKey(trimmedBrand, trimmedModel, null), {
        id: modelFolderId || undefined,
        brand: trimmedBrand,
        model: trimmedModel,
        category: null,
        status: 'ACTIVE',
      });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_FOLDER_CREATED',
      resource: 'InventoryFolder',
      details: { brand: trimmedBrand, model: trimmedModel, category: trimmedCategory },
    });

    // Broadcast across all connected client listeners
    await broadcastServerChange('inventory', 'CREATE', entry.id || `${trimmedBrand}-${trimmedModel || ''}-${trimmedCategory || ''}`, entry);
    await broadcastServerChange('inventoryfolder', 'CREATE', entry.id || `${trimmedBrand}-${trimmedModel || ''}-${trimmedCategory || ''}`, entry);

    return res.status(201).json({
      success: true,
      folder: entry,
      brand: trimmedBrand,
      model: trimmedModel,
      category: trimmedCategory,
    });
  } catch (err: any) {
    console.error('[INVENTORY POST FOLDERS ERROR]', err);
    return res.status(500).json({ error: err.message || 'Failed to create folder branch in database.' });
  }
});

const ALLOWED_RENAME_LEVELS = new Set(['brand', 'model', 'category']);

function parseValidatedFolderSegment(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 120 || trimmed.includes('%') || trimmed.includes('*')) {
    return null;
  }
  return trimmed;
}

// POST /api/inventory/rename-folder - Rename brand, model, or category folder (case-insensitive update across items and metadata)
router.post('/rename-folder', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { level, oldName, newName, parentBrand, parentModel } = req.body || {};

    if (typeof level !== 'string' || !ALLOWED_RENAME_LEVELS.has(level)) {
      return res.status(400).json({
        error: 'Invalid folder level. Allowed values are brand, model, or category.',
      });
    }

    const trimmedOld = parseValidatedFolderSegment(oldName);
    const trimmedNew = parseValidatedFolderSegment(newName);
    if (!trimmedOld || !trimmedNew) {
      return res.status(400).json({ error: 'Valid oldName and newName folder parameters are required.' });
    }

    let trimmedParentBrand: string | null = null;
    if (parentBrand !== undefined && parentBrand !== null) {
      trimmedParentBrand = parseValidatedFolderSegment(parentBrand);
      if (!trimmedParentBrand) {
        return res.status(400).json({ error: 'Invalid parentBrand parameter.' });
      }
    }

    let trimmedParentModel: string | null = null;
    if (parentModel !== undefined && parentModel !== null) {
      trimmedParentModel = parseValidatedFolderSegment(parentModel);
      if (!trimmedParentModel) {
        return res.status(400).json({ error: 'Invalid parentModel parameter.' });
      }
    }

    if ((level === 'model' || level === 'category') && !trimmedParentBrand) {
      return res.status(400).json({ error: 'parentBrand is required when renaming a model or category folder.' });
    }

    if (level === 'category' && parentModel !== undefined && parentModel !== null && !trimmedParentModel) {
      return res.status(400).json({ error: 'Invalid parentModel parameter.' });
    }

    const nowIso = new Date().toISOString();
    let query: any;

    switch (level) {
      case 'brand':
        query = supabaseAdmin
          .from('InventoryItem')
          .update({ brand: trimmedNew, updatedAt: nowIso })
          .ilike('brand', trimmedOld);
        break;
      case 'model':
        query = supabaseAdmin
          .from('InventoryItem')
          .update({ model: trimmedNew, updatedAt: nowIso })
          .ilike('model', trimmedOld)
          .ilike('brand', trimmedParentBrand!);
        break;
      case 'category':
        query = supabaseAdmin
          .from('InventoryItem')
          .update({ category: trimmedNew, updatedAt: nowIso })
          .ilike('category', trimmedOld)
          .ilike('brand', trimmedParentBrand!);
        if (trimmedParentModel) {
          query = query.ilike('model', trimmedParentModel);
        }
        break;
    }

    const { data: updatedItems, error } = await query.select('id, name, brand, model, category');

    if (error) {
      console.error('[INVENTORY RENAME FOLDER ERROR]', error);
      return res.status(500).json({ error: 'Failed to rename folder in database.' });
    }

    // Update in-memory registry
    const registryEntries = Array.from(customFoldersRegistry.entries());
    registryEntries.forEach(([k, entry]) => {
      let matched = false;
      const updatedEntry = { ...entry };
      if (level === 'brand' && entry.brand.toLowerCase() === trimmedOld.toLowerCase()) {
        updatedEntry.brand = trimmedNew;
        matched = true;
      } else if (level === 'model' && entry.model && entry.model.toLowerCase() === trimmedOld.toLowerCase()) {
        if (!trimmedParentBrand || entry.brand.toLowerCase() === trimmedParentBrand.toLowerCase()) {
          updatedEntry.model = trimmedNew;
          matched = true;
        }
      } else if (level === 'category' && entry.category && entry.category.toLowerCase() === trimmedOld.toLowerCase()) {
        if (
          (!trimmedParentBrand || entry.brand.toLowerCase() === trimmedParentBrand.toLowerCase()) &&
          (!trimmedParentModel || (entry.model && entry.model.toLowerCase() === trimmedParentModel.toLowerCase()))
        ) {
          updatedEntry.category = trimmedNew;
          matched = true;
        }
      }

      if (matched) {
        customFoldersRegistry.delete(k);
        const newKey = getFolderKey(updatedEntry.brand, updatedEntry.model, updatedEntry.category);
        customFoldersRegistry.set(newKey, updatedEntry);
      }
    });

    await logAudit({
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'INVENTORY_FOLDER_RENAMED',
      resource: 'InventoryFolder',
      status: 'SUCCESS',
      ipAddress: req.ip || (req.headers['x-forwarded-for'] as string) || null,
      userAgent: (req.headers['user-agent'] as string) || null,
      details: {
        level,
        oldName: trimmedOld,
        newName: trimmedNew,
        parentBrand: trimmedParentBrand,
        parentModel: trimmedParentModel,
        affected: updatedItems?.length || 0,
      },
    });

    await broadcastServerChange('inventory', 'UPDATE', `${level}-${trimmedOld}`, {
      level,
      oldName: trimmedOld,
      newName: trimmedNew,
    });
    await broadcastServerChange('inventoryfolder', 'UPDATE', `${level}-${trimmedOld}`, {
      level,
      oldName: trimmedOld,
      newName: trimmedNew,
    });

    return res.json({ success: true, count: updatedItems?.length || 0 });
  } catch (err: any) {
    console.error('[INVENTORY RENAME EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to rename folder.' });
  }
});

// POST /api/inventory/move - Move items to new target folder/branch
router.post('/move', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { itemIds, targetBrand, targetModel, targetCategory } = req.body;
    if (!itemIds || !Array.isArray(itemIds) || itemIds.length === 0 || !targetBrand) {
      return res.status(400).json({ error: 'Item IDs and target brand are required.' });
    }

    const updatePayload: any = {
      brand: targetBrand.trim(),
      updatedAt: new Date().toISOString(),
    };
    if (targetModel !== undefined) {
      updatePayload.model = targetModel && typeof targetModel === 'string' ? targetModel.trim() : null;
    }
    if (targetCategory !== undefined) {
      updatePayload.category = targetCategory && typeof targetCategory === 'string' ? targetCategory.trim() : 'Spare Parts';
    }

    const { data: updated, error } = await supabaseAdmin
      .from('InventoryItem')
      .update(updatePayload)
      .in('id', itemIds)
      .select('*');

    if (error) {
      console.error('[INVENTORY MOVE ERROR]', error);
      return res.status(500).json({ error: 'Failed to move items.' });
    }

    // Ensure target folder exists in registry and DB
    await ensureFolderMetadataInDatabase(updatePayload.brand, updatePayload.model || null, updatePayload.category || null, req.user!.id).catch(() => {});

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_ITEMS_MOVED',
      resource: 'InventoryItem',
      details: { count: itemIds.length, targetBrand, targetModel, targetCategory },
    });

    if (updated && updated.length > 0) {
      for (const it of updated) {
        await broadcastServerChange('inventory', 'UPDATE', it.id, it);
      }
    }

    return res.json({ success: true, count: updated?.length || 0 });
  } catch (err: any) {
    console.error('[INVENTORY MOVE EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to move inventory items.' });
  }
});

// POST /api/inventory/delete-folder - Delete or archive all items in a folder (cascading through all nested descendants)
router.post('/delete-folder', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { brand, model, category, permanent = false } = req.body;
    if (!brand || !brand.trim()) {
      return res.status(400).json({ error: 'Brand is required to delete/archive a folder.' });
    }
    if (Boolean(permanent) && !INVENTORY_DESTRUCTIVE_ROLES.includes(normalizeRole(req.user!.role))) {
      return res.status(403).json({
        error: 'Forbidden: Only Super Admin, Admin, Manager, or Inventory Manager can permanently delete folders.',
      });
    }

    const trimmedBrand = brand.trim();
    const trimmedModel = model && typeof model === 'string' && model.trim() ? model.trim() : undefined;
    const trimmedCategory = category && typeof category === 'string' && category.trim() ? category.trim() : undefined;

    // Build case-insensitive query to cascade through ALL descendants
    let findQuery = supabaseAdmin
      .from('InventoryItem')
      .select('id, name, brand, model, category, status')
      .ilike('brand', trimmedBrand);

    if (trimmedModel) {
      findQuery = findQuery.ilike('model', trimmedModel);
    }
    if (trimmedCategory) {
      findQuery = findQuery.ilike('category', trimmedCategory);
    }

    const { data: itemsToDelete, error: findError } = await findQuery;
    if (findError) {
      console.error('[INVENTORY DELETE-FOLDER FIND ERROR]', findError);
      return res.status(500).json({ error: 'Failed to find items in folder.' });
    }

    const itemIds = (itemsToDelete || []).map((i: any) => i.id);

    if (itemIds.length > 0) {
      if (permanent) {
        const { error: deleteRpcError } = await supabaseAdmin.rpc('delete_inventory_items_locked', {
          p_item_ids: itemIds,
        });
        if (deleteRpcError) {
          console.error('[INVENTORY DELETE-FOLDER RPC ERROR]', formatSafeRpcError(deleteRpcError));
          return res.status(503).json({ error: 'Unable to delete folder right now. Please try again.' });
        }
        for (const id of itemIds) {
          await broadcastServerChange('inventory', 'DELETE', id);
        }
      } else {
        // Cascade archive safely to protect stock and repair history
        await supabaseAdmin
          .from('InventoryItem')
          .update({ status: 'ARCHIVED', updatedAt: new Date().toISOString() })
          .in('id', itemIds);
        for (const id of itemIds) {
          await broadcastServerChange('inventory', 'UPDATE', id, { id, status: 'ARCHIVED' });
        }
      }
    }

    // Update in-memory registry so archived folders disappear from active folder list
    const registryEntries = Array.from(customFoldersRegistry.entries());
    registryEntries.forEach(([k, entry]) => {
      let matches = false;
      if (trimmedCategory) {
        if (entry.brand.toLowerCase() === trimmedBrand.toLowerCase() &&
            (!trimmedModel || (entry.model && entry.model.toLowerCase() === trimmedModel.toLowerCase())) &&
            (entry.category && entry.category.toLowerCase() === trimmedCategory.toLowerCase())) {
          matches = true;
        }
      } else if (trimmedModel) {
        if (entry.brand.toLowerCase() === trimmedBrand.toLowerCase() &&
            entry.model && entry.model.toLowerCase() === trimmedModel.toLowerCase()) {
          matches = true;
        }
      } else {
        if (entry.brand.toLowerCase() === trimmedBrand.toLowerCase()) {
          matches = true;
        }
      }

      if (matches) {
        if (permanent) {
          customFoldersRegistry.delete(k);
        } else {
          customFoldersRegistry.set(k, { ...entry, status: 'ARCHIVED' });
        }
      }
    });

    await logAudit({
      userId: req.user!.id,
      action: permanent ? 'INVENTORY_FOLDER_DELETED' : 'INVENTORY_FOLDER_ARCHIVED',
      resource: 'InventoryFolder',
      details: { brand: trimmedBrand, model: trimmedModel, category: trimmedCategory, permanent, affectedCount: itemIds.length },
    });

    await broadcastServerChange('inventory', permanent ? 'DELETE' : 'UPDATE', `${trimmedBrand}-${trimmedModel || ''}-${trimmedCategory || ''}`, {
      brand: trimmedBrand,
      model: trimmedModel,
      category: trimmedCategory,
      status: permanent ? 'DELETED' : 'ARCHIVED',
    });
    await broadcastServerChange('inventoryfolder', permanent ? 'DELETE' : 'UPDATE', `${trimmedBrand}-${trimmedModel || ''}-${trimmedCategory || ''}`, {
      brand: trimmedBrand,
      model: trimmedModel,
      category: trimmedCategory,
      status: permanent ? 'DELETED' : 'ARCHIVED',
    });

    return res.json({ success: true, affectedCount: itemIds.length, brand: trimmedBrand, model: trimmedModel, category: trimmedCategory });
  } catch (err: any) {
    console.error('[INVENTORY DELETE FOLDER ERROR]', err);
    return res.status(500).json({ error: 'Failed to delete or archive folder.' });
  }
});

// POST /api/inventory/restore-folder - Restore an archived folder branch and all its contained items
router.post('/restore-folder', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { brand, model, category } = req.body;
    if (!brand || !brand.trim()) {
      return res.status(400).json({ error: 'Brand is required to restore a folder.' });
    }

    const trimmedBrand = brand.trim();
    const trimmedModel = model && typeof model === 'string' && model.trim() ? model.trim() : undefined;
    const trimmedCategory = category && typeof category === 'string' && category.trim() ? category.trim() : undefined;

    let findQuery = supabaseAdmin
      .from('InventoryItem')
      .select('id, name, brand, model, category, status')
      .ilike('brand', trimmedBrand)
      .eq('status', 'ARCHIVED');

    if (trimmedModel) {
      findQuery = findQuery.ilike('model', trimmedModel);
    }
    if (trimmedCategory) {
      findQuery = findQuery.ilike('category', trimmedCategory);
    }

    const { data: itemsToRestore, error: findError } = await findQuery;
    if (findError) {
      console.error('[INVENTORY RESTORE-FOLDER FIND ERROR]', findError);
      return res.status(500).json({ error: 'Failed to find archived items in folder.' });
    }

    const allItems = itemsToRestore || [];
    const metadataIds = allItems.filter((i: any) => i.name === '.folder_metadata').map((i: any) => i.id);
    const realItemIds = allItems.filter((i: any) => i.name !== '.folder_metadata').map((i: any) => i.id);

    // Restore real parts to ACTIVE
    if (realItemIds.length > 0) {
      const { error: restoreRealErr } = await supabaseAdmin
        .from('InventoryItem')
        .update({ status: 'ACTIVE', updatedAt: new Date().toISOString() })
        .in('id', realItemIds);

      if (restoreRealErr) {
        console.error('[INVENTORY RESTORE ITEMS ERROR]', restoreRealErr);
        return res.status(500).json({ error: 'Failed to restore archived items.' });
      }

      for (const id of realItemIds) {
        await broadcastServerChange('inventory', 'UPDATE', id, { id, status: 'ACTIVE' });
      }
    }

    // Restore folder metadata rows to FOLDER_METADATA (never to ACTIVE so they never leak as real parts)
    if (metadataIds.length > 0) {
      await supabaseAdmin
        .from('InventoryItem')
        .update({ status: 'FOLDER_METADATA', updatedAt: new Date().toISOString() })
        .in('id', metadataIds);
    }

    // Ensure folder itself is registered in DB as active FOLDER_METADATA
    await ensureFolderMetadataInDatabase(trimmedBrand, trimmedModel || null, trimmedCategory || null, req.user!.id).catch(() => {});

    // Re-activate in registry
    const registryEntries = Array.from(customFoldersRegistry.entries());
    registryEntries.forEach(([k, entry]) => {
      let matches = false;
      if (trimmedCategory) {
        if (entry.brand.toLowerCase() === trimmedBrand.toLowerCase() &&
            (!trimmedModel || (entry.model && entry.model.toLowerCase() === trimmedModel.toLowerCase())) &&
            (entry.category && entry.category.toLowerCase() === trimmedCategory.toLowerCase())) {
          matches = true;
        }
      } else if (trimmedModel) {
        if (entry.brand.toLowerCase() === trimmedBrand.toLowerCase() &&
            entry.model && entry.model.toLowerCase() === trimmedModel.toLowerCase()) {
          matches = true;
        }
      } else {
        if (entry.brand.toLowerCase() === trimmedBrand.toLowerCase()) {
          matches = true;
        }
      }

      if (matches) {
        customFoldersRegistry.set(k, { ...entry, status: 'ACTIVE' });
      }
    });

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_FOLDER_RESTORED',
      resource: 'InventoryFolder',
      details: { brand: trimmedBrand, model: trimmedModel, category: trimmedCategory, restoredCount: realItemIds.length },
    });

    await broadcastServerChange('inventory', 'UPDATE', `${trimmedBrand}-${trimmedModel || ''}-${trimmedCategory || ''}`, {
      brand: trimmedBrand,
      model: trimmedModel,
      category: trimmedCategory,
      status: 'ACTIVE',
    });
    await broadcastServerChange('inventoryfolder', 'UPDATE', `${trimmedBrand}-${trimmedModel || ''}-${trimmedCategory || ''}`, {
      brand: trimmedBrand,
      model: trimmedModel,
      category: trimmedCategory,
      status: 'ACTIVE',
    });

    return res.json({
      success: true,
      restoredCount: realItemIds.length,
      brand: trimmedBrand,
      model: trimmedModel,
      category: trimmedCategory,
    });
  } catch (err: any) {
    console.error('[INVENTORY RESTORE FOLDER ERROR]', err);
    return res.status(500).json({ error: 'Failed to restore folder.' });
  }
});

// POST /api/inventory/bulk-restore - Bulk restore archived items to ACTIVE
router.post('/bulk-restore', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'No item IDs provided.' });
    }

    const { error } = await supabaseAdmin
      .from('InventoryItem')
      .update({ status: 'ACTIVE', updatedAt: new Date().toISOString() })
      .in('id', ids);

    if (error) return res.status(500).json({ error: 'Failed to restore items.' });

    for (const id of ids) {
      await broadcastServerChange('InventoryItem', 'UPDATE', id, { id, status: 'ACTIVE' });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_BULK_RESTORE',
      resource: 'InventoryItem',
      details: { count: ids.length, ids },
    });

    return res.json({ success: true, count: ids.length });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to process bulk restore.' });
  }
});

// POST /api/inventory/bulk-archive
router.post('/bulk-archive', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'No item IDs provided.' });
    }

    const { error } = await supabaseAdmin
      .from('InventoryItem')
      .update({ status: 'ARCHIVED', updatedAt: new Date().toISOString() })
      .in('id', ids);

    if (error) return res.status(500).json({ error: 'Failed to archive items.' });

    for (const id of ids) {
      await broadcastServerChange('InventoryItem', 'UPDATE', id, { id, status: 'ARCHIVED' });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_BULK_ARCHIVE',
      resource: 'InventoryItem',
      details: { count: ids.length, ids },
    });

    return res.json({ success: true, count: ids.length });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to process bulk archive.' });
  }
});

// POST /api/inventory/bulk-status
router.post('/bulk-status', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { ids, status } = req.body;
    const normalizedStatus = String(status || '').toUpperCase().trim();
    if (!ids || !Array.isArray(ids) || ids.length === 0 || !ALLOWED_INVENTORY_STATUSES.has(normalizedStatus)) {
      return res.status(400).json({ error: 'Item IDs and valid status are required.' });
    }

    const { error } = await supabaseAdmin
      .from('InventoryItem')
      .update({ status: normalizedStatus, updatedAt: new Date().toISOString() })
      .in('id', ids);

    if (error) return res.status(500).json({ error: 'Failed to update items status.' });

    for (const id of ids) {
      await broadcastServerChange('InventoryItem', 'UPDATE', id, { id, status });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_BULK_STATUS_CHANGE',
      resource: 'InventoryItem',
      details: { count: ids.length, status, ids },
    });

    return res.json({ success: true, count: ids.length });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update status in bulk.' });
  }
});

// GET /api/inventory/suppliers
router.get('/suppliers', authenticate, authorize(INVENTORY_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { data: items } = await supabaseAdmin
      .from('InventoryItem')
      .select('supplier')
      .not('supplier', 'is', null);

    const suppliers = Array.from(new Set((items || []).map((i: any) => i.supplier).filter(Boolean)));
    return res.json(suppliers);
  } catch (err: any) {
    return res.json([]);
  }
});

// GET /api/inventory/locations
router.get('/locations', authenticate, authorize(INVENTORY_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { data: items } = await supabaseAdmin
      .from('InventoryItem')
      .select('storageLocation')
      .not('storageLocation', 'is', null);

    const locations = Array.from(new Set((items || []).map((i: any) => i.storageLocation).filter(Boolean)));
    return res.json(locations);
  } catch (err: any) {
    return res.json([]);
  }
});

// ==========================================
// 2. INVENTORY LIST & STATS
// ==========================================

// GET /api/inventory
router.get('/', authenticate, authorize(INVENTORY_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { category, brand, status = 'ACTIVE', search, deviceType, limit = '1000' } = req.query;
    let query = supabaseAdmin
      .from('InventoryItem')
      .select('*')
      .neq('status', 'FOLDER_METADATA')
      .neq('status', 'INVENTORY_FILE');

    if (status && status !== 'ALL') {
      query = query.eq('status', String(status));
    }

    if (category && category !== 'ALL') {
      query = query.eq('category', String(category));
    }

    if (brand && brand !== 'ALL') {
      query = query.eq('brand', String(brand));
    }

    if (search) {
      const s = sanitizePostgrestTerm(search);
      if (s) {
        query = query.or(`name.ilike.%${s}%,sku.ilike.%${s}%,model.ilike.%${s}%,compatibility.ilike.%${s}%`);
      }
    }

    const { data: items, error } = await query
      .order('name', { ascending: true })
      .limit(parseInt(limit as string, 10) || 1000);

    if (error) {
      console.error('[INVENTORY GET ERROR]', error);
      return res.status(500).json({ error: 'Failed to fetch inventory items.' });
    }

    let filteredItems = items || [];

    // Filter by Device Type if specified
    if (deviceType && deviceType !== 'ALL') {
      filteredItems = filteredItems.filter((item: any) => getDeviceType(item) === String(deviceType));
    }

    return res.json(filteredItems);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve inventory.' });
  }
});

// GET /api/inventory/stats - Real Inventory Valuation & Dynamic Metrics
router.get('/stats', authenticate, authorize(INVENTORY_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    // 1. Fetch active inventory parts (excluding metadata/file records)
    const { data: activeItems, error: activeErr } = await supabaseAdmin
      .from('InventoryItem')
      .select('id, name, brand, model, category, subcategory, compatibility, currentStock, minStockLevel, purchasePrice, sellingPrice, status')
      .eq('status', 'ACTIVE');

    if (activeErr) {
      console.error('[INVENTORY ACTIVE STATS DB ERROR]', activeErr);
    }

    // 2. Fetch archived inventory items separately to keep active valuation clean
    const { data: archivedItems, error: archErr } = await supabaseAdmin
      .from('InventoryItem')
      .select('id, currentStock, minStockLevel, purchasePrice, sellingPrice, status')
      .eq('status', 'ARCHIVED');

    if (archErr) {
      console.error('[INVENTORY ARCHIVED STATS DB ERROR]', archErr);
    }

    const safeActive = activeItems || [];
    const totalActiveProducts = safeActive.length;
    let totalStockUnits = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalPurchaseValuation = 0; // Purchase Cost = Σ(currentStock * unitCost)
    let totalSellingValuation = 0;  // Retail Value = Σ(currentStock * sellingPrice)
    let potentialProfit = 0;

    const deviceCounts: Record<string, number> = {
      Smartphone: 0,
      Tablet: 0,
      iPad: 0,
      Laptop: 0,
      TV: 0,
      Other: 0,
    };

    safeActive.forEach((item: any) => {
      const stock = typeof item.currentStock === 'number' ? item.currentStock : (parseInt(item.currentStock, 10) || 0);
      const minStock = typeof item.minStockLevel === 'number' ? item.minStockLevel : (parseInt(item.minStockLevel, 10) || 5);
      const pCost = typeof item.purchasePrice === 'number' ? item.purchasePrice : (parseFloat(item.purchasePrice) || 0);
      const sPrice = typeof item.sellingPrice === 'number' ? item.sellingPrice : (parseFloat(item.sellingPrice) || 0);

      totalStockUnits += stock;

      // Real Inventory Valuation = Σ(Current Stock Quantity × Unit Cost)
      if (stock > 0 && pCost > 0) {
        totalPurchaseValuation += stock * pCost;
      }
      if (stock > 0 && sPrice > 0) {
        totalSellingValuation += stock * sPrice;
      }
      if (stock > 0 && sPrice > 0 && pCost > 0) {
        potentialProfit += stock * (sPrice - pCost);
      }

      if (stock <= 0) {
        outOfStockCount++;
      } else if (stock <= minStock) {
        lowStockCount++;
      }

      const devType = getDeviceType(item);
      deviceCounts[devType] = (deviceCounts[devType] || 0) + 1;
    });

    const profitMargin = totalPurchaseValuation > 0
      ? ((totalSellingValuation - totalPurchaseValuation) / totalPurchaseValuation) * 100
      : 0;

    // Calculate isolated metrics for archived inventory
    const safeArchived = archivedItems || [];
    const archivedProductsCount = safeArchived.length;
    let archivedStockUnits = 0;
    let archivedValuation = 0;
    safeArchived.forEach((item: any) => {
      const stock = typeof item.currentStock === 'number' ? item.currentStock : (parseInt(item.currentStock, 10) || 0);
      const pCost = typeof item.purchasePrice === 'number' ? item.purchasePrice : (parseFloat(item.purchasePrice) || 0);
      archivedStockUnits += stock;
      if (stock > 0 && pCost > 0) {
        archivedValuation += stock * pCost;
      }
    });

    const { count: txCount } = await supabaseAdmin
      .from('InventoryTransaction')
      .select('*', { count: 'exact', head: true });

    return res.json({
      // Active stock metrics
      totalProducts: totalActiveProducts,
      totalItems: totalActiveProducts,
      totalStockUnits,
      totalStockQuantity: totalStockUnits,
      lowStockCount,
      outOfStockCount,
      totalValuation: Math.round(totalPurchaseValuation * 100) / 100, // strictly unit purchase cost
      totalStockValue: Math.round(totalPurchaseValuation * 100) / 100,
      totalSellingValuation: Math.round(totalSellingValuation * 100) / 100,
      potentialProfit: Math.round(potentialProfit * 100) / 100,
      profitMargin: Math.round(profitMargin * 10) / 10,
      deviceCounts,

      // Archived stock metrics (kept isolated)
      archivedProductsCount,
      archivedStockUnits,
      archivedValuation: Math.round(archivedValuation * 100) / 100,

      recentTxCount: txCount || 0,
    });
  } catch (err: any) {
    console.error('[INVENTORY STATS ERROR]', err);
    return res.status(500).json({ error: 'Failed to calculate inventory statistics.' });
  }
});

// GET /api/inventory/categories
router.get('/categories', authenticate, authorize(INVENTORY_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { data: categories } = await supabaseAdmin
      .from('InventoryCategory')
      .select('*');

    return res.json(categories || []);
  } catch (err: any) {
    return res.json([]);
  }
});

// POST /api/inventory/categories
router.post('/categories', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: 'Category name is required.' });

    const newCat = {
      id: uuidv4(),
      name: name.trim(),
      description: description || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const { data: created, error } = await supabaseAdmin
      .from('InventoryCategory')
      .insert([newCat])
      .select('*')
      .single();

    if (error) return res.status(500).json({ error: 'Failed to create category.' });

    await broadcastServerChange('InventoryCategory', 'CREATE', created.id, created);

    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to add inventory category.' });
  }
});

// GET /api/inventory/transactions/history
router.get('/transactions/history', authenticate, authorize(INVENTORY_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { itemId, limit = '100' } = req.query;
    let query = supabaseAdmin.from('InventoryTransaction').select('*, item:InventoryItem(name, sku, category)');

    if (itemId) {
      query = query.eq('itemId', String(itemId));
    }

    const { data: transactions, error } = await query
      .order('createdAt', { ascending: false })
      .limit(parseInt(limit as string, 10) || 100);

    if (error) {
      return res.status(500).json({ error: 'Failed to fetch inventory transactions.' });
    }

    return res.json(transactions || []);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve transaction logs.' });
  }
});

// POST /api/inventory/bulk-delete
router.post('/bulk-delete', authenticate, authorize(INVENTORY_DESTRUCTIVE_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'No item IDs provided.' });
    }

    const { error } = await supabaseAdmin.rpc('delete_inventory_items_locked', {
      p_item_ids: ids,
    });

    if (error) {
      console.error('[INVENTORY BULK DELETE RPC ERROR]', formatSafeRpcError(error));
      return res.status(503).json({ error: 'Unable to delete inventory items right now. Please try again.' });
    }

    for (const id of ids) {
      await broadcastServerChange('InventoryItem', 'DELETE', id);
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_BULK_DELETE',
      resource: 'InventoryItem',
      details: { count: ids.length, ids },
    });

    return res.json({ success: true, message: `Successfully removed ${ids.length} items.` });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to process bulk delete.' });
  }
});

// ==========================================
// 2.5 INVENTORY FILES & SPEC SHEETS API
// ==========================================

// GET /api/inventory/files - Get files for folder or item
router.get('/files', authenticate, authorize(INVENTORY_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { brand, model, category, itemId } = req.query;
    let query = supabaseAdmin
      .from('InventoryItem')
      .select('*')
      .eq('status', 'INVENTORY_FILE');

    if (itemId) {
      query = query.eq('compatibility', String(itemId));
    } else {
      if (brand) query = query.eq('brand', String(brand));
      if (model) query = query.eq('model', String(model));
      if (category) query = query.eq('category', String(category));
    }

    const { data: files, error } = await query.order('createdAt', { ascending: false });
    if (error) {
      console.error('[INVENTORY GET FILES ERROR]', error);
      return res.status(500).json({ error: 'Failed to retrieve inventory files.' });
    }

    const parsedFiles = (files || []).map((f: any) => {
      let meta: any = {};
      try {
        if (f.notes) meta = JSON.parse(f.notes);
      } catch (_) { }
      const safeUrl = sanitizeSafeMediaUrl(f.imageUrl);
      return {
        id: f.id,
        name: f.name,
        brand: f.brand,
        model: f.model,
        category: f.category,
        itemId: f.compatibility || null,
        url: safeUrl,
        description: f.description || '',
        fileType: meta.fileType || (safeUrl?.toLowerCase().endsWith('.pdf') ? 'pdf' : 'image'),
        fileSize: meta.fileSize || 0,
        uploadedBy: meta.uploadedByName || 'Staff',
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
      };
    });

    return res.json(parsedFiles);
  } catch (err: any) {
    console.error('[INVENTORY GET FILES EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to retrieve files.' });
  }
});

// POST /api/inventory/files - Add inventory file / spec sheet
router.post('/files', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { name, url, fileType, fileSize, brand, model, category, itemId, description } = req.body;
    if (!name || !String(name).trim() || !url || typeof url !== 'string' || !String(url).trim()) {
      return res.status(400).json({ error: 'File name and file URL are required.' });
    }

    const safeUrl = sanitizeSafeMediaUrl(url);
    if (!safeUrl) {
      return res.status(400).json({
        error: 'Invalid or unsafe file URL. Only verified http(s) URLs or /uploads/ /assets/ paths are permitted.',
      });
    }

    const fileId = uuidv4();
    const meta = {
      fileType: fileType || (safeUrl.toLowerCase().endsWith('.pdf') ? 'pdf' : 'image'),
      fileSize: fileSize || 0,
      uploadedById: req.user!.id,
      uploadedByName: req.user!.name,
    };

    const newFileRecord = {
      id: fileId,
      name: String(name).trim(),
      brand: brand ? String(brand).trim() : null,
      model: model ? String(model).trim() : null,
      category: category ? String(category).trim() : 'Technical Documentation',
      sku: `FILE-${Date.now().toString().slice(-6)}`,
      compatibility: itemId ? String(itemId) : null,
      imageUrl: safeUrl,
      description: description ? String(description).trim() : null,
      notes: JSON.stringify(meta),
      status: 'INVENTORY_FILE',
      currentStock: 0,
      minStockLevel: 0,
      unit: 'Piece',
      createdById: req.user!.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const { data: created, error } = await supabaseAdmin
      .from('InventoryItem')
      .insert([newFileRecord])
      .select('*')
      .single();

    if (error) {
      console.error('[INVENTORY CREATE FILE ERROR]', error);
      return res.status(500).json({ error: 'Failed to record inventory file.' });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_FILE_UPLOADED',
      resource: 'InventoryFile',
      resourceId: fileId,
      details: { name: newFileRecord.name, brand, model, category, itemId, url: safeUrl },
    });

    await broadcastServerChange('InventoryFile', 'CREATE', fileId, newFileRecord);

    return res.status(201).json({
      success: true,
      file: {
        id: created.id,
        name: created.name,
        brand: created.brand,
        model: created.model,
        category: created.category,
        itemId: created.compatibility || null,
        url: sanitizeSafeMediaUrl(created.imageUrl),
        description: created.description,
        fileType: meta.fileType,
        fileSize: meta.fileSize,
        uploadedBy: meta.uploadedByName,
        createdAt: created.createdAt,
      },
    });
  } catch (err: any) {
    console.error('[INVENTORY POST FILE EXCEPTION]', err);
    return res.status(500).json({ error: 'Failed to upload inventory file.' });
  }
});

// PATCH /api/inventory/files/:id - Edit file details
router.patch('/files/:id', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { name, description, url } = req.body;

    const updates: any = { updatedAt: new Date().toISOString() };
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'File name cannot be empty.' });
      }
      updates.name = name.trim();
    }
    if (description !== undefined) updates.description = description ? String(description).trim() : null;
    if (url !== undefined) {
      const safeUrl = sanitizeSafeMediaUrl(url);
      if (!safeUrl) {
        return res.status(400).json({ error: 'Invalid or unsafe file URL.' });
      }
      updates.imageUrl = safeUrl;
    }

    const { data: updated, error } = await supabaseAdmin
      .from('InventoryItem')
      .update(updates)
      .eq('id', id)
      .eq('status', 'INVENTORY_FILE')
      .select('*')
      .single();

    if (error || !updated) {
      return res.status(404).json({ error: 'File not found or failed to update.' });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_FILE_UPDATED',
      resource: 'InventoryFile',
      resourceId: id,
      details: { name: updated.name, description: updated.description },
    });

    await broadcastServerChange('InventoryFile', 'UPDATE', id, updated);

    return res.json({
      success: true,
      file: {
        ...updated,
        imageUrl: sanitizeSafeMediaUrl(updated.imageUrl),
        url: sanitizeSafeMediaUrl(updated.imageUrl),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update file details.' });
  }
});

// DELETE /api/inventory/files/:id - Delete file
router.delete('/files/:id', authenticate, authorize(INVENTORY_DESTRUCTIVE_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { error } = await supabaseAdmin
      .from('InventoryItem')
      .delete()
      .eq('id', id)
      .eq('status', 'INVENTORY_FILE');

    if (error) {
      return res.status(500).json({ error: 'Failed to delete inventory file.' });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_FILE_DELETED',
      resource: 'InventoryFile',
      resourceId: id,
    });

    await broadcastServerChange('InventoryFile', 'DELETE', id);

    return res.json({ success: true, message: 'File successfully deleted.' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete file.' });
  }
});

// POST /api/inventory/files/:id/move - Move file to another folder
router.post('/files/:id/move', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { targetBrand, targetModel, targetCategory } = req.body;
    if (!targetBrand) {
      return res.status(400).json({ error: 'Target brand is required.' });
    }

    const { data: updated, error } = await supabaseAdmin
      .from('InventoryItem')
      .update({
        brand: String(targetBrand).trim(),
        model: targetModel ? String(targetModel).trim() : null,
        category: targetCategory ? String(targetCategory).trim() : 'Technical Documentation',
        updatedAt: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('status', 'INVENTORY_FILE')
      .select('*')
      .single();

    if (error || !updated) {
      return res.status(404).json({ error: 'File not found or failed to move.' });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_FILE_MOVED',
      resource: 'InventoryFile',
      resourceId: id,
      details: { targetBrand, targetModel, targetCategory },
    });

    await broadcastServerChange('InventoryFile', 'UPDATE', id, updated);

    return res.json({ success: true, file: updated });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to move file.' });
  }
});

// ==========================================
// 3. SINGLE ITEM CRUD & STOCK ADJUSTMENTS
// ==========================================

// GET /api/inventory/:id
router.get('/:id', authenticate, authorize(INVENTORY_READ_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: item, error } = await supabaseAdmin
      .from('InventoryItem')
      .select('*, transactions:InventoryTransaction(*)')
      .eq('id', id)
      .single();

    if (error || !item) {
      return res.status(404).json({ error: 'Inventory item not found.' });
    }

    return res.json(item);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve item.' });
  }
});

// POST /api/inventory - Add item
router.post('/', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const {
      name,
      brand,
      model,
      sku,
      category = 'Spare Parts',
      subcategory,
      compatibility,
      unit = 'Piece',
      currentStock = 0,
      minStockLevel = 5,
      maxStockLevel,
      purchasePrice,
      sellingPrice,
      supplier,
      storageLocation,
      description,
      notes,
      imageUrl,
      status = 'ACTIVE',
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Item name is required.' });
    }

    let safeImageUrl: string | null = null;
    if (imageUrl !== undefined && imageUrl !== null && String(imageUrl).trim() !== '') {
      if (!isSafeHttpOrUploadUrl(imageUrl)) {
        return res.status(400).json({ error: 'Invalid or unsafe item image URL.' });
      }
      safeImageUrl = String(imageUrl).trim();
    }

    const idem = extractIdempotencyKey(req);
    if (!idem.ok) {
      return res.status(400).json({ error: idem.error });
    }

    const rawInitialStock = currentStock === undefined || currentStock === null || currentStock === '' ? 0 : currentStock;
    const initialStock = parseStrictInteger(rawInitialStock);
    if (initialStock === null || initialStock < 0) {
      return res.status(400).json({ error: 'Valid non-negative initial stock count required.' });
    }

    const nowIso = new Date().toISOString();
    const newItem = {
      id: uuidv4(),
      name: name.trim(),
      brand: brand ? brand.trim() : null,
      model: model ? model.trim() : null,
      sku: sku && sku.trim() ? sku.trim() : `SKU-${Date.now().toString().slice(-6)}`,
      category: (category || 'Spare Parts').trim(),
      subcategory: subcategory ? subcategory.trim() : null,
      compatibility: compatibility ? compatibility.trim() : null,
      unit: (unit || 'Piece').trim(),
      currentStock: initialStock,
      minStockLevel: parseInt(minStockLevel || '5', 10) || 5,
      maxStockLevel: maxStockLevel ? parseInt(maxStockLevel, 10) : null,
      purchasePrice: purchasePrice !== undefined && purchasePrice !== null && purchasePrice !== '' ? parseFloat(purchasePrice) : null,
      sellingPrice: sellingPrice !== undefined && sellingPrice !== null && sellingPrice !== '' ? parseFloat(sellingPrice) : null,
      supplier: supplier ? supplier.trim() : null,
      storageLocation: storageLocation ? storageLocation.trim() : null,
      description: description ? description.trim() : null,
      notes: notes ? notes.trim() : null,
      imageUrl: safeImageUrl,
      status: status || 'ACTIVE',
      createdById: req.user!.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const { data: rpcData, error } = await supabaseAdmin.rpc('create_inventory_item_with_stock', {
      p_item: newItem,
      p_tx_id: uuidv4(),
      p_performed_by_id: req.user!.id,
      p_performed_by_name: req.user!.name,
      p_idempotency_key: idem.key,
    });

    if (error) {
      console.error('[INVENTORY CREATE RPC ERROR]', formatSafeRpcError(error));
      return res.status(503).json({ error: 'Unable to save inventory item right now. Please try again.' });
    }

    const result = firstRpcRow<any>(rpcData);
    if (!result) {
      console.error('[INVENTORY CREATE RPC EMPTY]');
      return res.status(503).json({ error: 'Unable to save inventory item right now. Please try again.' });
    }

    if (result.outcome === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'Invalid inventory item details or stock quantity.' });
    }
    if (result.outcome === 'DUPLICATE_SKU') {
      return res.status(409).json({ error: 'An inventory item with this SKU already exists.' });
    }
    if (result.outcome === 'IDEMPOTENCY_CONFLICT') {
      return res.status(409).json({ error: 'Idempotency key was already used for a different inventory item.' });
    }

    const created = result.item;
    if (!created) {
      return res.status(503).json({ error: 'Unable to save inventory item right now. Please try again.' });
    }

    // Register folder in registry if brand/model/category exist
    if (created.brand) {
      const fKey = getFolderKey(created.brand, created.model, created.category);
      customFoldersRegistry.set(fKey, {
        brand: created.brand,
        model: created.model,
        category: created.category,
      });
    }

    if (result.outcome === 'IDEMPOTENT_REPLAY') {
      return res.status(200).json(created);
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_ITEM_CREATED',
      resource: 'InventoryItem',
      resourceId: created.id,
      details: { name: created.name, sku: created.sku, stock: created.currentStock, brand: created.brand, model: created.model },
    });

    await broadcastServerChange('InventoryItem', 'CREATE', created.id, created);

    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to save inventory item.' });
  }
});

// PATCH /api/inventory/:id - Update item (strict field allowlist)
router.patch('/:id', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const rawBody = req.body || {};
    const updateData: Record<string, any> = { updatedAt: new Date().toISOString() };

    const stringFields = [
      'name',
      'brand',
      'model',
      'sku',
      'category',
      'subcategory',
      'compatibility',
      'unit',
      'supplier',
      'storageLocation',
      'description',
      'notes',
      'imageUrl',
    ] as const;

    for (const field of stringFields) {
      if (rawBody[field] !== undefined) {
        updateData[field] =
          typeof rawBody[field] === 'string'
            ? rawBody[field].trim() || null
            : rawBody[field];
      }
    }

    if (rawBody.imageUrl !== undefined && rawBody.imageUrl !== null && String(rawBody.imageUrl).trim() !== '') {
      if (!isSafeHttpOrUploadUrl(rawBody.imageUrl)) {
        return res.status(400).json({ error: 'Invalid or unsafe item image URL.' });
      }
      updateData.imageUrl = String(rawBody.imageUrl).trim();
    }

    if (rawBody.status !== undefined) {
      const normalizedStatus = String(rawBody.status).toUpperCase().trim();
      if (!ALLOWED_INVENTORY_STATUSES.has(normalizedStatus)) {
        return res.status(400).json({ error: 'Invalid inventory status value.' });
      }
      updateData.status = normalizedStatus;
    }

    const idem = extractIdempotencyKey(req);
    if (!idem.ok) {
      return res.status(400).json({ error: idem.error });
    }

    let hasStockChange = false;
    let parsedCurrentStock: number | null = null;
    if (rawBody.currentStock !== undefined) {
      parsedCurrentStock = parseStrictInteger(rawBody.currentStock);
      if (parsedCurrentStock === null || parsedCurrentStock < 0) {
        return res.status(400).json({ error: 'Valid non-negative stock count required.' });
      }
      hasStockChange = true;
    }
    if (rawBody.minStockLevel !== undefined) {
      updateData.minStockLevel = Math.max(0, parseInt(rawBody.minStockLevel, 10) || 5);
    }
    if (rawBody.maxStockLevel !== undefined) {
      updateData.maxStockLevel =
        rawBody.maxStockLevel !== null && rawBody.maxStockLevel !== ''
          ? Math.max(0, parseInt(rawBody.maxStockLevel, 10) || 0)
          : null;
    }
    if (rawBody.purchasePrice !== undefined && rawBody.purchasePrice !== '') {
      const parsedPurchase = parseFloat(rawBody.purchasePrice);
      if (Number.isFinite(parsedPurchase) && parsedPurchase >= 0) {
        updateData.purchasePrice = parsedPurchase;
      }
    }
    if (rawBody.sellingPrice !== undefined && rawBody.sellingPrice !== '') {
      const parsedSelling = parseFloat(rawBody.sellingPrice);
      if (Number.isFinite(parsedSelling) && parsedSelling >= 0) {
        updateData.sellingPrice = parsedSelling;
      }
    }

    const { data: rpcData, error } = await supabaseAdmin.rpc('update_inventory_item_locked', {
      p_item_id: id,
      p_updates: updateData,
      p_has_stock_change: hasStockChange,
      p_new_stock: parsedCurrentStock,
      p_tx_id: hasStockChange ? uuidv4() : null,
      p_performed_by_id: req.user!.id,
      p_performed_by_name: req.user!.name,
      p_idempotency_key: idem.key,
      p_reason: 'Updated via Item Edit',
    });

    if (error) {
      console.error('[INVENTORY UPDATE RPC ERROR]', formatSafeRpcError(error));
      return res.status(503).json({ error: 'Unable to update inventory item right now. Please try again.' });
    }

    const result = firstRpcRow<any>(rpcData);
    if (!result) {
      console.error('[INVENTORY UPDATE RPC EMPTY]');
      return res.status(503).json({ error: 'Unable to update inventory item right now. Please try again.' });
    }

    if (result.outcome === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'Invalid inventory update values.' });
    }
    if (result.outcome === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Inventory item not found.' });
    }
    if (result.outcome === 'IDEMPOTENCY_CONFLICT') {
      return res.status(409).json({ error: 'Idempotency key was already used for a different stock change.' });
    }

    const updated = result.item;
    if (!updated) {
      return res.status(503).json({ error: 'Unable to update inventory item right now. Please try again.' });
    }

    if (result.outcome === 'IDEMPOTENT_REPLAY') {
      return res.json(updated);
    }

    const updatedFields = hasStockChange ? [...Object.keys(updateData), 'currentStock'] : Object.keys(updateData);

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_ITEM_UPDATED',
      resource: 'InventoryItem',
      resourceId: id,
      details: { updatedFields },
    });

    await broadcastServerChange('InventoryItem', 'UPDATE', id, updated);

    return res.json(updated);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update inventory.' });
  }
});

// POST /api/inventory/:id/restore - Restore archived item to ACTIVE
router.post('/:id/restore', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: updated, error } = await supabaseAdmin
      .from('InventoryItem')
      .update({ status: 'ACTIVE', updatedAt: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();

    if (error || !updated) {
      return res.status(500).json({ error: 'Failed to restore item.' });
    }

    if (updated.brand) {
      const fKey = getFolderKey(updated.brand, updated.model, updated.category);
      if (customFoldersRegistry.has(fKey)) {
        const existing = customFoldersRegistry.get(fKey)!;
        customFoldersRegistry.set(fKey, { ...existing, status: 'ACTIVE' });
      }
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_ITEM_RESTORED',
      resource: 'InventoryItem',
      resourceId: id,
      details: { name: updated.name },
    });

    await broadcastServerChange('InventoryItem', 'UPDATE', id, updated);

    return res.json({ success: true, item: updated });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to restore inventory item.' });
  }
});

// POST /api/inventory/:id/stock-in
router.post('/:id/stock-in', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { quantity, reason = 'Stock replenishment', notes, supplier, reference } = req.body || {};
    const idem = extractIdempotencyKey(req);
    if (!idem.ok) {
      return res.status(400).json({ error: idem.error });
    }

    const qty = parseStrictInteger(quantity);
    if (qty === null || qty <= 0) {
      return res.status(400).json({ error: 'Valid positive quantity required.' });
    }

    const { data: rpcData, error } = await supabaseAdmin.rpc('record_inventory_stock_change', {
      p_item_id: id,
      p_tx_id: uuidv4(),
      p_mode: 'STOCK_IN',
      p_quantity: qty,
      p_reason: reference ? `${reason} (Ref: ${reference})` : reason,
      p_notes: supplier ? `Supplier: ${supplier}. ${notes || ''}` : notes ?? null,
      p_repair_number: null,
      p_repair_id: null,
      p_performed_by_id: req.user!.id,
      p_performed_by_name: req.user!.name,
      p_idempotency_key: idem.key,
      p_created_at: new Date().toISOString(),
    });

    if (error) {
      console.error('[STOCK IN RPC ERROR]', formatSafeRpcError(error));
      return res.status(503).json({ error: 'Unable to update stock right now. Please try again.' });
    }

    const result = firstRpcRow<any>(rpcData);
    if (!result) {
      console.error('[STOCK IN RPC EMPTY]');
      return res.status(503).json({ error: 'Unable to update stock right now. Please try again.' });
    }

    if (result.outcome === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'Valid positive quantity required.' });
    }
    if (result.outcome === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (result.outcome === 'IDEMPOTENCY_CONFLICT') {
      return res.status(409).json({ error: 'Idempotency key was already used for a different stock change.' });
    }

    const updated = result.item;
    const prevStock = result.previous_stock ?? 0;
    const newStock = result.new_stock ?? (updated?.currentStock ?? 0);

    if (result.outcome === 'IDEMPOTENT_REPLAY') {
      return res.json({ success: true, item: updated, newStock });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_STOCK_IN',
      resource: 'InventoryItem',
      resourceId: id,
      details: { added: qty, previousStock: prevStock, newStock },
    });

    await broadcastServerChange('InventoryItem', 'UPDATE', id, updated);

    return res.json({ success: true, item: updated, newStock });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to process stock intake.' });
  }
});

// POST /api/inventory/:id/stock-out
router.post('/:id/stock-out', authenticate, authorize(INVENTORY_STOCK_OUT_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { quantity, reason = 'Used for Repair', repairNumber, notes } = req.body || {};
    const idem = extractIdempotencyKey(req);
    if (!idem.ok) {
      return res.status(400).json({ error: idem.error });
    }

    const qty = parseStrictInteger(quantity);
    if (qty === null || qty <= 0) {
      return res.status(400).json({ error: 'Valid positive quantity required.' });
    }

    const { data: rpcData, error } = await supabaseAdmin.rpc('record_inventory_stock_change', {
      p_item_id: id,
      p_tx_id: uuidv4(),
      p_mode: 'STOCK_OUT',
      p_quantity: qty,
      p_reason: reason,
      p_notes: notes ?? null,
      p_repair_number: repairNumber || null,
      p_repair_id: null,
      p_performed_by_id: req.user!.id,
      p_performed_by_name: req.user!.name,
      p_idempotency_key: idem.key,
      p_created_at: new Date().toISOString(),
    });

    if (error) {
      console.error('[STOCK OUT RPC ERROR]', formatSafeRpcError(error));
      return res.status(503).json({ error: 'Unable to deduct stock right now. Please try again.' });
    }

    const result = firstRpcRow<any>(rpcData);
    if (!result) {
      console.error('[STOCK OUT RPC EMPTY]');
      return res.status(503).json({ error: 'Unable to deduct stock right now. Please try again.' });
    }

    if (result.outcome === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'Valid positive quantity required.' });
    }
    if (result.outcome === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (result.outcome === 'INSUFFICIENT_STOCK') {
      const prevStock = result.previous_stock ?? 0;
      return res.status(400).json({ error: `Insufficient stock. Current stock is only ${prevStock}.` });
    }
    if (result.outcome === 'IDEMPOTENCY_CONFLICT') {
      return res.status(409).json({ error: 'Idempotency key was already used for a different stock change.' });
    }

    const updated = result.item;
    const prevStock = result.previous_stock ?? 0;
    const newStock = result.new_stock ?? (updated?.currentStock ?? 0);

    if (result.outcome === 'IDEMPOTENT_REPLAY') {
      return res.json({ success: true, item: updated, newStock });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_STOCK_OUT',
      resource: 'InventoryItem',
      resourceId: id,
      details: { deducted: qty, previousStock: prevStock, newStock, repairNumber },
    });

    await broadcastServerChange('InventoryItem', 'UPDATE', id, updated);

    return res.json({ success: true, item: updated, newStock });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to deduct inventory.' });
  }
});

// POST /api/inventory/:id/adjust-stock
router.post('/:id/adjust-stock', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { newStock: targetStock, reason = 'Audit Correction', notes } = req.body || {};
    const idem = extractIdempotencyKey(req);
    if (!idem.ok) {
      return res.status(400).json({ error: idem.error });
    }

    const newStock = parseStrictInteger(targetStock);
    if (newStock === null || newStock < 0) {
      return res.status(400).json({ error: 'Valid non-negative stock count required.' });
    }

    const { data: rpcData, error } = await supabaseAdmin.rpc('record_inventory_stock_change', {
      p_item_id: id,
      p_tx_id: uuidv4(),
      p_mode: 'STOCK_ADJUSTMENT',
      p_quantity: newStock,
      p_reason: reason,
      p_notes: notes ?? null,
      p_repair_number: null,
      p_repair_id: null,
      p_performed_by_id: req.user!.id,
      p_performed_by_name: req.user!.name,
      p_idempotency_key: idem.key,
      p_created_at: new Date().toISOString(),
    });

    if (error) {
      console.error('[ADJUST STOCK RPC ERROR]', formatSafeRpcError(error));
      return res.status(503).json({ error: 'Unable to adjust stock right now. Please try again.' });
    }

    const result = firstRpcRow<any>(rpcData);
    if (!result) {
      console.error('[ADJUST STOCK RPC EMPTY]');
      return res.status(503).json({ error: 'Unable to adjust stock right now. Please try again.' });
    }

    if (result.outcome === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'Valid non-negative stock count required.' });
    }
    if (result.outcome === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (result.outcome === 'IDEMPOTENCY_CONFLICT') {
      return res.status(409).json({ error: 'Idempotency key was already used for a different stock change.' });
    }

    const updated = result.item;
    const prevStock = result.previous_stock ?? 0;
    const appliedNewStock = result.new_stock ?? newStock;
    const diff = appliedNewStock - prevStock;

    if (result.outcome === 'IDEMPOTENT_REPLAY') {
      return res.json({ success: true, item: updated, newStock: appliedNewStock });
    }

    await logAudit({
      userId: req.user!.id,
      action: 'INVENTORY_STOCK_ADJUSTMENT',
      resource: 'InventoryItem',
      resourceId: id,
      details: { previousStock: prevStock, newStock: appliedNewStock, diff, reason },
    });

    await broadcastServerChange('InventoryItem', 'UPDATE', id, updated);

    return res.json({ success: true, item: updated, newStock: appliedNewStock });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to adjust stock quantity.' });
  }
});

// DELETE /api/inventory/:id - Delete item (or archive)
router.delete('/:id', authenticate, authorize(INVENTORY_MANAGERS), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { permanent = false } = req.query;

    if (String(permanent) === 'true') {
      if (!INVENTORY_DESTRUCTIVE_ROLES.includes(normalizeRole(req.user!.role))) {
        return res.status(403).json({
          error: 'Forbidden: Only Super Admin, Admin, Manager, or Inventory Manager can permanently delete inventory items.',
        });
      }
      const { error } = await supabaseAdmin.rpc('delete_inventory_items_locked', {
        p_item_ids: [id],
      });

      if (error) {
        console.error('[INVENTORY PERMANENT DELETE RPC ERROR]', formatSafeRpcError(error));
        return res.status(503).json({ error: 'Unable to delete inventory item right now. Please try again.' });
      }

      await logAudit({
        userId: req.user!.id,
        action: 'INVENTORY_ITEM_DELETED_PERMANENT',
        resource: 'InventoryItem',
        resourceId: id,
      });

      await broadcastServerChange('InventoryItem', 'DELETE', id);
      return res.json({ success: true, message: 'Item permanently deleted.' });
    } else {
      const { error } = await supabaseAdmin
        .from('InventoryItem')
        .update({ status: 'ARCHIVED', updatedAt: new Date().toISOString() })
        .eq('id', id);

      if (error) return res.status(500).json({ error: 'Failed to archive inventory item.' });

      await logAudit({
        userId: req.user!.id,
        action: 'INVENTORY_ITEM_ARCHIVED',
        resource: 'InventoryItem',
        resourceId: id,
      });

      await broadcastServerChange('InventoryItem', 'UPDATE', id, { id, status: 'ARCHIVED' });
      return res.json({ success: true, message: 'Item archived successfully.' });
    }
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete or archive item.' });
  }
});

export default router;
