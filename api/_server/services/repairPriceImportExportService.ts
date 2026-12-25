import ExcelJS from 'exceljs';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { broadcastServerChange } from './realtimeSync';

export const IMPORT_MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (fits safely within Vercel 4.5 MB payload limit)
export const IMPORT_MAX_ROWS = 2000;
export const IMPORT_BATCH_CHUNK_SIZE = 100;

export type ImportMode = 'ADD_ONLY' | 'UPDATE_ONLY' | 'ADD_AND_UPDATE';
export type ExportFormat = 'xlsx' | 'csv';
export type ExportScope = 'all' | 'filtered' | 'current_view' | 'brands' | 'models' | 'categories' | 'selected';
export type TemplateType = 'complete' | 'price-update' | 'new-models';

export const ALLOWED_PRICE_TYPES = [
  'FIXED',
  'STARTING_FROM',
  'ON_INSPECTION',
  'CONTACT_FOR_PRICE',
] as const;
export type AllowedPriceType = (typeof ALLOWED_PRICE_TYPES)[number];

export const ALLOWED_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type AllowedStatus = (typeof ALLOWED_STATUSES)[number];

export const ALLOWED_DEVICE_TYPES = ['Smartphone', 'Tablet', 'iPad', 'Laptop', 'Smart TV'] as const;

export interface RepairPriceOverlayContext {
  inMemoryPricesOverlay: Map<string, any>;
  deletedPriceIds: Set<string>;
  notifyChanged: () => void;
}

export interface ParsedSpreadsheetRowInput {
  rowNumber: number;
  id?: string;
  brand: string;
  model: string;
  variant?: string | null;
  category?: string;
  serviceName: string;
  description?: string | null;
  price?: unknown;
  priceType?: string;
  status?: unknown;
  estimatedTime?: string | null;
  deviceType?: string | null;
  originalPrice?: unknown;
  rawRow: Record<string, unknown>;
}

export interface FieldValidationError {
  field: string;
  message: string;
}

export type PreviewRowAction =
  | 'CREATE'
  | 'UPDATE'
  | 'UNCHANGED'
  | 'SKIP'
  | 'DUPLICATE'
  | 'INVALID';

export interface PreviewImportRow {
  rowNumber: number;
  action: PreviewRowAction;
  isValid: boolean;
  targetId: string | null;
  brand: string;
  model: string;
  variant: string | null;
  category: string;
  serviceName: string;
  description: string | null;
  price: number;
  priceType: AllowedPriceType;
  status: AllowedStatus;
  estimatedTime: string | null;
  deviceType: string | null;
  originalPrice: number | null;
  existingPrice: number | null;
  newPrice: number | null;
  priceChanged: boolean;
  priceDelta: number | null;
  existingStatus: AllowedStatus | null;
  existingPriceType: AllowedPriceType | null;
  changedFields: string[];
  invalidField: string | null;
  reason: string | null;
  errors: FieldValidationError[];
  providedFields: string[];
}

export interface ImportPreviewSummary {
  totalRows: number;
  validRows: number;
  newCount: number;
  updateCount: number;
  priceChangedCount: number;
  unchangedCount: number;
  skippedCount: number;
  duplicateCount: number;
  invalidCount: number;
  actionableCount: number;
}

export interface ImportPreviewResult {
  mode: ImportMode;
  fileName: string;
  fileSize: number;
  detectedColumns: string[];
  unexpectedColumns: string[];
  missingColumns: string[];
  summary: ImportPreviewSummary;
  rows: PreviewImportRow[];
}

export interface ImportExecutionResult {
  status: 'COMPLETE_SUCCESS' | 'PARTIAL_SUCCESS' | 'FAILED';
  mode: ImportMode;
  submissionId: string;
  fileName: string;
  fileSize: number;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  unchangedCount: number;
  failedCount: number;
  message: string;
  createdIds: string[];
  updatedIds: string[];
  errors: Array<{
    rowNumber: number;
    brand: string;
    model: string;
    serviceName: string;
    invalidField: string | null;
    reason: string;
  }>;
  completedAt: string;
  deduplicated?: boolean;
}

// Track active and recent import submissions to prevent double-submission / duplicate retries
const activeSubmissions = new Set<string>();
const completedSubmissions = new Map<string, { result: ImportExecutionResult; expiresAt: number }>();

function cleanupExpiredSubmissions() {
  const now = Date.now();
  for (const [key, val] of completedSubmissions.entries()) {
    if (val.expiresAt <= now) {
      completedSubmissions.delete(key);
    }
  }
}

// ==========================================
// Metadata & Sanitization Helpers
// ==========================================
export function parseServiceItem(item: any, isPublic: boolean = false, sanitizePublicDesc?: (s: any, d?: string | null) => string) {
  if (!item) return item;
  let originalPrice: number | null = null;
  let rating: number | null = null;
  let ratingCount: number | null = null;
  let deviceType: string | null = null;
  let customIcon: string | null = null;
  let cleanNotes = item.notes || '';

  if (item.notes && typeof item.notes === 'string' && item.notes.includes('<!--MTS_META:')) {
    try {
      const match = item.notes.match(/<!--MTS_META:([\s\S]*?)-->/);
      if (match && match[1]) {
        const meta = JSON.parse(match[1]);
        if (meta.originalPrice !== undefined && meta.originalPrice !== null && !isNaN(Number(meta.originalPrice))) {
          originalPrice = Number(meta.originalPrice);
        }
        if (meta.rating !== undefined && meta.rating !== null && !isNaN(Number(meta.rating))) {
          rating = Number(meta.rating);
        }
        if (meta.ratingCount !== undefined && meta.ratingCount !== null && !isNaN(Number(meta.ratingCount))) {
          ratingCount = Number(meta.ratingCount);
        }
        if (meta.deviceType) deviceType = String(meta.deviceType).trim();
        if (meta.icon) customIcon = String(meta.icon).trim();
        cleanNotes = item.notes.replace(/<!--MTS_META:[\s\S]*?-->/, '').trim();
      }
    } catch {
      // ignore malformed metadata tag
    }
  }

  if (!deviceType) {
    const text = `${item.brand || ''} ${item.model || ''} ${item.serviceName || ''} ${item.category || ''}`.toLowerCase();
    if (text.includes('macbook') || text.includes('laptop') || text.includes('notebook') || text.includes('thinkpad')) {
      deviceType = 'Laptop';
    } else if (text.includes('smart tv') || text.includes('television') || text.includes('oled tv') || text.includes('bravia')) {
      deviceType = 'Smart TV';
    } else if (text.includes('ipad')) {
      deviceType = 'iPad';
    } else if (text.includes('tablet') || text.includes('tab ') || text.includes('tab-')) {
      deviceType = 'Tablet';
    } else {
      deviceType = 'Smartphone';
    }
  }

  const result: any = {
    ...item,
    notes: cleanNotes || null,
    originalPrice,
    rating,
    ratingCount,
    deviceType,
    icon: customIcon || null,
  };

  if (isPublic) {
    delete result.createdBy;
    delete result.updatedBy;
    if (sanitizePublicDesc) {
      if (result.description) {
        result.description = sanitizePublicDesc(result, result.description);
      }
      if (result.problem) {
        result.problem = sanitizePublicDesc(result, result.problem);
      }
    }
  }

  return result;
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
  const baseNotes = notes ? String(notes).replace(/<!--MTS_META:[\s\S]*?-->/, '').trim() : '';
  const metaObj: any = {};
  if (meta.originalPrice !== undefined && meta.originalPrice !== null && !isNaN(Number(meta.originalPrice)) && Number(meta.originalPrice) > 0) {
    metaObj.originalPrice = Number(meta.originalPrice);
  }
  if (meta.rating !== undefined && meta.rating !== null && !isNaN(Number(meta.rating)) && Number(meta.rating) > 0) {
    metaObj.rating = Number(meta.rating);
  }
  if (meta.ratingCount !== undefined && meta.ratingCount !== null && !isNaN(Number(meta.ratingCount)) && Number(meta.ratingCount) > 0) {
    metaObj.ratingCount = Number(meta.ratingCount);
  }
  if (meta.deviceType && meta.deviceType.trim()) {
    metaObj.deviceType = meta.deviceType.trim();
  }
  if (meta.icon && meta.icon.trim()) {
    metaObj.icon = meta.icon.trim();
  }

  if (Object.keys(metaObj).length > 0) {
    const metaTag = `<!--MTS_META:${JSON.stringify(metaObj)}-->`;
    return baseNotes ? `${baseNotes}\n${metaTag}` : metaTag;
  }
  return baseNotes || null;
}

// ==========================================
// Spreadsheet Formula Injection Neutralization & XML/CSV Sanitization
// ==========================================
const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
// XML 1.0 forbids C0 control chars except \t (0x09), \n (0x0A), \r (0x0D), plus DEL/BOM-in-cell/nonchars
const INVALID_XML_CONTROL_CHARS_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/g;
const MAX_EXCEL_CELL_CHARS = 32767;

export function sanitizeSpreadsheetText(raw: string): string {
  const cleaned = raw
    .replace(INVALID_XML_CONTROL_CHARS_REGEX, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  return cleaned.length > MAX_EXCEL_CELL_CHARS
    ? cleaned.slice(0, MAX_EXCEL_CELL_CHARS)
    : cleaned;
}

export function sanitizeSpreadsheetCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  if (typeof value === 'boolean') {
    return value;
  }
  const str = sanitizeSpreadsheetText(String(value));
  if (str.length === 0) return '';
  if (FORMULA_PREFIX_REGEX.test(str) || FORMULA_PREFIX_REGEX.test(str.trimStart())) {
    const prefixed = `'${str}`;
    return prefixed.length > MAX_EXCEL_CELL_CHARS
      ? prefixed.slice(0, MAX_EXCEL_CELL_CHARS)
      : prefixed;
  }
  return str;
}

export function sanitizeCsvRow(
  values: Array<string | number | boolean>,
  expectedColumnCount?: number
): string {
  const normalizedValues =
    typeof expectedColumnCount === 'number' && expectedColumnCount > 0
      ? Array.from({ length: expectedColumnCount }, (_, idx) =>
          idx < values.length ? values[idx] : ''
        )
      : values;

  return normalizedValues
    .map((val) => {
      const safeVal = sanitizeSpreadsheetCell(val);
      if (typeof safeVal === 'number') {
        return Number.isFinite(safeVal) ? String(safeVal) : '';
      }
      if (typeof safeVal === 'boolean') {
        return safeVal ? 'TRUE' : 'FALSE';
      }
      const str = String(safeVal);
      if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    })
    .join(',');
}

export function buildCsvBuffer(headers: string[], rows: Array<Array<string | number | boolean>>): Buffer {
  const colCount = headers.length;
  const lines = [
    sanitizeCsvRow(headers, colCount),
    ...rows.map((r) => sanitizeCsvRow(r, colCount)),
  ];
  // Prepend UTF-8 BOM and strictly delimit records with CRLF so Microsoft Excel parses UTF-8 & multiline fields cleanly
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf-8');
}

function sanitizeWorksheetName(rawName: string, usedNames: Set<string>): string {
  let base = sanitizeSpreadsheetText(rawName || 'Sheet')
    .replace(/[*?:\\/[\]]/g, '_')
    .trim()
    .slice(0, 31);
  if (!base) base = 'Sheet';
  let candidate = base;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tag = `_${suffix++}`;
    candidate = `${base.slice(0, 31 - tag.length)}${tag}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export async function buildExcelBufferFromArrays(
  sheets: Array<{
    name: string;
    headers: string[];
    rows: Array<Array<string | number | boolean>>;
    colWidths?: number[];
  }>
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MTS LAB';
  workbook.lastModifiedBy = 'MTS LAB';
  const now = new Date();
  workbook.created = now;
  workbook.modified = now;

  const usedSheetNames = new Set<string>();

  for (const sheet of sheets) {
    const safeSheetName = sanitizeWorksheetName(sheet.name, usedSheetNames);
    const worksheet = workbook.addWorksheet(safeSheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const safeHeaders = sheet.headers.map((h) => sanitizeSpreadsheetCell(h));
    const safeRows = sheet.rows.map((row) =>
      Array.from({ length: safeHeaders.length }, (_, idx) =>
        sanitizeSpreadsheetCell(idx < row.length ? row[idx] : '')
      )
    );

    // Column widths
    worksheet.columns = safeHeaders.map((h, idx) => {
      let width = sheet.colWidths?.[idx];
      if (!width || width <= 0) {
        let maxLen = String(h).length;
        for (let r = 0; r < Math.min(safeRows.length, 60); r++) {
          const rawCell = safeRows[r]?.[idx];
          const firstLine = String(rawCell ?? '').split('\n')[0] || '';
          if (firstLine.length > maxLen) maxLen = firstLine.length;
        }
        width = Math.min(Math.max(maxLen + 4, 12), 48);
      }
      return { width };
    });

    // Header row (Row 1) with bold styling and clean border/fill
    const headerRow = worksheet.addRow(safeHeaders);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF1F5F9' },
      };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    });

    // Data rows with true numeric types & clean blank cells
    for (const row of safeRows) {
      const excelRowValues = row.map((cell) => {
        if (cell === '' || cell === null || cell === undefined) return null;
        if (typeof cell === 'boolean') return cell ? 'TRUE' : 'FALSE';
        return cell;
      });
      const addedRow = worksheet.addRow(excelRowValues);
      addedRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        const val = cell.value;
        cell.font = { name: 'Calibri', size: 11 };
        if (typeof val === 'number' && Number.isFinite(val)) {
          cell.numFmt = Number.isInteger(val) ? '#,##0' : '#,##0.##';
          cell.alignment = { vertical: 'top', horizontal: 'right' };
        } else {
          cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: false };
        }
        void colNumber;
      });
    }

    if (safeHeaders.length > 0 && safeRows.length > 0) {
      worksheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: safeHeaders.length },
      };
    }
  }

  const rawOutput = await workbook.xlsx.writeBuffer();
  const buffer = Buffer.isBuffer(rawOutput) ? rawOutput : Buffer.from(rawOutput);

  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('Generated .xlsx buffer failed OOXML ZIP signature verification.');
  }

  return buffer;
}

// ==========================================
// File Validation & Parsing
// ==========================================
const HEADER_ALIASES: Record<string, string> = {
  id: 'id',
  service_id: 'id',
  serviceid: 'id',
  record_id: 'id',
  recordid: 'id',

  brand: 'brand',
  brand_name: 'brand',
  brandname: 'brand',
  device_brand: 'brand',
  devicebrand: 'brand',
  make: 'brand',

  model: 'model',
  model_name: 'model',
  modelname: 'model',
  device_model: 'model',
  devicemodel: 'model',

  variant: 'variant',
  model_variant: 'variant',
  modelvariant: 'variant',

  category: 'category',
  service_category: 'category',
  servicecategory: 'category',
  repair_category: 'category',

  service_name: 'serviceName',
  servicename: 'serviceName',
  service: 'serviceName',
  repair_service: 'serviceName',
  repair_service_name: 'serviceName',
  problem: 'serviceName',
  service_problem: 'serviceName',

  description: 'description',
  service_description: 'description',
  servicedescription: 'description',
  technical_notes: 'description',
  notes: 'description',

  price: 'price',
  price_npr: 'price',
  pricenpr: 'price',
  npr_price: 'price',
  repair_price: 'price',
  amount: 'price',
  cost: 'price',

  price_type: 'priceType',
  pricetype: 'priceType',
  pricing_type: 'priceType',

  status: 'status',
  is_active: 'status',
  isactive: 'status',
  active: 'status',
  visibility: 'status',

  estimated_time: 'estimatedTime',
  estimatedtime: 'estimatedTime',
  estimated_turnaround: 'estimatedTime',
  turnaround: 'estimatedTime',

  device_type: 'deviceType',
  devicetype: 'deviceType',
  hardware_type: 'deviceType',

  original_price: 'originalPrice',
  original_price_npr: 'originalPrice',
  originalprice: 'originalPrice',
  mrp: 'originalPrice',

  // Read-only export columns (safely ignored on re-import without flagging unexpected)
  created_at: '__readonly__',
  createdat: '__readonly__',
  creation_date: '__readonly__',
  updated_at: '__readonly__',
  updatedat: '__readonly__',
  last_updated: '__readonly__',
  last_updated_date: '__readonly__',
};

export function normalizeHeaderName(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\*+/g, '')
    .replace(/\((required|optional)\)/gi, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function validateUploadFile(file: { originalname?: string; buffer?: Buffer; size?: number }): {
  ext: 'xlsx' | 'csv';
  fileName: string;
  fileSize: number;
} {
  const fileName = String(file?.originalname || '').trim();
  const buffer = file?.buffer;
  const fileSize = buffer ? buffer.length : Number(file?.size || 0);

  if (!fileName || !buffer || fileSize === 0) {
    throw new Error('Uploaded file is empty. Please choose a valid .xlsx or .csv file.');
  }
  if (fileSize > IMPORT_MAX_FILE_SIZE_BYTES) {
    throw new Error(`File exceeds maximum allowed size of ${Math.round(IMPORT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB.`);
  }

  const lowerName = fileName.toLowerCase();
  const extMatch = lowerName.endsWith('.xlsx') ? 'xlsx' : lowerName.endsWith('.csv') ? 'csv' : null;
  if (!extMatch) {
    throw new Error('Unsupported file format. Only Excel (.xlsx) and CSV (.csv) files are accepted.');
  }

  // Content signature validation (never trust extension alone)
  if (extMatch === 'xlsx') {
    const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
    if (!isZip) {
      throw new Error('Invalid Excel (.xlsx) file content. The file signature does not match a valid .xlsx workbook.');
    }
  } else {
    // CSV content checks: block binary signatures, NUL bytes, and HTML/script payloads
    const hasNullBytes = buffer.includes(0x00);
    const isBinaryMagic =
      (buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) || // PK (zip/xlsx)
      (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) || // MZ (exe/dll)
      (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF') ||
      (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46); // ELF
    if (hasNullBytes || isBinaryMagic) {
      throw new Error('Invalid CSV file content. Binary or executable file content is not allowed.');
    }
    const sampleHead = buffer.subarray(0, Math.min(buffer.length, 512)).toString('utf-8').trimStart().toLowerCase();
    if (sampleHead.startsWith('<!doctype') || sampleHead.startsWith('<html') || sampleHead.startsWith('<script')) {
      throw new Error('Invalid CSV file content. HTML or script payloads are not permitted.');
    }
  }

  return { ext: extMatch, fileName, fileSize };
}

function parseCsvMatrix(csvText: string): string[][] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r') {
        if (cleanText[i + 1] === '\n') i++;
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else if (ch === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

function unwrapExcelJsCellValue(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  if (typeof value === 'boolean') return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  if (typeof value === 'object') {
    const obj = value as Record<string, any>;
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part: any) => String(part?.text ?? '')).join('');
    }
    if (typeof obj.text === 'string') {
      return obj.text;
    }
    if ('result' in obj) {
      return unwrapExcelJsCellValue(obj.result);
    }
    if ('error' in obj) {
      return '';
    }
  }
  return String(value);
}

export async function parseSpreadsheetBuffer(
  buffer: Buffer,
  ext: 'xlsx' | 'csv',
  mode: ImportMode
): Promise<{
  detectedColumns: string[];
  unexpectedColumns: string[];
  missingColumns: string[];
  rows: ParsedSpreadsheetRowInput[];
}> {
  let matrix: any[][] = [];

  if (ext === 'csv') {
    const csvStr = buffer.toString('utf-8');
    matrix = parseCsvMatrix(csvStr);
  } else {
    if (buffer.includes(Buffer.from('vbaProject.bin', 'utf-8'))) {
      throw new Error('Macro-enabled workbooks are not permitted for security reasons. Please save as standard .xlsx or .csv.');
    }

    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as any);
    } catch {
      throw new Error('Unable to read Excel (.xlsx) workbook. The file may be corrupted or password-protected.');
    }

    const ws = wb.worksheets[0];
    if (!ws) {
      throw new Error('Excel workbook contains no worksheets.');
    }

    const headerColCount = Math.max(ws.getRow(1).cellCount || 0, ws.columnCount || 0);
    const maxRowsToRead = Math.min(ws.rowCount || 0, IMPORT_MAX_ROWS + 250);
    for (let r = 1; r <= maxRowsToRead; r++) {
      const excelRow = ws.getRow(r);
      const colLimit = Math.max(headerColCount, excelRow.cellCount || 0);
      const rowCells: any[] = [];
      for (let c = 1; c <= colLimit; c++) {
        rowCells.push(unwrapExcelJsCellValue(excelRow.getCell(c).value));
      }
      matrix.push(rowCells);
    }
  }

  if (!matrix || matrix.length === 0) {
    throw new Error('Spreadsheet is empty. Please include column headers and at least one service row.');
  }

  const headerRow = matrix[0] || [];
  const detectedColumns: string[] = [];
  const unexpectedColumns: string[] = [];
  const columnFieldMap = new Map<number, string>();
  const mappedFields = new Set<string>();

  for (let colIdx = 0; colIdx < headerRow.length; colIdx++) {
    const rawHeader = String(headerRow[colIdx] ?? '').trim();
    if (!rawHeader) continue;
    detectedColumns.push(rawHeader);

    const normalized = normalizeHeaderName(rawHeader);
    const targetField = HEADER_ALIASES[normalized];
    if (!targetField) {
      unexpectedColumns.push(rawHeader);
    } else if (targetField !== '__readonly__') {
      if (!columnFieldMap.has(colIdx)) {
        columnFieldMap.set(colIdx, targetField);
        mappedFields.add(targetField);
      }
    }
  }

  if (detectedColumns.length === 0 || mappedFields.size === 0) {
    throw new Error('No recognized column headers found. Download an official template to see the supported columns.');
  }

  const missingColumns: string[] = [];
  const hasIdCol = mappedFields.has('id');
  const requiredFields =
    mode === 'UPDATE_ONLY' && hasIdCol
      ? ['price']
      : ['brand', 'model', 'serviceName', 'price'];

  for (const reqField of requiredFields) {
    if (!mappedFields.has(reqField)) {
      missingColumns.push(reqField);
    }
  }
  if (mode !== 'UPDATE_ONLY' && !mappedFields.has('category')) {
    missingColumns.push('category');
  }

  if (missingColumns.length > 0) {
    throw new Error(
      `Missing required column(s): ${missingColumns.join(', ')}. Download an official template to ensure required headers match.`
    );
  }

  const rows: ParsedSpreadsheetRowInput[] = [];
  for (let rIdx = 1; rIdx < matrix.length; rIdx++) {
    const rawCells = matrix[rIdx] || [];
    const isCompletelyEmpty = rawCells.every((cell) => String(cell ?? '').trim() === '');
    if (isCompletelyEmpty) {
      continue;
    }

    const rowObj: Record<string, any> = {};
    const rawRow: Record<string, unknown> = {};

    columnFieldMap.forEach((field, colIdx) => {
      const cellVal = rawCells[colIdx];
      rowObj[field] = cellVal;
    });

    for (let c = 0; c < headerRow.length; c++) {
      const h = String(headerRow[c] ?? '').trim();
      if (h) rawRow[h] = rawCells[c] ?? '';
    }

    rows.push({
      rowNumber: rIdx + 1, // 1-indexed spreadsheet row number (row 1 = headers)
      id: rowObj.id !== undefined && rowObj.id !== null ? String(rowObj.id).trim() : '',
      brand: rowObj.brand !== undefined && rowObj.brand !== null ? String(rowObj.brand).trim() : '',
      model: rowObj.model !== undefined && rowObj.model !== null ? String(rowObj.model).trim() : '',
      variant:
        rowObj.variant !== undefined && rowObj.variant !== null && String(rowObj.variant).trim() !== ''
          ? String(rowObj.variant).trim()
          : null,
      category: rowObj.category !== undefined ? String(rowObj.category).trim() : undefined,
      serviceName: rowObj.serviceName !== undefined && rowObj.serviceName !== null ? String(rowObj.serviceName).trim() : '',
      description:
        rowObj.description !== undefined && rowObj.description !== null
          ? String(rowObj.description).trim()
          : undefined,
      price: rowObj.price,
      priceType: rowObj.priceType !== undefined ? String(rowObj.priceType).trim() : undefined,
      status: rowObj.status,
      estimatedTime:
        rowObj.estimatedTime !== undefined && rowObj.estimatedTime !== null
          ? String(rowObj.estimatedTime).trim()
          : undefined,
      deviceType:
        rowObj.deviceType !== undefined && rowObj.deviceType !== null
          ? String(rowObj.deviceType).trim()
          : undefined,
      originalPrice: rowObj.originalPrice,
      rawRow,
    });
  }

  if (rows.length === 0) {
    throw new Error('The uploaded spreadsheet contains headers but zero data rows.');
  }

  if (rows.length > IMPORT_MAX_ROWS) {
    throw new Error(
      `Spreadsheet contains ${rows.length} rows, exceeding the maximum batch size of ${IMPORT_MAX_ROWS} rows. Please split into smaller files.`
    );
  }

  return {
    detectedColumns,
    unexpectedColumns,
    missingColumns,
    rows,
  };
}

// ==========================================
// Validation, Normalization & Matching
// ==========================================
function normText(val: string | null | undefined): string {
  return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normVariant(val: string | null | undefined): string {
  const clean = normText(val);
  return clean === 'standard' ? '' : clean;
}

function buildExactBusinessKey(brand: string, model: string, variant: string | null | undefined, serviceName: string): string {
  return `${normText(brand)}|${normText(model)}|${normVariant(variant)}|${normText(serviceName)}`;
}

function buildLooseBusinessKey(brand: string, model: string, serviceName: string): string {
  return `${normText(brand)}|${normText(model)}|${normText(serviceName)}`;
}

function parseStrictNumericPrice(raw: unknown): { ok: true; value: number | null } | { ok: false; message: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { ok: false, message: 'Price must be a finite number.' };
    if (raw < 0) return { ok: false, message: 'Price cannot be negative.' };
    if (raw > 10_000_000) return { ok: false, message: 'Price exceeds maximum allowed NPR limit (10,000,000).' };
    return { ok: true, value: Math.round(raw * 100) / 100 };
  }

  const str = String(raw).trim();
  if (str === '') {
    return { ok: true, value: null };
  }

  if (FORMULA_PREFIX_REGEX.test(str) && !/^-\d/.test(str)) {
    return { ok: false, message: 'Formulas or leading operators are not permitted in numeric price cells.' };
  }

  if (str.startsWith('-')) {
    return { ok: false, message: 'Price cannot be negative.' };
  }

  // Accept strict digits with optional thousand-comma separators and optional decimals
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(str)) {
    return { ok: false, message: `Invalid numeric price "${str}". Enter a non-negative number in NPR (e.g. 7500 or 7500.50).` };
  }

  const parsed = Number(str.replace(/,/g, ''));
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { ok: false, message: `Invalid numeric price "${str}".` };
  }
  if (parsed > 10_000_000) {
    return { ok: false, message: 'Price exceeds maximum allowed NPR limit (10,000,000).' };
  }
  return { ok: true, value: Math.round(parsed * 100) / 100 };
}

function parsePriceTypeValue(raw: unknown): { ok: true; value: AllowedPriceType | null } | { ok: false; message: string } {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: true, value: null };
  }
  const normalized = String(raw).trim().toUpperCase().replace(/[\s-]+/g, '_');
  const aliasMap: Record<string, AllowedPriceType> = {
    FIXED: 'FIXED',
    FIXED_PRICE: 'FIXED',
    STARTING_FROM: 'STARTING_FROM',
    ON_INSPECTION: 'ON_INSPECTION',
    PRICE_ON_INSPECTION: 'ON_INSPECTION',
    CONTACT_FOR_PRICE: 'CONTACT_FOR_PRICE',
    QUOTE_ON_REQUEST: 'CONTACT_FOR_PRICE',
  };
  const resolved = aliasMap[normalized];
  if (!resolved) {
    return {
      ok: false,
      message: `Unsupported price_type "${String(raw).trim()}". Supported values: FIXED, STARTING_FROM, ON_INSPECTION, CONTACT_FOR_PRICE.`,
    };
  }
  return { ok: true, value: resolved };
}

function parseStatusValue(raw: unknown): { ok: true; value: AllowedStatus | null } | { ok: false; message: string } {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: true, value: null };
  }
  if (typeof raw === 'boolean') {
    return { ok: true, value: raw ? 'ACTIVE' : 'INACTIVE' };
  }
  const normalized = String(raw).trim().toUpperCase();
  if (['ACTIVE', 'TRUE', 'YES', '1', 'ENABLED'].includes(normalized)) {
    return { ok: true, value: 'ACTIVE' };
  }
  if (['INACTIVE', 'FALSE', 'NO', '0', 'DISABLED'].includes(normalized)) {
    return { ok: true, value: 'INACTIVE' };
  }
  return {
    ok: false,
    message: `Unsupported active/status value "${String(raw).trim()}". Use ACTIVE/INACTIVE or TRUE/FALSE.`,
  };
}

function parseDeviceTypeValue(raw: unknown): { ok: true; value: string | null } | { ok: false; message: string } {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: true, value: null };
  }
  const cleaned = String(raw).trim();
  const matched = ALLOWED_DEVICE_TYPES.find((t) => t.toLowerCase() === cleaned.toLowerCase());
  if (!matched) {
    return {
      ok: false,
      message: `Unsupported device_type "${cleaned}". Allowed: ${ALLOWED_DEVICE_TYPES.join(', ')}.`,
    };
  }
  return { ok: true, value: matched };
}

export async function loadAllRepairPricesSnapshot(overlay?: RepairPriceOverlayContext): Promise<any[]> {
  const { data: rawPrices, error } = await supabaseAdmin
    .from('RepairPrice')
    .select('*')
    .order('brand', { ascending: true })
    .order('model', { ascending: true });

  if (error) {
    throw Object.assign(new Error(`Failed to load repair price catalog: ${error.message}`), {
      code: error.code,
      details: error.details,
    });
  }

  const existingMap = new Map<string, any>();
  const deletedIds = overlay?.deletedPriceIds || new Set<string>();

  (rawPrices || []).forEach((p: any) => {
    if (!deletedIds.has(p.id)) {
      existingMap.set(p.id, p);
    }
  });

  if (overlay?.inMemoryPricesOverlay) {
    overlay.inMemoryPricesOverlay.forEach((val, id) => {
      if (!deletedIds.has(id)) {
        existingMap.set(id, { ...(existingMap.get(id) || {}), ...val });
      }
    });
  }

  return Array.from(existingMap.values()).map((item) => parseServiceItem(item, false));
}

export function evaluateImportRows(
  rawInputs: ParsedSpreadsheetRowInput[],
  existingRecords: any[],
  mode: ImportMode
): {
  summary: ImportPreviewSummary;
  rows: PreviewImportRow[];
} {
  const byId = new Map<string, any>();
  const byExactKey = new Map<string, any[]>();
  const byLooseKey = new Map<string, any[]>();

  for (const rec of existingRecords) {
    if (!rec || !rec.id) continue;
    byId.set(String(rec.id), rec);

    const exactKey = buildExactBusinessKey(rec.brand, rec.model, rec.variant, rec.serviceName || rec.problem);
    const exactArr = byExactKey.get(exactKey) || [];
    exactArr.push(rec);
    byExactKey.set(exactKey, exactArr);

    const looseKey = buildLooseBusinessKey(rec.brand, rec.model, rec.serviceName || rec.problem);
    const looseArr = byLooseKey.get(looseKey) || [];
    looseArr.push(rec);
    byLooseKey.set(looseKey, looseArr);
  }

  const seenFileIds = new Map<string, number>();
  const seenFileBusinessKeys = new Map<string, number>();
  const evaluatedRows: PreviewImportRow[] = [];

  for (const input of rawInputs) {
    const errors: FieldValidationError[] = [];
    const providedFields: string[] = [];

    const idVal = input.id ? String(input.id).trim() : '';
    const brandVal = String(input.brand || '').trim();
    const modelVal = String(input.model || '').trim();
    const variantVal = input.variant !== undefined && input.variant !== null && String(input.variant).trim() !== ''
      ? String(input.variant).trim()
      : null;
    const hasCategoryProvided = input.category !== undefined && String(input.category).trim() !== '';
    const categoryVal = hasCategoryProvided ? String(input.category).trim() : '';
    const serviceNameVal = String(input.serviceName || '').trim();
    const hasDescriptionProvided = input.description !== undefined;
    const descriptionVal = hasDescriptionProvided && String(input.description || '').trim() !== ''
      ? String(input.description).trim()
      : null;
    const hasEstimatedTimeProvided = input.estimatedTime !== undefined && String(input.estimatedTime || '').trim() !== '';
    const estimatedTimeVal = hasEstimatedTimeProvided ? String(input.estimatedTime).trim() : null;

    if (idVal) providedFields.push('id');
    if (brandVal) providedFields.push('brand');
    if (modelVal) providedFields.push('model');
    if (input.variant !== undefined) providedFields.push('variant');
    if (hasCategoryProvided) providedFields.push('category');
    if (serviceNameVal) providedFields.push('serviceName');
    if (hasDescriptionProvided) providedFields.push('description');
    if (hasEstimatedTimeProvided) providedFields.push('estimatedTime');

    // Resolve matching record early if ID provided (useful in UPDATE_ONLY when optional columns omitted)
    let idMatchedRecord: any = null;
    if (idVal) {
      idMatchedRecord = byId.get(idVal) || null;
      if (!idMatchedRecord) {
        errors.push({ field: 'service_id', message: `No existing service found for Service ID "${idVal}".` });
      }
    }

    const effectiveBrand = brandVal || (mode === 'UPDATE_ONLY' && idMatchedRecord ? String(idMatchedRecord.brand || '') : '');
    const effectiveModel = modelVal || (mode === 'UPDATE_ONLY' && idMatchedRecord ? String(idMatchedRecord.model || '') : '');
    const effectiveServiceName = serviceNameVal || (mode === 'UPDATE_ONLY' && idMatchedRecord ? String(idMatchedRecord.serviceName || idMatchedRecord.problem || '') : '');

    if (!effectiveBrand) {
      errors.push({ field: 'brand_name', message: 'Brand name is required.' });
    } else if (effectiveBrand.length > 100) {
      errors.push({ field: 'brand_name', message: 'Brand name must be 100 characters or fewer.' });
    }

    if (!effectiveModel) {
      errors.push({ field: 'model_name', message: 'Model name is required.' });
    } else if (effectiveModel.length > 120) {
      errors.push({ field: 'model_name', message: 'Model name must be 120 characters or fewer.' });
    }

    if (!effectiveServiceName) {
      errors.push({ field: 'service_name', message: 'Service name is required.' });
    } else if (effectiveServiceName.length > 200) {
      errors.push({ field: 'service_name', message: 'Service name must be 200 characters or fewer.' });
    }

    if (variantVal && variantVal.length > 80) {
      errors.push({ field: 'variant', message: 'Variant must be 80 characters or fewer.' });
    }

    // Parse enum & numeric fields
    const priceTypeRes = parsePriceTypeValue(input.priceType);
    if ('message' in priceTypeRes) {
      errors.push({ field: 'price_type', message: priceTypeRes.message });
    } else if (priceTypeRes.value !== null) {
      providedFields.push('priceType');
    }

    const statusRes = parseStatusValue(input.status);
    if ('message' in statusRes) {
      errors.push({ field: 'is_active', message: statusRes.message });
    } else if (statusRes.value !== null) {
      providedFields.push('status');
    }

    const deviceTypeRes = parseDeviceTypeValue(input.deviceType);
    if ('message' in deviceTypeRes) {
      errors.push({ field: 'device_type', message: deviceTypeRes.message });
    } else if (deviceTypeRes.value !== null) {
      providedFields.push('deviceType');
    }

    const priceRes = parseStrictNumericPrice(input.price);
    if ('message' in priceRes) {
      errors.push({ field: 'price', message: priceRes.message });
    } else if (priceRes.value !== null) {
      providedFields.push('price');
    }

    const originalPriceRes = parseStrictNumericPrice(input.originalPrice);
    if ('message' in originalPriceRes) {
      errors.push({ field: 'original_price', message: originalPriceRes.message });
    } else if (originalPriceRes.value !== null) {
      providedFields.push('originalPrice');
    }

    // Determine effective priceType before checking required price
    const tentativePriceType: AllowedPriceType =
      (priceTypeRes.ok && priceTypeRes.value) ||
      (idMatchedRecord?.priceType as AllowedPriceType) ||
      'FIXED';

    const priceRequired = tentativePriceType === 'FIXED' || tentativePriceType === 'STARTING_FROM';
    if (priceRes.ok && priceRequired && priceRes.value === null) {
      errors.push({ field: 'price', message: 'Price (NPR) is required for FIXED and STARTING_FROM services.' });
    }

    // Check database match if not already failed
    let matchedRecord: any = idMatchedRecord;
    let isAmbiguous = false;
    let ambiguousReason: string | null = null;
    let ambiguousField: string | null = null;

    if (idVal && idMatchedRecord) {
      // Protect against mismatched brand/model if both provided alongside Service ID
      if (brandVal && normText(brandVal) !== normText(idMatchedRecord.brand)) {
        isAmbiguous = true;
        ambiguousField = 'brand_name';
        ambiguousReason = `Service ID "${idVal}" belongs to brand "${idMatchedRecord.brand}", not "${brandVal}".`;
      } else if (modelVal && normText(modelVal) !== normText(idMatchedRecord.model)) {
        isAmbiguous = true;
        ambiguousField = 'model_name';
        ambiguousReason = `Service ID "${idVal}" belongs to model "${idMatchedRecord.model}", not "${modelVal}".`;
      }
    } else if (!idVal && effectiveBrand && effectiveModel && effectiveServiceName) {
      const exactKey = buildExactBusinessKey(effectiveBrand, effectiveModel, variantVal, effectiveServiceName);
      const exactMatches = byExactKey.get(exactKey) || [];
      if (exactMatches.length > 1) {
        isAmbiguous = true;
        ambiguousField = 'service_name';
        ambiguousReason = `Ambiguous match: ${exactMatches.length} existing records share Brand "${effectiveBrand}", Model "${effectiveModel}", and Service "${effectiveServiceName}". Include Service ID to update safely.`;
      } else if (exactMatches.length === 1) {
        matchedRecord = exactMatches[0];
      } else if (!variantVal) {
        const looseKey = buildLooseBusinessKey(effectiveBrand, effectiveModel, effectiveServiceName);
        const looseMatches = byLooseKey.get(looseKey) || [];
        if (looseMatches.length > 1) {
          isAmbiguous = true;
          ambiguousField = 'variant';
          ambiguousReason = `Ambiguous match: ${looseMatches.length} variants exist for "${effectiveBrand} ${effectiveModel} - ${effectiveServiceName}". Specify Variant or Service ID.`;
        } else if (looseMatches.length === 1) {
          matchedRecord = looseMatches[0];
        }
      }
    }

    if (isAmbiguous && ambiguousReason) {
      errors.push({ field: ambiguousField || 'service_name', message: ambiguousReason });
    }

    // Category requirement: mandatory for new records; preserved from existing if omitted during update
    const willPotentiallyCreate = !matchedRecord && mode !== 'UPDATE_ONLY';
    if (willPotentiallyCreate && !hasCategoryProvided) {
      errors.push({ field: 'category', message: 'Category is required when adding new services.' });
    } else if (hasCategoryProvided && categoryVal.length > 100) {
      errors.push({ field: 'category', message: 'Category must be 100 characters or fewer.' });
    }

    // Duplicate detection within same spreadsheet
    let duplicateOfRow: number | null = null;
    if (idVal) {
      if (seenFileIds.has(idVal)) {
        duplicateOfRow = seenFileIds.get(idVal)!;
      } else {
        seenFileIds.set(idVal, input.rowNumber);
      }
    }
    if (effectiveBrand && effectiveModel && effectiveServiceName) {
      const effectiveVariantForKey = variantVal ?? (matchedRecord?.variant ?? null);
      const fileBizKey = buildExactBusinessKey(effectiveBrand, effectiveModel, effectiveVariantForKey, effectiveServiceName);
      if (seenFileBusinessKeys.has(fileBizKey)) {
        duplicateOfRow = duplicateOfRow ?? seenFileBusinessKeys.get(fileBizKey)!;
      } else {
        seenFileBusinessKeys.set(fileBizKey, input.rowNumber);
      }
    }

    const resolvedCategory = hasCategoryProvided
      ? categoryVal
      : matchedRecord?.category
      ? String(matchedRecord.category)
      : 'General';

    const resolvedPriceType: AllowedPriceType =
      (priceTypeRes.ok && priceTypeRes.value) ||
      (matchedRecord?.priceType as AllowedPriceType) ||
      'FIXED';

    const resolvedPrice: number =
      priceRes.ok && priceRes.value !== null
        ? priceRes.value
        : resolvedPriceType === 'ON_INSPECTION' || resolvedPriceType === 'CONTACT_FOR_PRICE'
        ? 0
        : matchedRecord
        ? Number(matchedRecord.price ?? 0)
        : 0;

    const resolvedStatus: AllowedStatus =
      (statusRes.ok && statusRes.value) ||
      (matchedRecord?.status as AllowedStatus) ||
      'ACTIVE';

    const resolvedDescription: string | null = hasDescriptionProvided
      ? descriptionVal
      : matchedRecord
      ? matchedRecord.description || null
      : null;

    const resolvedEstimatedTime: string | null = hasEstimatedTimeProvided
      ? estimatedTimeVal
      : matchedRecord
      ? matchedRecord.estimatedTime || '1-2 Hours'
      : '1-2 Hours';

    const resolvedDeviceType: string | null =
      (deviceTypeRes.ok && deviceTypeRes.value) ||
      matchedRecord?.deviceType ||
      null;

    const resolvedOriginalPrice: number | null =
      originalPriceRes.ok && originalPriceRes.value !== null
        ? originalPriceRes.value
        : matchedRecord?.originalPrice ?? null;

    const resolvedVariant: string | null =
      input.variant !== undefined
        ? variantVal
        : matchedRecord?.variant ?? null;

    if (errors.length > 0) {
      evaluatedRows.push({
        rowNumber: input.rowNumber,
        action: 'INVALID',
        isValid: false,
        targetId: matchedRecord?.id || null,
        brand: effectiveBrand,
        model: effectiveModel,
        variant: resolvedVariant,
        category: resolvedCategory,
        serviceName: effectiveServiceName,
        description: resolvedDescription,
        price: resolvedPrice,
        priceType: resolvedPriceType,
        status: resolvedStatus,
        estimatedTime: resolvedEstimatedTime,
        deviceType: resolvedDeviceType,
        originalPrice: resolvedOriginalPrice,
        existingPrice: matchedRecord ? Number(matchedRecord.price ?? 0) : null,
        newPrice: priceRes.ok ? resolvedPrice : null,
        priceChanged: false,
        priceDelta: null,
        existingStatus: matchedRecord?.status || null,
        existingPriceType: matchedRecord?.priceType || null,
        changedFields: [],
        invalidField: errors[0].field,
        reason: errors.map((e) => e.message).join(' '),
        errors,
        providedFields,
      });
      continue;
    }

    if (duplicateOfRow !== null) {
      const reasonMsg = `Duplicate row in uploaded spreadsheet (already appears at row ${duplicateOfRow}).`;
      evaluatedRows.push({
        rowNumber: input.rowNumber,
        action: 'DUPLICATE',
        isValid: false,
        targetId: matchedRecord?.id || null,
        brand: effectiveBrand,
        model: effectiveModel,
        variant: resolvedVariant,
        category: resolvedCategory,
        serviceName: effectiveServiceName,
        description: resolvedDescription,
        price: resolvedPrice,
        priceType: resolvedPriceType,
        status: resolvedStatus,
        estimatedTime: resolvedEstimatedTime,
        deviceType: resolvedDeviceType,
        originalPrice: resolvedOriginalPrice,
        existingPrice: matchedRecord ? Number(matchedRecord.price ?? 0) : null,
        newPrice: resolvedPrice,
        priceChanged: false,
        priceDelta: null,
        existingStatus: matchedRecord?.status || null,
        existingPriceType: matchedRecord?.priceType || null,
        changedFields: [],
        invalidField: 'service_name',
        reason: reasonMsg,
        errors: [{ field: 'service_name', message: reasonMsg }],
        providedFields,
      });
      continue;
    }

    if (matchedRecord) {
      const existingPrice = Number(matchedRecord.price ?? 0);
      if (mode === 'ADD_ONLY') {
        evaluatedRows.push({
          rowNumber: input.rowNumber,
          action: 'SKIP',
          isValid: true,
          targetId: matchedRecord.id,
          brand: matchedRecord.brand,
          model: matchedRecord.model,
          variant: matchedRecord.variant || null,
          category: matchedRecord.category,
          serviceName: matchedRecord.serviceName || matchedRecord.problem,
          description: matchedRecord.description || null,
          price: existingPrice,
          priceType: matchedRecord.priceType || 'FIXED',
          status: matchedRecord.status || 'ACTIVE',
          estimatedTime: matchedRecord.estimatedTime || null,
          deviceType: matchedRecord.deviceType || null,
          originalPrice: matchedRecord.originalPrice ?? null,
          existingPrice,
          newPrice: resolvedPrice,
          priceChanged: false,
          priceDelta: null,
          existingStatus: matchedRecord.status || 'ACTIVE',
          existingPriceType: matchedRecord.priceType || 'FIXED',
          changedFields: [],
          invalidField: null,
          reason: 'Skipped existing record (Add New Records Only mode preserves existing prices).',
          errors: [],
          providedFields,
        });
        continue;
      }

      // Compute exact diff for UPDATE_ONLY or ADD_AND_UPDATE
      const changedFields: string[] = [];
      if (Math.abs(existingPrice - resolvedPrice) > 0.0001) {
        changedFields.push('price');
      }
      if ((matchedRecord.priceType || 'FIXED') !== resolvedPriceType) {
        changedFields.push('priceType');
      }
      if ((matchedRecord.status || 'ACTIVE') !== resolvedStatus) {
        changedFields.push('status');
      }
      if (hasCategoryProvided && (matchedRecord.category || '') !== resolvedCategory) {
        changedFields.push('category');
      }
      if (hasDescriptionProvided && (matchedRecord.description || null) !== resolvedDescription) {
        changedFields.push('description');
      }
      if (hasEstimatedTimeProvided && (matchedRecord.estimatedTime || null) !== resolvedEstimatedTime) {
        changedFields.push('estimatedTime');
      }
      if (input.variant !== undefined && (matchedRecord.variant || null) !== resolvedVariant) {
        changedFields.push('variant');
      }
      if ('value' in deviceTypeRes && deviceTypeRes.value !== null && (matchedRecord.deviceType || null) !== resolvedDeviceType) {
        changedFields.push('deviceType');
      }
      if ('value' in originalPriceRes && originalPriceRes.value !== null && (matchedRecord.originalPrice ?? null) !== resolvedOriginalPrice) {
        changedFields.push('originalPrice');
      }
      if (serviceNameVal && (matchedRecord.serviceName || '') !== effectiveServiceName) {
        changedFields.push('serviceName');
      }

      const priceChanged = changedFields.includes('price');
      const priceDelta = priceChanged ? Math.round((resolvedPrice - existingPrice) * 100) / 100 : 0;

      if (changedFields.length === 0) {
        evaluatedRows.push({
          rowNumber: input.rowNumber,
          action: 'UNCHANGED',
          isValid: true,
          targetId: matchedRecord.id,
          brand: matchedRecord.brand,
          model: matchedRecord.model,
          variant: resolvedVariant,
          category: resolvedCategory,
          serviceName: effectiveServiceName,
          description: resolvedDescription,
          price: existingPrice,
          priceType: resolvedPriceType,
          status: resolvedStatus,
          estimatedTime: resolvedEstimatedTime,
          deviceType: resolvedDeviceType,
          originalPrice: resolvedOriginalPrice,
          existingPrice,
          newPrice: resolvedPrice,
          priceChanged: false,
          priceDelta: 0,
          existingStatus: matchedRecord.status || 'ACTIVE',
          existingPriceType: matchedRecord.priceType || 'FIXED',
          changedFields: [],
          invalidField: null,
          reason: 'No changes detected compared to existing record.',
          errors: [],
          providedFields,
        });
        continue;
      }

      evaluatedRows.push({
        rowNumber: input.rowNumber,
        action: 'UPDATE',
        isValid: true,
        targetId: matchedRecord.id,
        brand: matchedRecord.brand,
        model: matchedRecord.model,
        variant: resolvedVariant,
        category: resolvedCategory,
        serviceName: effectiveServiceName,
        description: resolvedDescription,
        price: resolvedPrice,
        priceType: resolvedPriceType,
        status: resolvedStatus,
        estimatedTime: resolvedEstimatedTime,
        deviceType: resolvedDeviceType,
        originalPrice: resolvedOriginalPrice,
        existingPrice,
        newPrice: resolvedPrice,
        priceChanged,
        priceDelta,
        existingStatus: matchedRecord.status || 'ACTIVE',
        existingPriceType: matchedRecord.priceType || 'FIXED',
        changedFields,
        invalidField: null,
        reason: null,
        errors: [],
        providedFields,
      });
      continue;
    }

    // No match in DB -> CREATE or SKIP depending on mode
    if (mode === 'UPDATE_ONLY') {
      evaluatedRows.push({
        rowNumber: input.rowNumber,
        action: 'SKIP',
        isValid: true,
        targetId: null,
        brand: effectiveBrand,
        model: effectiveModel,
        variant: resolvedVariant,
        category: resolvedCategory,
        serviceName: effectiveServiceName,
        description: resolvedDescription,
        price: resolvedPrice,
        priceType: resolvedPriceType,
        status: resolvedStatus,
        estimatedTime: resolvedEstimatedTime,
        deviceType: resolvedDeviceType,
        originalPrice: resolvedOriginalPrice,
        existingPrice: null,
        newPrice: resolvedPrice,
        priceChanged: false,
        priceDelta: null,
        existingStatus: null,
        existingPriceType: null,
        changedFields: [],
        invalidField: null,
        reason: 'Skipped new record (Update Existing Records Only mode does not create new entries).',
        errors: [],
        providedFields,
      });
      continue;
    }

    evaluatedRows.push({
      rowNumber: input.rowNumber,
      action: 'CREATE',
      isValid: true,
      targetId: null,
      brand: effectiveBrand,
      model: effectiveModel,
      variant: resolvedVariant,
      category: resolvedCategory,
      serviceName: effectiveServiceName,
      description: resolvedDescription,
      price: resolvedPrice,
      priceType: resolvedPriceType,
      status: resolvedStatus,
      estimatedTime: resolvedEstimatedTime,
      deviceType: resolvedDeviceType,
      originalPrice: resolvedOriginalPrice,
      existingPrice: null,
      newPrice: resolvedPrice,
      priceChanged: false,
      priceDelta: null,
      existingStatus: null,
      existingPriceType: null,
      changedFields: ['create'],
      invalidField: null,
      reason: null,
      errors: [],
      providedFields,
    });
  }

  const newCount = evaluatedRows.filter((r) => r.action === 'CREATE').length;
  const updateCount = evaluatedRows.filter((r) => r.action === 'UPDATE').length;
  const priceChangedCount = evaluatedRows.filter((r) => r.action === 'UPDATE' && r.priceChanged).length;
  const unchangedCount = evaluatedRows.filter((r) => r.action === 'UNCHANGED').length;
  const skippedCount = evaluatedRows.filter((r) => r.action === 'SKIP').length;
  const duplicateCount = evaluatedRows.filter((r) => r.action === 'DUPLICATE').length;
  const invalidCount = evaluatedRows.filter((r) => r.action === 'INVALID').length;
  const validRows = evaluatedRows.filter((r) => r.isValid).length;

  return {
    summary: {
      totalRows: evaluatedRows.length,
      validRows,
      newCount,
      updateCount,
      priceChangedCount,
      unchangedCount,
      skippedCount,
      duplicateCount,
      invalidCount,
      actionableCount: newCount + updateCount,
    },
    rows: evaluatedRows,
  };
}

// ==========================================
// Backend Execution with Atomic Rollback Safety
// ==========================================
export async function executeRepairPriceImport(params: {
  mode: ImportMode;
  submissionId: string;
  fileName: string;
  fileSize: number;
  rows: ParsedSpreadsheetRowInput[];
  userId: string | null;
  overlay?: RepairPriceOverlayContext;
}): Promise<ImportExecutionResult> {
  cleanupExpiredSubmissions();
  const { mode, submissionId, fileName, fileSize, rows, userId, overlay } = params;
  const lockKey = `${userId || 'anon'}:${submissionId}`;

  const existingCompleted = completedSubmissions.get(lockKey);
  if (existingCompleted) {
    return {
      ...existingCompleted.result,
      deduplicated: true,
    };
  }

  if (activeSubmissions.has(lockKey)) {
    const err = new Error('This import batch is already being processed. Please wait for completion.') as any;
    err.status = 409;
    throw err;
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    const err = new Error('No rows provided for import.') as any;
    err.status = 400;
    throw err;
  }

  if (rows.length > IMPORT_MAX_ROWS) {
    const err = new Error(`Batch exceeds maximum ${IMPORT_MAX_ROWS} rows.`) as any;
    err.status = 400;
    throw err;
  }

  activeSubmissions.add(lockKey);

  try {
    // Re-load authoritative snapshot and re-validate ALL rows on backend
    const snapshot = await loadAllRepairPricesSnapshot(overlay);
    const snapshotById = new Map(snapshot.map((r) => [String(r.id), r]));
    const evaluated = evaluateImportRows(rows, snapshot, mode);

    const toCreateRows = evaluated.rows.filter((r) => r.action === 'CREATE');
    const toUpdateRows = evaluated.rows.filter((r) => r.action === 'UPDATE' && r.targetId);
    const failedRows = evaluated.rows.filter((r) => r.action === 'INVALID' || r.action === 'DUPLICATE');
    const skippedCount = evaluated.summary.skippedCount;
    const unchangedCount = evaluated.summary.unchangedCount;

    if (toCreateRows.length === 0 && toUpdateRows.length === 0) {
      const result: ImportExecutionResult = {
        status: failedRows.length > 0 ? 'FAILED' : 'COMPLETE_SUCCESS',
        mode,
        submissionId,
        fileName,
        fileSize,
        totalRows: evaluated.summary.totalRows,
        createdCount: 0,
        updatedCount: 0,
        skippedCount,
        unchangedCount,
        failedCount: failedRows.length,
        message:
          failedRows.length > 0
            ? `Import aborted: ${failedRows.length} row(s) failed validation and 0 valid changes were found.`
            : 'No changes to apply: all valid rows matched existing unchanged or skipped records.',
        createdIds: [],
        updatedIds: [],
        errors: failedRows.map((r) => ({
          rowNumber: r.rowNumber,
          brand: r.brand,
          model: r.model,
          serviceName: r.serviceName,
          invalidField: r.invalidField,
          reason: r.reason || 'Validation failed.',
        })),
        completedAt: new Date().toISOString(),
      };
      return result;
    }

    const nowIso = new Date().toISOString();
    const createdRecords: any[] = [];
    const updatedRecords: any[] = [];
    const rollbackOriginalSnapshots: any[] = [];

    try {
      // 1. Batch insert new rows in chunks of 100
      for (let i = 0; i < toCreateRows.length; i += IMPORT_BATCH_CHUNK_SIZE) {
        const chunk = toCreateRows.slice(i, i + IMPORT_BATCH_CHUNK_SIZE).map((r) => {
          const serializedNotes = serializeServiceNotes(null, {
            originalPrice: r.originalPrice,
            deviceType: r.deviceType,
          });
          return {
            id: uuidv4(),
            brand: r.brand.trim(),
            model: r.model.trim(),
            variant: r.variant || null,
            category: r.category.trim(),
            problem: r.serviceName.trim(),
            serviceName: r.serviceName.trim(),
            description: r.description || null,
            price: r.price,
            priceType: r.priceType,
            status: r.status,
            notes: serializedNotes,
            estimatedTime: r.estimatedTime || '1-2 Hours',
            createdBy: userId || null,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
        });

        const { data: insertedChunk, error: insertErr } = await supabaseAdmin
          .from('RepairPrice')
          .insert(chunk)
          .select('*');

        if (insertErr) {
          throw new Error(`Database batch insert failed: ${insertErr.message}`);
        }
        (insertedChunk || chunk).forEach((rec: any) => createdRecords.push(rec));
      }

      // 2. Update existing rows in chunks (fetching raw DB rows once for full metadata preservation & rollback)
      if (toUpdateRows.length > 0) {
        const targetIds = toUpdateRows.map((r) => r.targetId!);
        const { data: rawExistingRows, error: rawFetchErr } = await supabaseAdmin
          .from('RepairPrice')
          .select('*')
          .in('id', targetIds);

        if (rawFetchErr) {
          throw new Error(`Failed to fetch existing records for batch update: ${rawFetchErr.message}`);
        }

        const rawById = new Map((rawExistingRows || []).map((rec: any) => [String(rec.id), rec]));

        for (let i = 0; i < toUpdateRows.length; i += IMPORT_BATCH_CHUNK_SIZE) {
          const slice = toUpdateRows.slice(i, i + IMPORT_BATCH_CHUNK_SIZE);
          const batchRollbackSnapshots: any[] = [];
          const upsertPayload = slice.map((r) => {
            const rawFromDb = rawById.get(r.targetId!);
            const rawPrev = rawFromDb || snapshotById.get(r.targetId!) || {};
            if (rawFromDb) {
              batchRollbackSnapshots.push({
                id: rawFromDb.id,
                brand: rawFromDb.brand,
                model: rawFromDb.model,
                variant: rawFromDb.variant ?? null,
                category: rawFromDb.category,
                problem: rawFromDb.problem,
                serviceName: rawFromDb.serviceName,
                description: rawFromDb.description ?? null,
                price: rawFromDb.price,
                priceType: rawFromDb.priceType,
                status: rawFromDb.status,
                notes: rawFromDb.notes ?? null,
                estimatedTime: rawFromDb.estimatedTime ?? null,
                createdBy: rawFromDb.createdBy ?? null,
                updatedBy: rawFromDb.updatedBy ?? null,
                createdAt: rawFromDb.createdAt,
                updatedAt: rawFromDb.updatedAt,
              });
            }
            const parsedPrev = parseServiceItem(rawPrev, false);

            const mergedNotes = serializeServiceNotes(rawPrev.notes, {
              originalPrice: r.originalPrice ?? parsedPrev.originalPrice ?? null,
              rating: parsedPrev.rating ?? null,
              ratingCount: parsedPrev.ratingCount ?? null,
              deviceType: r.deviceType ?? parsedPrev.deviceType ?? null,
              icon: parsedPrev.icon ?? null,
            });

            return {
              id: r.targetId!,
              brand: rawPrev.brand || r.brand,
              model: rawPrev.model || r.model,
              variant: r.variant !== undefined ? r.variant : rawPrev.variant ?? null,
              category: r.category || rawPrev.category,
              problem: rawPrev.problem || r.serviceName,
              serviceName: r.serviceName || rawPrev.serviceName,
              description: r.description !== undefined ? r.description : rawPrev.description ?? null,
              price: r.price,
              priceType: r.priceType,
              status: r.status,
              notes: mergedNotes,
              estimatedTime: r.estimatedTime || rawPrev.estimatedTime || '1-2 Hours',
              createdBy: rawPrev.createdBy ?? null,
              updatedBy: userId || rawPrev.updatedBy || null,
              createdAt: rawPrev.createdAt || nowIso,
              updatedAt: nowIso,
            };
          });

          rollbackOriginalSnapshots.push(...batchRollbackSnapshots);

          const { data: upsertedChunk, error: upsertErr } = await supabaseAdmin
            .from('RepairPrice')
            .upsert(upsertPayload, { onConflict: 'id' })
            .select('*');

          if (upsertErr) {
            throw new Error(`Database batch update failed: ${upsertErr.message}`);
          }
          (upsertedChunk || upsertPayload).forEach((rec: any) => updatedRecords.push(rec));
        }
      }
    } catch (batchErr: any) {
      // Atomic rollback of any writes applied before the error
      try {
        if (createdRecords.length > 0) {
          const createdIdsToRollback = createdRecords.map((c) => c.id);
          await supabaseAdmin.from('RepairPrice').delete().in('id', createdIdsToRollback);
        }
      } catch {}
      try {
        if (rollbackOriginalSnapshots.length > 0) {
          for (let i = 0; i < rollbackOriginalSnapshots.length; i += IMPORT_BATCH_CHUNK_SIZE) {
            const chunk = rollbackOriginalSnapshots.slice(i, i + IMPORT_BATCH_CHUNK_SIZE);
            await supabaseAdmin.from('RepairPrice').upsert(chunk, { onConflict: 'id' });
          }
        }
      } catch {}
      throw batchErr;
    }

    // 3. Synchronize in-memory overlay, SEO cache, and Realtime listeners
    if (overlay) {
      for (const rec of createdRecords) {
        overlay.inMemoryPricesOverlay.set(rec.id, rec);
        overlay.deletedPriceIds.delete(rec.id);
      }
      for (const rec of updatedRecords) {
        overlay.inMemoryPricesOverlay.set(rec.id, rec);
      }
      overlay.notifyChanged();
    }

    await broadcastServerChange('RepairPrice', 'UPDATE', `bulk_import_${submissionId}`, {
      createdCount: createdRecords.length,
      updatedCount: updatedRecords.length,
      mode,
    }).catch(() => {});

    const status: ImportExecutionResult['status'] =
      failedRows.length > 0 ? 'PARTIAL_SUCCESS' : 'COMPLETE_SUCCESS';

    const messageParts: string[] = [];
    if (createdRecords.length > 0) messageParts.push(`${createdRecords.length} added`);
    if (updatedRecords.length > 0) messageParts.push(`${updatedRecords.length} updated`);
    if (skippedCount + unchangedCount > 0) messageParts.push(`${skippedCount + unchangedCount} skipped/unchanged`);
    if (failedRows.length > 0) messageParts.push(`${failedRows.length} invalid/duplicate rows excluded`);

    const finalResult: ImportExecutionResult = {
      status,
      mode,
      submissionId,
      fileName,
      fileSize,
      totalRows: evaluated.summary.totalRows,
      createdCount: createdRecords.length,
      updatedCount: updatedRecords.length,
      skippedCount,
      unchangedCount,
      failedCount: failedRows.length,
      message:
        status === 'COMPLETE_SUCCESS'
          ? `Import completed successfully (${messageParts.join(', ')}).`
          : `Import partially completed (${messageParts.join(', ')}).`,
      createdIds: createdRecords.map((r) => r.id),
      updatedIds: updatedRecords.map((r) => r.id),
      errors: failedRows.map((r) => ({
        rowNumber: r.rowNumber,
        brand: r.brand,
        model: r.model,
        serviceName: r.serviceName,
        invalidField: r.invalidField,
        reason: r.reason || 'Validation failed.',
      })),
      completedAt: new Date().toISOString(),
    };

    completedSubmissions.set(lockKey, {
      result: finalResult,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });

    return finalResult;
  } finally {
    activeSubmissions.delete(lockKey);
  }
}

// ==========================================
// Export, Templates & Reports Builders
// ==========================================
function formatExportTimestamp(iso?: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().replace('T', ' ').slice(0, 16);
  } catch {
    return '';
  }
}

export async function buildExportFile(
  records: any[],
  format: ExportFormat
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const dateStr = new Date().toISOString().slice(0, 10);
  const headers = [
    'Service ID',
    'Brand',
    'Model',
    'Variant',
    'Category',
    'Service Name',
    'Description',
    'Price (NPR)',
    'Price Type',
    'Status',
    'Estimated Time',
    'Device Type',
    'Original Price (NPR)',
    'Created At',
    'Updated At',
  ];

  const rows = records.map((r) => [
    r.id || '',
    r.brand || '',
    r.model || '',
    r.variant || '',
    r.category || '',
    r.serviceName || r.problem || '',
    r.description || '',
    typeof r.price === 'number' && Number.isFinite(r.price) ? r.price : Number(r.price) || 0,
    r.priceType || 'FIXED',
    r.status || 'ACTIVE',
    r.estimatedTime || '',
    r.deviceType || 'Smartphone',
    r.originalPrice !== null && r.originalPrice !== undefined && r.originalPrice !== '' && Number.isFinite(Number(r.originalPrice))
      ? Number(r.originalPrice)
      : '',
    formatExportTimestamp(r.createdAt),
    formatExportTimestamp(r.updatedAt),
  ]);

  if (format === 'csv') {
    return {
      buffer: buildCsvBuffer(headers, rows),
      filename: `MTS_LAB_Service_Prices_${dateStr}.csv`,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  return {
    buffer: await buildExcelBufferFromArrays([
      {
        name: 'Service_Prices',
        headers,
        rows,
        colWidths: [38, 14, 22, 14, 18, 38, 36, 14, 20, 12, 16, 14, 18, 18, 18],
      },
    ]),
    filename: `MTS_LAB_Service_Prices_${dateStr}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

export async function buildTemplateFile(
  type: TemplateType,
  format: ExportFormat
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const instructionHeaders = ['Column Name', 'Requirement', 'Supported Values / Format', 'Example'];
  const instructionRows: Array<Array<string | number | boolean>> = [
    ['service_id', 'Optional (Required only for ID-matched updates)', 'UUID from Export file; leave blank for new records', 'a4d86421-396a-4d31-9519-6091d645ecf3'],
    ['brand_name', 'Required', 'Smartphone / device brand name', 'Apple, Samsung, Xiaomi'],
    ['model_name', 'Required', 'Device model name', 'iPhone 13 Pro Max, Galaxy S21 Ultra'],
    ['variant', 'Optional', 'Model variant if applicable (leave blank if standard)', '5G, Global'],
    ['category', 'Required for new records', 'Service category (Display, Battery, Camera, Charging, Back Glass, etc.)', 'Display'],
    ['service_name', 'Required', 'Repair service or problem title', 'Display Replacement'],
    ['description', 'Optional', 'Technical details shown to customers/staff', 'Original OLED panel replacement with calibration'],
    ['price', 'Required (for FIXED / STARTING_FROM)', 'Non-negative number in NPR (no currency text)', 7500],
    ['price_type', 'Optional (default: FIXED)', 'FIXED, STARTING_FROM, ON_INSPECTION, CONTACT_FOR_PRICE', 'FIXED'],
    ['is_active', 'Optional (default: TRUE)', 'TRUE, FALSE, ACTIVE, INACTIVE', 'TRUE'],
    ['estimated_time', 'Optional (default: 1-2 Hours)', 'Estimated repair turnaround time', '1-2 Hours'],
    ['device_type', 'Optional (default: Smartphone)', 'Smartphone, Tablet, iPad, Laptop, Smart TV', 'Smartphone'],
    ['original_price', 'Optional', 'Non-negative strikethrough MRP price in NPR', 9000],
  ];

  let sheetName = 'Service_Prices_Import';
  let baseName = 'MTS_LAB_Complete_Service_Prices_Template';
  let headers: string[] = [];
  let rows: Array<Array<string | number | boolean>> = [];

  if (type === 'price-update') {
    sheetName = 'Price_Update_Template';
    baseName = 'MTS_LAB_Price_Update_Template';
    headers = [
      'service_id',
      'brand_name *',
      'model_name *',
      'variant',
      'category',
      'service_name *',
      'price *',
      'price_type',
      'is_active',
    ];
    rows = [
      ['', 'Apple', 'iPhone 13 Pro Max', '', 'Display', 'iPhone 13 Pro Max Original Display Replacement', 24500, 'FIXED', 'ACTIVE'],
      ['', 'Samsung', 'Galaxy S21 Ultra', '', 'Display', 'Galaxy S21 Ultra Original Display Replacement', 13000, 'FIXED', 'ACTIVE'],
    ];
  } else if (type === 'new-models') {
    sheetName = 'New_Models_Import';
    baseName = 'MTS_LAB_New_Models_Import_Template';
    headers = [
      'brand_name *',
      'model_name *',
      'variant',
      'category *',
      'service_name *',
      'description',
      'price *',
      'price_type',
      'is_active',
      'estimated_time',
    ];
    rows = [
      ['Samsung', 'Galaxy S25 Ultra', '5G', 'Display', 'Galaxy S25 Ultra Original AMOLED Display Replacement', 'Genuine Samsung Dynamic AMOLED 2X assembly replacement', 34000, 'FIXED', 'TRUE', '2-3 Hours'],
      ['Samsung', 'Galaxy S25 Ultra', '5G', 'Battery', 'Galaxy S25 Ultra Original Battery Replacement (1-Year Warranty)', 'Genuine 5000mAh battery replacement with calibration', 5500, 'FIXED', 'TRUE', '1-2 Hours'],
      ['Xiaomi', 'Redmi Note 14 Pro', '', 'Charging', 'Redmi Note 14 Pro Charging Port Replacement', 'Original sub-board Type-C charging port replacement', 1800, 'FIXED', 'TRUE', '1 Hour'],
    ];
  } else {
    headers = [
      'brand_name *',
      'model_name *',
      'variant',
      'category *',
      'service_name *',
      'description',
      'price *',
      'price_type',
      'is_active',
      'estimated_time',
      'device_type',
      'original_price',
    ];
    rows = [
      ['Apple', 'iPhone 13 Pro Max', '', 'Display', 'Display Replacement', 'High-grade OLED display replacement with True Tone calibration', 24500, 'FIXED', 'TRUE', '1-2 Hours', 'Smartphone', 28000],
      ['Samsung', 'Galaxy S21 Ultra', '', 'Battery', 'Original Battery Replacement (1-Year Warranty)', 'Genuine Samsung battery replacement with health calibration', 4500, 'FIXED', 'TRUE', '1 Hour', 'Smartphone', 5200],
      ['Xiaomi', 'POCO X6 Pro', '5G', 'Motherboard / IC', 'Motherboard Diagnostic & IC Repair', 'Board-level short circuit and power IC inspection', 0, 'ON_INSPECTION', 'TRUE', 'Same Day', 'Smartphone', ''],
    ];
  }

  if (format === 'csv') {
    return {
      buffer: buildCsvBuffer(headers, rows),
      filename: `${baseName}.csv`,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  return {
    buffer: await buildExcelBufferFromArrays([
      { name: sheetName, headers, rows },
      { name: 'Instructions_&_Formats', headers: instructionHeaders, rows: instructionRows, colWidths: [20, 30, 48, 36] },
    ]),
    filename: `${baseName}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

export async function buildErrorReportFile(
  rows: Array<{
    rowNumber: number;
    brand: string;
    model: string;
    serviceName: string;
    category?: string;
    price?: unknown;
    invalidField: string | null;
    reason: string | null;
    action?: string;
  }>,
  format: ExportFormat,
  sourceFileName?: string
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const dateStr = new Date().toISOString().slice(0, 10);
  const headers = [
    'Spreadsheet Row',
    'Status',
    'Brand',
    'Model',
    'Category',
    'Service Name',
    'Price',
    'Invalid Field',
    'Reason for Rejection',
    'Source File',
  ];

  const dataRows: Array<Array<string | number | boolean>> = rows.map((r) => [
    r.rowNumber,
    r.action || 'INVALID',
    r.brand || '',
    r.model || '',
    r.category || '',
    r.serviceName || '',
    typeof r.price === 'number' || typeof r.price === 'string' || typeof r.price === 'boolean'
      ? r.price
      : String(r.price ?? ''),
    r.invalidField || '',
    r.reason || '',
    sourceFileName || '',
  ]);

  if (format === 'csv') {
    return {
      buffer: buildCsvBuffer(headers, dataRows),
      filename: `MTS_LAB_Import_Errors_${dateStr}.csv`,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  return {
    buffer: await buildExcelBufferFromArrays([
      { name: 'Import_Errors', headers, rows: dataRows },
    ]),
    filename: `MTS_LAB_Import_Errors_${dateStr}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

export async function buildImportResultReportFile(
  report: ImportExecutionResult,
  format: ExportFormat
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const dateStr = new Date().toISOString().slice(0, 10);
  const summaryHeaders = ['Metric', 'Value'];
  const summaryRows: Array<Array<string | number | boolean>> = [
    ['Import Status', report.status],
    ['Import Mode', report.mode],
    ['File Name', report.fileName],
    ['File Size (Bytes)', report.fileSize],
    ['Total Rows Detected', report.totalRows],
    ['Created Records', report.createdCount],
    ['Updated Records', report.updatedCount],
    ['Skipped Records', report.skippedCount],
    ['Unchanged Records', report.unchangedCount],
    ['Failed / Invalid Rows', report.failedCount],
    ['Completed At', report.completedAt],
    ['Summary Message', report.message],
  ];

  const errorHeaders = ['Row Number', 'Brand', 'Model', 'Service Name', 'Invalid Field', 'Reason'];
  const errorRows = (report.errors || []).map((e) => [
    e.rowNumber,
    e.brand,
    e.model,
    e.serviceName,
    e.invalidField || '',
    e.reason,
  ]);

  if (format === 'csv') {
    const combinedRows: Array<Array<string | number | boolean>> = [
      ...summaryRows.map((r) => [r[0], r[1], '', '', '', '']),
      ['', '', '', '', '', ''],
      errorHeaders,
      ...errorRows,
    ];
    return {
      buffer: buildCsvBuffer(['Report Section / Metric', 'Value', '', '', '', ''], combinedRows),
      filename: `MTS_LAB_Import_Report_${dateStr}.csv`,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  return {
    buffer: await buildExcelBufferFromArrays([
      { name: 'Import_Summary', headers: summaryHeaders, rows: summaryRows, colWidths: [24, 56] },
      { name: 'Rejected_Rows', headers: errorHeaders, rows: errorRows },
    ]),
    filename: `MTS_LAB_Import_Report_${dateStr}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
