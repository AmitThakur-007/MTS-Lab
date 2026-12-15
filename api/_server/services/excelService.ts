import ExcelJS from 'exceljs';
import { sanitizeSpreadsheetCell } from '../utils/securityHelpers';

const MAX_EXCEL_PARSE_ROWS = 5000;
const INVALID_XML_CONTROL_CHARS_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/g;

function sanitizeSheetName(raw: string): string {
  const cleaned = String(raw || 'Sheet1')
    .replace(INVALID_XML_CONTROL_CHARS_REGEX, '')
    .replace(/[*?:\\/[\]]/g, '_')
    .trim()
    .slice(0, 31);
  return cleaned || 'Sheet1';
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

export async function createExcelBuffer(sheetName: string, data: any[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MTS LAB';
  workbook.lastModifiedBy = 'MTS LAB';
  const now = new Date();
  workbook.created = now;
  workbook.modified = now;

  const worksheet = workbook.addWorksheet(sanitizeSheetName(sheetName));

  if (Array.isArray(data) && data.length > 0) {
    const headerKeys: string[] = [];
    const seenKeys = new Set<string>();
    for (const row of data) {
      if (row && typeof row === 'object') {
        for (const key of Object.keys(row)) {
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            headerKeys.push(key);
          }
        }
      }
    }

    if (headerKeys.length > 0) {
      const safeHeaders = headerKeys.map((h) => String(sanitizeSpreadsheetCell(h) ?? ''));
      worksheet.addRow(safeHeaders);

      for (const row of data) {
        const values = headerKeys.map((key) => {
          const rawVal = row && typeof row === 'object' ? row[key] : '';
          if (rawVal === null || rawVal === undefined) return '';
          if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : '';
          if (typeof rawVal === 'boolean') return rawVal;
          const cleaned = String(rawVal).replace(INVALID_XML_CONTROL_CHARS_REGEX, '');
          return sanitizeSpreadsheetCell(cleaned);
        });
        worksheet.addRow(values);
      }
    }
  }

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(rawBuffer) ? rawBuffer : Buffer.from(rawBuffer);
}

export async function parseExcelBuffer(buffer: Buffer): Promise<any[]> {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('Invalid or unsupported spreadsheet format. Please upload a valid .xlsx workbook.');
  }
  if (buffer.includes(Buffer.from('vbaProject.bin', 'utf-8'))) {
    throw new Error('Macro-enabled workbooks are not permitted for security reasons.');
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);

  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount < 1) {
    return [];
  }

  const headerRow = worksheet.getRow(1);
  const maxCol = Math.max(headerRow.cellCount || 0, worksheet.columnCount || 0);
  const headers: string[] = [];

  for (let col = 1; col <= maxCol; col++) {
    const rawHeader = unwrapExcelJsCellValue(headerRow.getCell(col).value);
    const trimmedHeader = String(rawHeader ?? '').trim();
    headers.push(trimmedHeader);
  }

  const results: any[] = [];
  const lastRow = Math.min(worksheet.rowCount, MAX_EXCEL_PARSE_ROWS + 1);

  for (let rowIdx = 2; rowIdx <= lastRow; rowIdx++) {
    const row = worksheet.getRow(rowIdx);
    const obj: Record<string, any> = {};
    let hasValue = false;

    for (let col = 1; col <= headers.length; col++) {
      const header = headers[col - 1];
      if (!header) continue;
      const cellVal = unwrapExcelJsCellValue(row.getCell(col).value);
      if (cellVal !== '') {
        hasValue = true;
      }
      obj[header] = cellVal;
    }

    if (hasValue) {
      results.push(obj);
    }
  }

  return results;
}
