import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { logAudit } from './auditService';
import { broadcastServerChange } from './realtimeSync';
import { roundFinancial } from '../../../src/lib/format';
import {
  AllocationConfigInput,
  AllocationMethod,
  AllocationReconciliationResult,
  DirectCostMode,
  ExpenseFrequency,
  ExpenseType,
  ExtraDirectCostItem,
  FixedOverheadInput,
  OverheadStatus,
  OverheadSummary,
  UnitEconomicsLineInput,
  VolumeClassification,
  allocateOverheadAndCalculate,
  assertFiniteNonNegative,
  assertFiniteNonNegativeInt,
  calculateDirectCostPerUnit,
  convertToMonthlyOverhead,
  isValidReportingMonth,
  summarizeMonthlyOverhead,
} from '../../../src/lib/financialEngine';

export interface StoredUnitEconomicsRecord extends UnitEconomicsLineInput {
  directCostMode: DirectCostMode;
  sparePartCost: number;
  inboundTransportCost: number;
  customsImportCost: number;
  packagingCost: number;
  adhesiveOcaCost: number;
  consumablesCost: number;
  otherDirectCost: number;
  extraCostComponents: ExtraDirectCostItem[];
  directCostPerUnit: number;
  isActive: boolean;
  createdById?: string | null;
  updatedById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredFixedOverheadExpense extends FixedOverheadInput {
  monthlyEquivalent: number;
  createdById?: string | null;
  updatedById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredAllocationItem {
  id: string;
  allocationConfigId: string;
  unitEconomicsId: string;
  allocationPercentage: number;
  allocationShare: number;
  allocatedOverhead: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredAllocationConfig {
  id: string;
  reportingMonth: string;
  method: AllocationMethod;
  targetUnitEconomicsId: string | null;
  expenseTypeScope: 'ALL' | ExpenseType;
  volumeScope: 'ALL' | VolumeClassification;
  totalOverheadPool: number;
  allocatedOverhead: number;
  unallocatedOverhead: number;
  notes?: string | null;
  isActive: boolean;
  updatedById?: string | null;
  createdAt: string;
  updatedAt: string;
  items: StoredAllocationItem[];
}

export interface StoredFinancialSnapshot {
  id: string;
  reportingMonth: string;
  label: string;
  allocationMethod: AllocationMethod;
  expenseTypeScope: 'ALL' | ExpenseType;
  volumeScope: 'ALL' | VolumeClassification;
  totalFixedOverhead: number;
  allocatedOverhead: number;
  unallocatedOverhead: number;
  totalRevenue: number;
  totalDirectCosts: number;
  totalContribution: number;
  companyOperatingProfit: number;
  assumptionsJson: {
    config: StoredAllocationConfig;
    unitEconomicsLines: StoredUnitEconomicsRecord[];
    overheadExpenses: OverheadSummary['items'];
  };
  resultsJson: AllocationReconciliationResult;
  createdById?: string | null;
  createdByName?: string | null;
  createdAt: string;
}

export interface StoredFinancialAuditEvent {
  id: string;
  entityType: 'UNIT_ECONOMICS' | 'FIXED_OVERHEAD' | 'ALLOCATION_CONFIG' | 'SNAPSHOT' | 'PAYMENT';
  entityId: string;
  action: string;
  performedById?: string | null;
  performedByName?: string | null;
  performedByRole?: string | null;
  previousData?: any;
  newData?: any;
  reason?: string | null;
  createdAt: string;
}

interface LocalFinanceStorePayload {
  unitEconomics: StoredUnitEconomicsRecord[];
  overheadExpenses: StoredFixedOverheadExpense[];
  allocationConfigs: StoredAllocationConfig[];
  snapshots: StoredFinancialSnapshot[];
  auditEvents: StoredFinancialAuditEvent[];
}

export interface FinancialActor {
  id?: string | null;
  name?: string | null;
  role?: string | null;
}

const DEFAULT_DATA_FILE = path.join(process.cwd(), 'data', 'finance_foundation.json');

export function getCurrentNepalMonth(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
  });
  const parts = formatter.formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  return `${y}-${m}`;
}

function isSupabaseMissingSchemaError(error: any): boolean {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toUpperCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('schema cache') ||
    code.includes('PGRST') ||
    code === '42P01'
  );
}

function requireNumericField(val: unknown, fieldName: string, defaultZeroIfUndefined = false): number {
  if (val === undefined) {
    if (defaultZeroIfUndefined) return 0;
    throw new Error(`${fieldName} is required.`);
  }
  if (val === null || val === '' || typeof val === 'boolean') {
    throw new Error(`${fieldName} must be a valid finite number.`);
  }
  return assertFiniteNonNegative(val, fieldName);
}

const VALID_SOURCE_TYPES = new Set(['REPAIR_SERVICE', 'PRODUCT', 'INVENTORY_ITEM', 'CUSTOM']);
const VALID_VOLUME_CLASSIFICATIONS = new Set(['ACTUAL', 'PROJECTED']);
const VALID_DIRECT_COST_MODES = new Set(['CONSOLIDATED', 'ITEMIZED']);
const VALID_EXPENSE_FREQUENCIES = new Set(['MONTHLY', 'ANNUAL']);
const VALID_EXPENSE_TYPES = new Set(['ACTUAL', 'BUDGETED']);
const VALID_OVERHEAD_STATUSES = new Set(['ACTIVE', 'INACTIVE', 'ARCHIVED']);
const VALID_ALLOCATION_METHODS = new Set(['SINGLE_PRODUCT', 'CUSTOM_PERCENTAGE', 'REVENUE_WEIGHTED', 'VOLUME_WEIGHTED']);

export function getCurrentNepalDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function createFinancialStorage(options: { filePath?: string; disableSupabase?: boolean } = {}) {
  const storageFilePath = options.filePath || DEFAULT_DATA_FILE;
  const disableSupabase = Boolean(options.disableSupabase);

  let initialized = false;
  let store: LocalFinanceStorePayload = {
    unitEconomics: [],
    overheadExpenses: [],
    allocationConfigs: [],
    snapshots: [],
    auditEvents: [],
  };

  function ensureDir() {
    const dir = path.dirname(storageFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  function loadLocal(): LocalFinanceStorePayload {
    try {
      if (fs.existsSync(storageFilePath)) {
        const raw = fs.readFileSync(storageFilePath, 'utf-8');
        const parsed = JSON.parse(raw);
        return {
          unitEconomics: Array.isArray(parsed.unitEconomics) ? parsed.unitEconomics : [],
          overheadExpenses: Array.isArray(parsed.overheadExpenses) ? parsed.overheadExpenses : [],
          allocationConfigs: Array.isArray(parsed.allocationConfigs) ? parsed.allocationConfigs : [],
          snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots : [],
          auditEvents: Array.isArray(parsed.auditEvents) ? parsed.auditEvents : [],
        };
      }
    } catch (err) {
      console.warn('[FINANCIAL STORAGE READ WARN]', (err as any)?.message || err);
    }
    return {
      unitEconomics: [],
      overheadExpenses: [],
      allocationConfigs: [],
      snapshots: [],
      auditEvents: [],
    };
  }

  function persistLocal(): void {
    if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) return;
    try {
      ensureDir();
      const tempPath = `${storageFilePath}.tmp.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
      fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf-8');
      fs.renameSync(tempPath, storageFilePath);
    } catch (err) {
      console.warn('[FINANCIAL STORAGE WRITE WARN]', (err as any)?.message || err);
    }
  }

  function normalizeUnitEconomicsRow(row: any): StoredUnitEconomicsRecord {
    return {
      id: String(row.id),
      name: String(row.name || '').trim(),
      sku: row.sku ? String(row.sku).trim() : null,
      category: String(row.category || 'Smartphone Repair Service').trim(),
      sourceType: row.sourceType || null,
      sourceId: row.sourceId || null,
      directCostMode: row.directCostMode === 'ITEMIZED' ? 'ITEMIZED' : 'CONSOLIDATED',
      sparePartCost: Number(row.sparePartCost || 0),
      inboundTransportCost: Number(row.inboundTransportCost || 0),
      customsImportCost: Number(row.customsImportCost || 0),
      packagingCost: Number(row.packagingCost || 0),
      adhesiveOcaCost: Number(row.adhesiveOcaCost || 0),
      consumablesCost: Number(row.consumablesCost || 0),
      otherDirectCost: Number(row.otherDirectCost || 0),
      extraCostComponents: Array.isArray(row.extraCostComponents) ? row.extraCostComponents : [],
      directCostPerUnit: Number(row.directCostPerUnit || 0),
      sellingPricePerUnit: Number(row.sellingPricePerUnit || 0),
      monthlyVolume: Number(row.monthlyVolume || 0),
      reportingMonth: String(row.reportingMonth || getCurrentNepalMonth()),
      volumeClassification: row.volumeClassification === 'PROJECTED' ? 'PROJECTED' : 'ACTUAL',
      description: row.description ? String(row.description) : null,
      isActive: row.isActive !== false,
      createdById: row.createdById || null,
      updatedById: row.updatedById || null,
      createdAt: row.createdAt || new Date().toISOString(),
      updatedAt: row.updatedAt || new Date().toISOString(),
    };
  }

  function normalizeOverheadRow(row: any): StoredFixedOverheadExpense {
    const frequency: ExpenseFrequency = row.frequency === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
    const amount = Number(row.amount || 0);
    return {
      id: String(row.id),
      name: String(row.name || '').trim(),
      category: String(row.category || 'Other Fixed Expenses').trim(),
      amount,
      frequency,
      monthlyEquivalent:
        row.monthlyEquivalent !== undefined && row.monthlyEquivalent !== null
          ? Number(row.monthlyEquivalent)
          : roundFinancial(convertToMonthlyOverhead(amount, frequency), 2),
      expenseType: row.expenseType === 'BUDGETED' ? 'BUDGETED' : 'ACTUAL',
      accountingPeriod: String(row.accountingPeriod || getCurrentNepalMonth()),
      effectiveDate: String(row.effectiveDate || getCurrentNepalDate()),
      description: row.description ? String(row.description) : null,
      status: (['ACTIVE', 'INACTIVE', 'ARCHIVED'].includes(String(row.status))
        ? String(row.status)
        : 'ACTIVE') as OverheadStatus,
      createdById: row.createdById || null,
      updatedById: row.updatedById || null,
      createdAt: row.createdAt || new Date().toISOString(),
      updatedAt: row.updatedAt || new Date().toISOString(),
    };
  }

  async function init(): Promise<void> {
    if (initialized) return;
    store = loadLocal();

    if (!disableSupabase) {
      try {
        const [ueRes, ohRes, cfgRes, itemRes, snapRes, audRes] = await Promise.all([
          supabaseAdmin.from('UnitEconomicsRecord').select('*').order('createdAt', { ascending: false }),
          supabaseAdmin.from('FixedOverheadExpense').select('*').order('createdAt', { ascending: false }),
          supabaseAdmin.from('OverheadAllocationConfig').select('*').order('updatedAt', { ascending: false }),
          supabaseAdmin.from('OverheadAllocationItem').select('*'),
          supabaseAdmin.from('FinancialPeriodSnapshot').select('*').order('createdAt', { ascending: false }).limit(200),
          supabaseAdmin.from('FinancialAuditEvent').select('*').order('createdAt', { ascending: false }).limit(300),
        ]);

        if (!ueRes.error && Array.isArray(ueRes.data) && ueRes.data.length > 0) {
          store.unitEconomics = ueRes.data.map(normalizeUnitEconomicsRow);
        }
        if (!ohRes.error && Array.isArray(ohRes.data) && ohRes.data.length > 0) {
          store.overheadExpenses = ohRes.data.map(normalizeOverheadRow);
        }
        if (!cfgRes.error && Array.isArray(cfgRes.data) && cfgRes.data.length > 0) {
          const allItems = !itemRes.error && Array.isArray(itemRes.data) ? itemRes.data : [];
          store.allocationConfigs = cfgRes.data.map((cfg: any) => ({
            id: cfg.id,
            reportingMonth: cfg.reportingMonth,
            method: cfg.method,
            targetUnitEconomicsId: cfg.targetUnitEconomicsId || null,
            expenseTypeScope: cfg.expenseTypeScope || 'ALL',
            volumeScope: cfg.volumeScope || 'ALL',
            totalOverheadPool: Number(cfg.totalOverheadPool || 0),
            allocatedOverhead: Number(cfg.allocatedOverhead || 0),
            unallocatedOverhead: Number(cfg.unallocatedOverhead || 0),
            notes: cfg.notes || null,
            isActive: cfg.isActive !== false,
            updatedById: cfg.updatedById || null,
            createdAt: cfg.createdAt,
            updatedAt: cfg.updatedAt,
            items: allItems
              .filter((it: any) => it.allocationConfigId === cfg.id)
              .map((it: any) => ({
                id: it.id,
                allocationConfigId: it.allocationConfigId,
                unitEconomicsId: it.unitEconomicsId,
                allocationPercentage: Number(it.allocationPercentage || 0),
                allocationShare: Number(it.allocationShare || 0),
                allocatedOverhead: Number(it.allocatedOverhead || 0),
                createdAt: it.createdAt,
                updatedAt: it.updatedAt,
              })),
          }));
        }
        if (!snapRes.error && Array.isArray(snapRes.data) && snapRes.data.length > 0) {
          store.snapshots = snapRes.data.map((s: any) => ({
            ...s,
            totalFixedOverhead: Number(s.totalFixedOverhead || 0),
            allocatedOverhead: Number(s.allocatedOverhead || 0),
            unallocatedOverhead: Number(s.unallocatedOverhead || 0),
            totalRevenue: Number(s.totalRevenue || 0),
            totalDirectCosts: Number(s.totalDirectCosts || 0),
            totalContribution: Number(s.totalContribution || 0),
            companyOperatingProfit: Number(s.companyOperatingProfit || 0),
          }));
        }
        if (!audRes.error && Array.isArray(audRes.data) && audRes.data.length > 0) {
          store.auditEvents = audRes.data;
        }
        persistLocal();
      } catch (err) {
        console.warn('[SUPABASE FINANCIAL SYNC WARN - USING LOCAL CACHE]', (err as any)?.message || err);
      }
    }

    initialized = true;
  }

  async function recordFinancialAudit(
    event: Omit<StoredFinancialAuditEvent, 'id' | 'createdAt'>,
    actor?: FinancialActor
  ): Promise<void> {
    const entry: StoredFinancialAuditEvent = {
      id: uuidv4(),
      entityType: event.entityType,
      entityId: event.entityId,
      action: event.action,
      performedById: actor?.id || event.performedById || null,
      performedByName: actor?.name || event.performedByName || null,
      performedByRole: actor?.role || event.performedByRole || null,
      previousData: event.previousData ?? null,
      newData: event.newData ?? null,
      reason: event.reason || null,
      createdAt: new Date().toISOString(),
    };

    store.auditEvents.unshift(entry);
    if (store.auditEvents.length > 500) {
      store.auditEvents = store.auditEvents.slice(0, 500);
    }
    persistLocal();

    if (!disableSupabase) {
      try {
        await supabaseAdmin.from('FinancialAuditEvent').insert([entry]);
        await logAudit({
          userId: actor?.id || null,
          userName: actor?.name || null,
          userRole: actor?.role || null,
          action: `FINANCE_${event.entityType}_${event.action}`,
          resource: event.entityType,
          resourceId: event.entityId,
          previousValue: event.previousData,
          newValue: event.newData,
          details: { reason: event.reason || null },
        });
      } catch {
        // Local audit event already captured
      }
    }
  }

  // --------------------------------------------------------------------------
  // 1. UNIT ECONOMICS CRUD
  // --------------------------------------------------------------------------
  async function listUnitEconomics(filters: {
    reportingMonth?: string;
    category?: string;
    volumeClassification?: 'ALL' | VolumeClassification;
    includeInactive?: boolean;
  } = {}): Promise<StoredUnitEconomicsRecord[]> {
    await init();
    return store.unitEconomics.filter((item) => {
      if (!filters.includeInactive && !item.isActive) return false;
      if (filters.reportingMonth && filters.reportingMonth !== 'ALL' && item.reportingMonth !== filters.reportingMonth) {
        return false;
      }
      if (filters.category && filters.category !== 'ALL' && item.category !== filters.category) {
        return false;
      }
      if (
        filters.volumeClassification &&
        filters.volumeClassification !== 'ALL' &&
        item.volumeClassification !== filters.volumeClassification
      ) {
        return false;
      }
      return true;
    });
  }

  function buildValidatedUnitEconomicsPayload(input: Partial<StoredUnitEconomicsRecord>) {
    const name = String(input.name || '').trim();
    if (!name) throw new Error('Product or service name is required.');

    const category = String(input.category || '').trim();
    if (!category) throw new Error('Category is required.');

    const reportingMonth = String(input.reportingMonth || getCurrentNepalMonth()).trim();
    if (!isValidReportingMonth(reportingMonth)) {
      throw new Error('Reporting month must use YYYY-MM format (e.g. 2026-12).');
    }

    const rawSourceType = input.sourceType === undefined ? 'CUSTOM' : String(input.sourceType).trim().toUpperCase();
    if (!VALID_SOURCE_TYPES.has(rawSourceType)) {
      throw new Error('Invalid sourceType.');
    }

    const rawVolumeClass =
      input.volumeClassification === undefined ? 'ACTUAL' : String(input.volumeClassification).trim().toUpperCase();
    if (!VALID_VOLUME_CLASSIFICATIONS.has(rawVolumeClass)) {
      throw new Error('Volume classification must be ACTUAL or PROJECTED.');
    }
    const volumeClassification = rawVolumeClass as VolumeClassification;

    const rawCostMode =
      input.directCostMode === undefined ? 'CONSOLIDATED' : String(input.directCostMode).trim().toUpperCase();
    if (!VALID_DIRECT_COST_MODES.has(rawCostMode)) {
      throw new Error('Direct cost mode must be CONSOLIDATED or ITEMIZED.');
    }
    const directCostMode = rawCostMode as DirectCostMode;

    const sparePartCost = roundFinancial(requireNumericField(input.sparePartCost, 'Spare part cost', true), 2);
    const inboundTransportCost = roundFinancial(
      requireNumericField(input.inboundTransportCost, 'Inbound transport cost', true),
      2
    );
    const customsImportCost = roundFinancial(
      requireNumericField(input.customsImportCost, 'Customs/import cost', true),
      2
    );
    const packagingCost = roundFinancial(requireNumericField(input.packagingCost, 'Packaging cost', true), 2);
    const adhesiveOcaCost = roundFinancial(requireNumericField(input.adhesiveOcaCost, 'Adhesive & OCA cost', true), 2);
    const consumablesCost = roundFinancial(requireNumericField(input.consumablesCost, 'Consumables cost', true), 2);
    const otherDirectCost = roundFinancial(requireNumericField(input.otherDirectCost, 'Other direct cost', true), 2);

    const extraCostComponents: ExtraDirectCostItem[] = Array.isArray(input.extraCostComponents)
      ? input.extraCostComponents
          .filter((item) => item && String(item.label || '').trim())
          .map((item) => ({
            label: String(item.label).trim(),
            amount: roundFinancial(
              requireNumericField(item.amount, `Extra cost "${String(item.label).trim()}"`, false),
              2
            ),
          }))
      : [];

    const consolidatedDirectInput =
      directCostMode === 'CONSOLIDATED'
        ? requireNumericField(input.directCostPerUnit, 'Direct cost per unit', true)
        : 0;

    const directCostPerUnit = roundFinancial(
      calculateDirectCostPerUnit({
        directCostMode,
        directCostPerUnit: consolidatedDirectInput,
        sparePartCost,
        inboundTransportCost,
        customsImportCost,
        packagingCost,
        adhesiveOcaCost,
        consumablesCost,
        otherDirectCost,
        extraCostComponents,
      }),
      2
    );

    const sellingPricePerUnit = roundFinancial(
      requireNumericField(input.sellingPricePerUnit, 'Selling price per unit', false),
      2
    );
    const monthlyVolumeVal = requireNumericField(input.monthlyVolume, 'Monthly sales volume', false);
    const monthlyVolume = assertFiniteNonNegativeInt(monthlyVolumeVal, 'Monthly sales volume');

    return {
      name,
      sku: input.sku ? String(input.sku).trim() : null,
      category,
      sourceType: rawSourceType as StoredUnitEconomicsRecord['sourceType'],
      sourceId: input.sourceId ? String(input.sourceId).trim() : null,
      directCostMode,
      sparePartCost,
      inboundTransportCost,
      customsImportCost,
      packagingCost,
      adhesiveOcaCost,
      consumablesCost,
      otherDirectCost,
      extraCostComponents,
      directCostPerUnit,
      sellingPricePerUnit,
      monthlyVolume,
      reportingMonth,
      volumeClassification,
      description: input.description ? String(input.description).trim() : null,
      isActive: input.isActive !== false,
    };
  }

  async function createUnitEconomics(
    input: Partial<StoredUnitEconomicsRecord>,
    actor?: FinancialActor
  ): Promise<StoredUnitEconomicsRecord> {
    await init();
    const validated = buildValidatedUnitEconomicsPayload(input);
    const now = new Date().toISOString();

    const record: StoredUnitEconomicsRecord = {
      id: uuidv4(),
      ...validated,
      createdById: actor?.id || null,
      updatedById: actor?.id || null,
      createdAt: now,
      updatedAt: now,
    };

    if (!disableSupabase) {
      const { error } = await supabaseAdmin.from('UnitEconomicsRecord').insert([record]);
      if (error && !isSupabaseMissingSchemaError(error)) {
        throw new Error(`Failed to persist unit economics record: ${error.message}`);
      }
    }

    store.unitEconomics.unshift(record);
    persistLocal();

    await recordFinancialAudit(
      {
        entityType: 'UNIT_ECONOMICS',
        entityId: record.id,
        action: 'CREATED',
        newData: record,
      },
      actor
    );
    await broadcastServerChange('revenue', 'UPDATE', record.id, record);
    return record;
  }

  async function updateUnitEconomics(
    id: string,
    updates: Partial<StoredUnitEconomicsRecord>,
    actor?: FinancialActor
  ): Promise<StoredUnitEconomicsRecord> {
    await init();
    if (!id || !String(id).trim()) {
      throw new Error('Unit economics record ID is required.');
    }
    const idx = store.unitEconomics.findIndex((item) => item.id === id);
    if (idx === -1) {
      throw new Error('Unit economics record not found.');
    }

    // Explicitly validate numeric fields passed in updates so null/empty strings are rejected cleanly
    const numericUpdateKeys: Array<[keyof StoredUnitEconomicsRecord, string]> = [
      ['sellingPricePerUnit', 'Selling price per unit'],
      ['monthlyVolume', 'Monthly sales volume'],
      ['directCostPerUnit', 'Direct cost per unit'],
      ['sparePartCost', 'Spare part cost'],
      ['inboundTransportCost', 'Inbound transport cost'],
      ['customsImportCost', 'Customs/import cost'],
      ['packagingCost', 'Packaging cost'],
      ['adhesiveOcaCost', 'Adhesive & OCA cost'],
      ['consumablesCost', 'Consumables cost'],
      ['otherDirectCost', 'Other direct cost'],
    ];
    for (const [key, label] of numericUpdateKeys) {
      if (Object.prototype.hasOwnProperty.call(updates, key)) {
        requireNumericField((updates as any)[key], label, false);
      }
    }

    const existing = store.unitEconomics[idx];
    const merged: Partial<StoredUnitEconomicsRecord> = {
      ...existing,
      ...updates,
    };
    const validated = buildValidatedUnitEconomicsPayload(merged);
    const now = new Date().toISOString();

    const updated: StoredUnitEconomicsRecord = {
      ...existing,
      ...validated,
      updatedById: actor?.id || existing.updatedById || null,
      updatedAt: now,
    };

    if (!disableSupabase) {
      const { error } = await supabaseAdmin.from('UnitEconomicsRecord').update(updated).eq('id', id);
      if (error && !isSupabaseMissingSchemaError(error)) {
        throw new Error(`Failed to update unit economics record: ${error.message}`);
      }
    }

    store.unitEconomics[idx] = updated;
    persistLocal();

    await recordFinancialAudit(
      {
        entityType: 'UNIT_ECONOMICS',
        entityId: id,
        action: 'UPDATED',
        previousData: existing,
        newData: updated,
      },
      actor
    );
    await broadcastServerChange('revenue', 'UPDATE', id, updated);
    return updated;
  }

  async function archiveUnitEconomics(id: string, actor?: FinancialActor): Promise<StoredUnitEconomicsRecord> {
    await init();
    const existing = store.unitEconomics.find((item) => item.id === id);
    if (!existing) throw new Error('Unit economics record not found.');
    return updateUnitEconomics(id, { isActive: false }, actor);
  }

  // --------------------------------------------------------------------------
  // 2. MONTHLY FIXED OVERHEAD CRUD
  // --------------------------------------------------------------------------
  async function listFixedOverhead(filters: {
    accountingPeriod?: string;
    category?: string;
    status?: 'ALL' | OverheadStatus;
    expenseType?: 'ALL' | ExpenseType;
  } = {}): Promise<{ expenses: StoredFixedOverheadExpense[]; summary: OverheadSummary }> {
    await init();

    const expenses = store.overheadExpenses.filter((exp) => {
      if (filters.accountingPeriod && filters.accountingPeriod !== 'ALL' && exp.accountingPeriod !== filters.accountingPeriod) {
        return false;
      }
      if (filters.category && filters.category !== 'ALL' && exp.category !== filters.category) {
        return false;
      }
      if (filters.status && filters.status !== 'ALL' && exp.status !== filters.status) {
        return false;
      }
      if (filters.expenseType && filters.expenseType !== 'ALL' && exp.expenseType !== filters.expenseType) {
        return false;
      }
      return true;
    });

    const summary = summarizeMonthlyOverhead(store.overheadExpenses, {
      accountingPeriod: filters.accountingPeriod && filters.accountingPeriod !== 'ALL' ? filters.accountingPeriod : undefined,
      expenseTypeFilter: filters.expenseType || 'ALL',
      includeInactive: filters.status === 'INACTIVE' || filters.status === 'ARCHIVED',
    });

    return { expenses, summary };
  }

  function buildValidatedOverheadPayload(input: Partial<StoredFixedOverheadExpense>) {
    const name = String(input.name || '').trim();
    if (!name) throw new Error('Expense name is required.');

    const category = String(input.category || '').trim();
    if (!category) throw new Error('Expense category is required.');

    const amount = roundFinancial(requireNumericField(input.amount, 'Overhead amount', false), 2);
    if (amount <= 0) {
      throw new Error('Overhead amount must be greater than 0.');
    }

    const rawFrequency = input.frequency === undefined ? 'MONTHLY' : String(input.frequency).trim().toUpperCase();
    if (!VALID_EXPENSE_FREQUENCIES.has(rawFrequency)) {
      throw new Error('Frequency must be MONTHLY or ANNUAL.');
    }
    const frequency = rawFrequency as ExpenseFrequency;
    const monthlyEquivalent = roundFinancial(convertToMonthlyOverhead(amount, frequency), 2);

    const rawExpenseType = input.expenseType === undefined ? 'ACTUAL' : String(input.expenseType).trim().toUpperCase();
    if (!VALID_EXPENSE_TYPES.has(rawExpenseType)) {
      throw new Error('Expense type must be ACTUAL or BUDGETED.');
    }
    const expenseType = rawExpenseType as ExpenseType;

    const accountingPeriod = String(input.accountingPeriod || getCurrentNepalMonth()).trim();
    if (!isValidReportingMonth(accountingPeriod)) {
      throw new Error('Accounting period must use YYYY-MM format (e.g. 2026-12).');
    }

    const effectiveDate = String(input.effectiveDate || `${accountingPeriod}-01`).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
      throw new Error('Effective date must use YYYY-MM-DD format.');
    }

    const rawStatus = input.status === undefined ? 'ACTIVE' : String(input.status).trim().toUpperCase();
    if (!VALID_OVERHEAD_STATUSES.has(rawStatus)) {
      throw new Error('Invalid overhead status. Expected ACTIVE, INACTIVE, or ARCHIVED.');
    }
    const status = rawStatus as OverheadStatus;

    return {
      name,
      category,
      amount,
      frequency,
      monthlyEquivalent,
      expenseType,
      accountingPeriod,
      effectiveDate,
      description: input.description ? String(input.description).trim() : null,
      status,
    };
  }

  function assertNoDuplicateActiveOverhead(
    candidate: { name: string; category: string; accountingPeriod: string; expenseType: ExpenseType; status: OverheadStatus },
    excludeId?: string
  ) {
    if (candidate.status !== 'ACTIVE') return;
    const duplicate = store.overheadExpenses.find(
      (exp) =>
        exp.id !== excludeId &&
        exp.status === 'ACTIVE' &&
        exp.accountingPeriod === candidate.accountingPeriod &&
        exp.expenseType === candidate.expenseType &&
        exp.name.trim().toLowerCase() === candidate.name.trim().toLowerCase() &&
        exp.category.trim().toLowerCase() === candidate.category.trim().toLowerCase()
    );
    if (duplicate) {
      throw new Error(
        `Duplicate active overhead entry: "${candidate.name}" (${candidate.category}, ${candidate.expenseType}) already exists for ${candidate.accountingPeriod}.`
      );
    }
  }

  async function createFixedOverhead(
    input: Partial<StoredFixedOverheadExpense>,
    actor?: FinancialActor
  ): Promise<StoredFixedOverheadExpense> {
    await init();
    const validated = buildValidatedOverheadPayload(input);
    assertNoDuplicateActiveOverhead(validated);

    const now = new Date().toISOString();
    const record: StoredFixedOverheadExpense = {
      id: uuidv4(),
      ...validated,
      createdById: actor?.id || null,
      updatedById: actor?.id || null,
      createdAt: now,
      updatedAt: now,
    };

    if (!disableSupabase) {
      const { error } = await supabaseAdmin.from('FixedOverheadExpense').insert([record]);
      if (error && !isSupabaseMissingSchemaError(error)) {
        throw new Error(`Failed to persist fixed overhead expense: ${error.message}`);
      }
    }

    store.overheadExpenses.unshift(record);
    persistLocal();

    await recordFinancialAudit(
      {
        entityType: 'FIXED_OVERHEAD',
        entityId: record.id,
        action: 'CREATED',
        newData: record,
      },
      actor
    );
    await broadcastServerChange('revenue', 'UPDATE', record.id, record);
    return record;
  }

  async function updateFixedOverhead(
    id: string,
    updates: Partial<StoredFixedOverheadExpense>,
    actor?: FinancialActor
  ): Promise<StoredFixedOverheadExpense> {
    await init();
    if (!id || !String(id).trim()) {
      throw new Error('Fixed overhead expense ID is required.');
    }
    const idx = store.overheadExpenses.findIndex((item) => item.id === id);
    if (idx === -1) {
      throw new Error('Fixed overhead expense record not found.');
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'amount')) {
      requireNumericField(updates.amount, 'Overhead amount', false);
    }

    const existing = store.overheadExpenses[idx];
    const validated = buildValidatedOverheadPayload({ ...existing, ...updates });
    assertNoDuplicateActiveOverhead(validated, id);

    const updated: StoredFixedOverheadExpense = {
      ...existing,
      ...validated,
      updatedById: actor?.id || existing.updatedById || null,
      updatedAt: new Date().toISOString(),
    };

    if (!disableSupabase) {
      const { error } = await supabaseAdmin.from('FixedOverheadExpense').update(updated).eq('id', id);
      if (error && !isSupabaseMissingSchemaError(error)) {
        throw new Error(`Failed to update fixed overhead expense: ${error.message}`);
      }
    }

    store.overheadExpenses[idx] = updated;
    persistLocal();

    await recordFinancialAudit(
      {
        entityType: 'FIXED_OVERHEAD',
        entityId: id,
        action: updates.status && updates.status !== existing.status ? 'STATUS_CHANGED' : 'UPDATED',
        previousData: existing,
        newData: updated,
      },
      actor
    );
    await broadcastServerChange('revenue', 'UPDATE', id, updated);
    return updated;
  }

  // --------------------------------------------------------------------------
  // 3. OVERHEAD ALLOCATION ENGINE PERSISTENCE (ATOMIC & NON-DUPLICATING)
  // --------------------------------------------------------------------------
  async function getAllocationWorkspace(params: {
    reportingMonth?: string;
    expenseTypeScope?: 'ALL' | ExpenseType;
    volumeScope?: 'ALL' | VolumeClassification;
  } = {}): Promise<{
    reportingMonth: string;
    expenseTypeScope: 'ALL' | ExpenseType;
    volumeScope: 'ALL' | VolumeClassification;
    overheadSummary: OverheadSummary;
    unitEconomicsLines: StoredUnitEconomicsRecord[];
    savedConfig: StoredAllocationConfig | null;
    calculation: AllocationReconciliationResult;
  }> {
    await init();
    const reportingMonth =
      params.reportingMonth && isValidReportingMonth(params.reportingMonth)
        ? params.reportingMonth
        : getCurrentNepalMonth();

    const savedConfig =
      store.allocationConfigs.find((c) => c.reportingMonth === reportingMonth && c.isActive) || null;

    const expenseTypeScope: 'ALL' | ExpenseType =
      params.expenseTypeScope || savedConfig?.expenseTypeScope || 'ALL';
    const volumeScope: 'ALL' | VolumeClassification =
      params.volumeScope || savedConfig?.volumeScope || 'ALL';

    const { summary: overheadSummary } = await listFixedOverhead({
      accountingPeriod: reportingMonth,
      status: 'ACTIVE',
      expenseType: expenseTypeScope,
    });

    const unitEconomicsLines = await listUnitEconomics({
      reportingMonth,
      volumeClassification: volumeScope,
      includeInactive: false,
    });

    const customPercentages: Record<string, number> = {};
    if (savedConfig?.items) {
      for (const item of savedConfig.items) {
        customPercentages[item.unitEconomicsId] = item.allocationPercentage;
      }
    }

    let configInput: AllocationConfigInput;
    if (savedConfig) {
      // Ensure single-product target still exists among active lines; fallback safely to volume weighted view if removed
      if (
        savedConfig.method === 'SINGLE_PRODUCT' &&
        (!savedConfig.targetUnitEconomicsId ||
          !unitEconomicsLines.some((l) => l.id === savedConfig.targetUnitEconomicsId))
      ) {
        configInput = {
          method: 'CUSTOM_PERCENTAGE',
          customPercentages: {},
        };
      } else {
        configInput = {
          method: savedConfig.method,
          targetUnitEconomicsId: savedConfig.targetUnitEconomicsId,
          customPercentages,
        };
      }
    } else {
      // Safe default: REVENUE_WEIGHTED when lines have revenue, else CUSTOM_PERCENTAGE 0% (never assign 100% to every product)
      const hasRevenue = unitEconomicsLines.some((l) => l.sellingPricePerUnit * l.monthlyVolume > 0);
      configInput = hasRevenue
        ? { method: 'REVENUE_WEIGHTED' }
        : { method: 'CUSTOM_PERCENTAGE', customPercentages: {} };
    }

    const calculation = allocateOverheadAndCalculate(
      unitEconomicsLines,
      overheadSummary.totalMonthlyOverhead,
      configInput
    );

    return {
      reportingMonth,
      expenseTypeScope,
      volumeScope,
      overheadSummary,
      unitEconomicsLines,
      savedConfig,
      calculation,
    };
  }

  async function saveAllocationConfig(
    input: {
      reportingMonth: string;
      method: AllocationMethod;
      targetUnitEconomicsId?: string | null;
      customPercentages?: Record<string, number>;
      expenseTypeScope?: 'ALL' | ExpenseType;
      volumeScope?: 'ALL' | VolumeClassification;
      notes?: string | null;
    },
    actor?: FinancialActor
  ): Promise<{ config: StoredAllocationConfig; calculation: AllocationReconciliationResult }> {
    await init();
    const reportingMonth = String(input.reportingMonth || getCurrentNepalMonth()).trim();
    if (!isValidReportingMonth(reportingMonth)) {
      throw new Error('Reporting month must use YYYY-MM format.');
    }
    if (!VALID_ALLOCATION_METHODS.has(String(input.method || ''))) {
      throw new Error('Invalid overhead allocation method.');
    }

    const expenseTypeScope: 'ALL' | ExpenseType = input.expenseTypeScope || 'ALL';
    if (!['ALL', 'ACTUAL', 'BUDGETED'].includes(expenseTypeScope)) {
      throw new Error('Invalid expenseTypeScope.');
    }
    const volumeScope: 'ALL' | VolumeClassification = input.volumeScope || 'ALL';
    if (!['ALL', 'ACTUAL', 'PROJECTED'].includes(volumeScope)) {
      throw new Error('Invalid volumeScope.');
    }

    if (input.customPercentages && typeof input.customPercentages === 'object') {
      for (const [k, rawPct] of Object.entries(input.customPercentages)) {
        const pct = requireNumericField(rawPct, `Allocation percentage for ${k}`, false);
        if (pct > 100) {
          throw new Error(`Allocation percentage for ${k} cannot exceed 100%.`);
        }
      }
    }

    const { summary: overheadSummary } = await listFixedOverhead({
      accountingPeriod: reportingMonth,
      status: 'ACTIVE',
      expenseType: expenseTypeScope,
    });

    const unitEconomicsLines = await listUnitEconomics({
      reportingMonth,
      volumeClassification: volumeScope,
      includeInactive: false,
    });

    // Validates method, single-product target, 0..100% range, sum <= 100%, and reconciles allocated + unallocated
    const calculation = allocateOverheadAndCalculate(unitEconomicsLines, overheadSummary.totalMonthlyOverhead, {
      method: input.method,
      targetUnitEconomicsId: input.targetUnitEconomicsId || null,
      customPercentages: input.customPercentages || {},
    });

    const now = new Date().toISOString();
    const configId = uuidv4();
    const previousConfigs = store.allocationConfigs.map((c) => ({ ...c, items: [...c.items] }));

    const newItems: StoredAllocationItem[] = calculation.lines.map((line) => ({
      id: uuidv4(),
      allocationConfigId: configId,
      unitEconomicsId: line.id,
      allocationPercentage: roundFinancial(line.allocationPercentage, 4),
      allocationShare: roundFinancial(line.allocationShare, 6),
      allocatedOverhead: roundFinancial(line.allocatedOverhead, 2),
      createdAt: now,
      updatedAt: now,
    }));

    const newConfig: StoredAllocationConfig = {
      id: configId,
      reportingMonth,
      method: input.method,
      targetUnitEconomicsId: input.targetUnitEconomicsId || null,
      expenseTypeScope,
      volumeScope,
      totalOverheadPool: roundFinancial(calculation.totalOverhead, 2),
      allocatedOverhead: roundFinancial(calculation.allocatedOverhead, 2),
      unallocatedOverhead: roundFinancial(calculation.unallocatedOverhead, 2),
      notes: input.notes ? String(input.notes).trim() : null,
      isActive: true,
      updatedById: actor?.id || null,
      createdAt: now,
      updatedAt: now,
      items: newItems,
    };

    const previousActive = store.allocationConfigs.find((c) => c.reportingMonth === reportingMonth && c.isActive) || null;

    // Transactional local + Supabase mutation with rollback guarantee
    try {
      // Deactivate previous active configs for this month so duplicate active configs cannot exist
      store.allocationConfigs = store.allocationConfigs.map((c) =>
        c.reportingMonth === reportingMonth && c.isActive ? { ...c, isActive: false, updatedAt: now } : c
      );
      store.allocationConfigs.unshift(newConfig);

      if (!disableSupabase) {
        await supabaseAdmin
          .from('OverheadAllocationConfig')
          .update({ isActive: false, updatedAt: now })
          .eq('reportingMonth', reportingMonth)
          .eq('isActive', true);

        const cfgDbRow = { ...newConfig };
        delete (cfgDbRow as any).items;
        const { error: cfgErr } = await supabaseAdmin.from('OverheadAllocationConfig').insert([cfgDbRow]);
        if (cfgErr && !String(cfgErr.message || '').includes('does not exist') && !String(cfgErr.code || '').includes('PGRST')) {
          throw new Error(cfgErr.message);
        }

        if (newItems.length > 0 && !cfgErr) {
          const { error: itemErr } = await supabaseAdmin.from('OverheadAllocationItem').insert(newItems);
          if (itemErr) {
            // Rollback config insert
            await supabaseAdmin.from('OverheadAllocationConfig').delete().eq('id', configId);
            throw new Error(itemErr.message);
          }
        }
      }

      persistLocal();
    } catch (err) {
      store.allocationConfigs = previousConfigs;
      throw err;
    }

    await recordFinancialAudit(
      {
        entityType: 'ALLOCATION_CONFIG',
        entityId: configId,
        action: 'ALLOCATION_SAVED',
        previousData: previousActive,
        newData: newConfig,
      },
      actor
    );
    await broadcastServerChange('revenue', 'UPDATE', configId, newConfig);

    return { config: newConfig, calculation };
  }

  // --------------------------------------------------------------------------
  // 4. HISTORICAL PERIOD SNAPSHOTS (IMMUTABLE POINT-IN-TIME REPORTS)
  // --------------------------------------------------------------------------
  async function createFinancialSnapshot(
    input: {
      reportingMonth: string;
      label?: string;
      expenseTypeScope?: 'ALL' | ExpenseType;
      volumeScope?: 'ALL' | VolumeClassification;
    },
    actor?: FinancialActor
  ): Promise<StoredFinancialSnapshot> {
    await init();
    const workspace = await getAllocationWorkspace({
      reportingMonth: input.reportingMonth,
      expenseTypeScope: input.expenseTypeScope,
      volumeScope: input.volumeScope,
    });

    const now = new Date().toISOString();
    const label =
      String(input.label || '').trim() ||
      `${workspace.reportingMonth} Snapshot (${workspace.calculation.method.replace(/_/g, ' ')})`;

    const snapshotConfig: StoredAllocationConfig = workspace.savedConfig || {
      id: 'ephemeral-preview',
      reportingMonth: workspace.reportingMonth,
      method: workspace.calculation.method,
      targetUnitEconomicsId: null,
      expenseTypeScope: workspace.expenseTypeScope,
      volumeScope: workspace.volumeScope,
      totalOverheadPool: roundFinancial(workspace.calculation.totalOverhead, 2),
      allocatedOverhead: roundFinancial(workspace.calculation.allocatedOverhead, 2),
      unallocatedOverhead: roundFinancial(workspace.calculation.unallocatedOverhead, 2),
      isActive: true,
      createdAt: now,
      updatedAt: now,
      items: [],
    };

    const snapshot: StoredFinancialSnapshot = {
      id: uuidv4(),
      reportingMonth: workspace.reportingMonth,
      label,
      allocationMethod: workspace.calculation.method,
      expenseTypeScope: workspace.expenseTypeScope,
      volumeScope: workspace.volumeScope,
      totalFixedOverhead: roundFinancial(workspace.calculation.totalOverhead, 2),
      allocatedOverhead: roundFinancial(workspace.calculation.allocatedOverhead, 2),
      unallocatedOverhead: roundFinancial(workspace.calculation.unallocatedOverhead, 2),
      totalRevenue: roundFinancial(workspace.calculation.companySummary.totalRevenue, 2),
      totalDirectCosts: roundFinancial(workspace.calculation.companySummary.totalDirectCosts, 2),
      totalContribution: roundFinancial(workspace.calculation.companySummary.totalContribution, 2),
      companyOperatingProfit: roundFinancial(workspace.calculation.companySummary.companyOperatingProfit, 2),
      assumptionsJson: {
        config: snapshotConfig,
        unitEconomicsLines: workspace.unitEconomicsLines,
        overheadExpenses: workspace.overheadSummary.items,
      },
      resultsJson: workspace.calculation,
      createdById: actor?.id || null,
      createdByName: actor?.name || null,
      createdAt: now,
    };

    if (!disableSupabase) {
      const { error } = await supabaseAdmin.from('FinancialPeriodSnapshot').insert([snapshot]);
      if (error && !isSupabaseMissingSchemaError(error)) {
        throw new Error(`Failed to persist financial snapshot: ${error.message}`);
      }
    }

    store.snapshots.unshift(snapshot);
    persistLocal();

    await recordFinancialAudit(
      {
        entityType: 'SNAPSHOT',
        entityId: snapshot.id,
        action: 'SNAPSHOT_CREATED',
        newData: {
          reportingMonth: snapshot.reportingMonth,
          label: snapshot.label,
          allocationMethod: snapshot.allocationMethod,
          companyOperatingProfit: snapshot.companyOperatingProfit,
        },
      },
      actor
    );

    return snapshot;
  }

  async function listSnapshots(reportingMonth?: string): Promise<StoredFinancialSnapshot[]> {
    await init();
    if (!reportingMonth || reportingMonth === 'ALL') {
      return store.snapshots;
    }
    return store.snapshots.filter((s) => s.reportingMonth === reportingMonth);
  }

  async function listFinancialAuditEvents(limit: number = 100): Promise<StoredFinancialAuditEvent[]> {
    await init();
    return store.auditEvents.slice(0, Math.min(300, Math.max(1, limit)));
  }

  async function recordPaymentAudit(
    params: {
      paymentId: string;
      repairId: string;
      repairNumber?: string;
      amount: number;
      method: string;
      previousTotalPaid: number;
      newTotalPaid: number;
      paymentStatus: string;
      notes?: string | null;
    },
    actor?: FinancialActor
  ): Promise<void> {
    await init();
    await recordFinancialAudit(
      {
        entityType: 'PAYMENT',
        entityId: params.paymentId,
        action: 'PAYMENT_RECORDED',
        previousData: { repairId: params.repairId, repairNumber: params.repairNumber, totalPaid: params.previousTotalPaid },
        newData: {
          repairId: params.repairId,
          repairNumber: params.repairNumber,
          amount: params.amount,
          method: params.method,
          totalPaid: params.newTotalPaid,
          paymentStatus: params.paymentStatus,
        },
        reason: params.notes || null,
      },
      actor
    );
  }

  return {
    init,
    listUnitEconomics,
    createUnitEconomics,
    updateUnitEconomics,
    archiveUnitEconomics,
    listFixedOverhead,
    createFixedOverhead,
    updateFixedOverhead,
    getAllocationWorkspace,
    saveAllocationConfig,
    createFinancialSnapshot,
    listSnapshots,
    listFinancialAuditEvents,
    recordPaymentAudit,
  };
}

export const financialStorage = createFinancialStorage();
