import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { supabase } from '../src/lib/supabase';
import {
  sanitizeSpreadsheetCell,
  buildCsvBuffer,
  buildExcelBufferFromArrays,
  validateUploadFile,
  parseSpreadsheetBuffer,
  evaluateImportRows,
  executeRepairPriceImport,
  buildExportFile,
  buildTemplateFile,
  IMPORT_MAX_ROWS,
} from '../api/_server/services/repairPriceImportExportService';

async function buildXlsxBuffer(headers: string[], rows: Array<Array<string | number | boolean>>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(headers);
  for (const r of rows) {
    ws.addRow(r);
  }
  const raw = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
}

test('Services & Repair Prices Import / Export System — End-to-End Verification', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const createdPriceIds: string[] = [];
  const createdAuditIds: string[] = [];
  const testRunTag = `IMP_TEST_${Date.now()}`;

  try {
    // -----------------------------------------------------------------------
    // 1. Unit Security & Formula Injection Tests
    // -----------------------------------------------------------------------
    await t.test('Neutralizes CSV/Excel formula injection payloads safely', async () => {
      assert.equal(sanitizeSpreadsheetCell("=CMD|'/C calc'!A0"), "'=CMD|'/C calc'!A0");
      assert.equal(sanitizeSpreadsheetCell('+SUM(1,2)'), "'+SUM(1,2)");
      assert.equal(sanitizeSpreadsheetCell('-1+1'), "'-1+1");
      assert.equal(sanitizeSpreadsheetCell('@malicious'), "'@malicious");
      assert.equal(sanitizeSpreadsheetCell(14500), 14500);
      assert.equal(sanitizeSpreadsheetCell('OLED Display'), 'OLED Display');
      assert.equal(sanitizeSpreadsheetCell('Clean\x00Text\x0BHere'), 'CleanTextHere');

      const csvBuf = buildCsvBuffer(['Service Name', 'Price'], [['=1+1', 1200]]);
      const csvText = csvBuf.toString('utf-8');
      assert.ok(csvText.startsWith('\uFEFF'), 'CSV export must start with UTF-8 BOM');
      assert.ok(csvText.includes("'=1+1,1200"), 'CSV cell must neutralize leading = formula');

      const xlsBuf = await buildExcelBufferFromArrays([
        { name: 'Test', headers: ['Service'], rows: [['+HYPERLINK("http://x")']] },
      ]);
      const parsedWb = new ExcelJS.Workbook();
      await parsedWb.xlsx.load(xlsBuf as any);
      const parsedWs = parsedWb.getWorksheet('Test');
      assert.ok(parsedWs);
      assert.equal(parsedWs.getRow(2).getCell(1).value, '\'+HYPERLINK("http://x")');
    });

    // -----------------------------------------------------------------------
    // 2. File Signature & Schema Validation Tests
    // -----------------------------------------------------------------------
    await t.test('Rejects empty, corrupted, binary-spoofed, HTML, oversized, and wrong-column files', async () => {
      assert.throws(
        () => validateUploadFile({ originalname: 'empty.csv', buffer: Buffer.alloc(0) }),
        /empty/i
      );
      assert.throws(
        () => validateUploadFile({ originalname: 'notes.txt', buffer: Buffer.from('hello') }),
        /Unsupported file format/i
      );
      assert.throws(
        () => validateUploadFile({ originalname: 'fake.xlsx', buffer: Buffer.from('not-a-zip-file') }),
        /signature does not match/i
      );
      assert.throws(
        () =>
          validateUploadFile({
            originalname: 'evil.csv',
            buffer: Buffer.from('<!DOCTYPE html><html><script>alert(1)</script></html>'),
          }),
        /HTML or script/i
      );
      assert.throws(
        () =>
          validateUploadFile({
            originalname: 'binary.csv',
            buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
          }),
        /Binary or executable/i
      );

      const missingHeaderXlsx = await buildXlsxBuffer(['Brand', 'Model'], [['Apple', 'iPhone 15']]);
      await assert.rejects(
        () => parseSpreadsheetBuffer(missingHeaderXlsx, 'xlsx', 'ADD_AND_UPDATE'),
        /Missing required column/i
      );
    });

    // -----------------------------------------------------------------------
    // 3. Capacity Limit (2,000 rows OK, 2,001 rejected)
    // -----------------------------------------------------------------------
    await t.test('Handles 2,000 rows efficiently and rejects > 2,000 row batches cleanly', async () => {
      const headers = ['brand_name', 'model_name', 'category', 'service_name', 'price'];
      const valid2000Rows = Array.from({ length: IMPORT_MAX_ROWS }, (_, idx) => [
        'TestBrand',
        `Model-${Math.floor(idx / 10)}`,
        'Display',
        `Service-${idx}`,
        5000 + idx,
      ]);
      const csv2000 = buildCsvBuffer(headers, valid2000Rows);
      const parsed2000 = await parseSpreadsheetBuffer(csv2000, 'csv', 'ADD_AND_UPDATE');
      assert.equal(parsed2000.rows.length, IMPORT_MAX_ROWS);

      const evaluated2000 = evaluateImportRows(parsed2000.rows, [], 'ADD_AND_UPDATE');
      assert.equal(evaluated2000.summary.newCount, IMPORT_MAX_ROWS);
      assert.equal(evaluated2000.summary.invalidCount, 0);

      const overLimitRows = [...valid2000Rows, ['TestBrand', 'Model-X', 'Display', 'Extra', 1000]];
      const csv2001 = buildCsvBuffer(headers, overLimitRows);
      await assert.rejects(
        () => parseSpreadsheetBuffer(csv2001, 'csv', 'ADD_AND_UPDATE'),
        /exceeding the maximum batch size of 2000/i
      );
    });

    // -----------------------------------------------------------------------
    // 4. Template Builders & Export Security Exclusion
    // -----------------------------------------------------------------------
    await t.test('Builds all 3 templates (.xlsx & .csv) and excludes internal DB fields from exports', async () => {
      for (const tplType of ['complete', 'price-update', 'new-models'] as const) {
        const xlsxTpl = await buildTemplateFile(tplType, 'xlsx');
        assert.equal(xlsxTpl.buffer[0], 0x50);
        assert.equal(xlsxTpl.buffer[1], 0x4b);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(xlsxTpl.buffer as any);
        assert.equal(wb.worksheets.length, 2, `${tplType} .xlsx template must have data + instructions sheets`);

        const csvTpl = await buildTemplateFile(tplType, 'csv');
        assert.ok(csvTpl.buffer.toString('utf-8').startsWith('\uFEFF'));
      }

      const exported = await buildExportFile(
        [
          {
            id: 'srv-1',
            brand: 'Apple',
            model: 'iPhone 15 Pro',
            variant: null,
            category: 'Display',
            serviceName: 'OLED Display Replacement',
            description: 'Genuine screen',
            price: 38500,
            priceType: 'FIXED',
            status: 'ACTIVE',
            estimatedTime: '2 Hours',
            deviceType: 'Smartphone',
            originalPrice: 42000,
            createdBy: 'internal-admin-uuid',
            updatedBy: 'internal-admin-uuid',
            notes: '<!--MTS_META:{"originalPrice":42000}-->',
          },
        ],
        'csv'
      );
      const text = exported.buffer.toString('utf-8');
      assert.ok(!text.includes('internal-admin-uuid'), 'Export must never leak createdBy/updatedBy IDs');
      assert.ok(!text.includes('MTS_META'), 'Export must never leak raw metadata HTML tags');
    });

    // -----------------------------------------------------------------------
    // 5. HTTP RBAC & Endpoint Integration (Live Express + Live Supabase DB)
    // -----------------------------------------------------------------------
    await t.test('Enforces RBAC and executes full preview -> confirm -> export -> audit workflow', async () => {
      // 5a. Unauthenticated requests -> 401
      const unauthExport = await fetch(`${baseUrl}/api/repair-prices/export`);
      assert.equal(unauthExport.status, 401);
      const unauthPreview = await fetch(`${baseUrl}/api/repair-prices/import/preview`, { method: 'POST' });
      assert.equal(unauthPreview.status, 401);

      // Find an unauthorized role (e.g. TECHNICIAN) if available to verify 403
      const { data: techUsers } = await supabaseAdmin
        .from('User')
        .select('id, email, role')
        .eq('role', 'TECHNICIAN')
        .eq('isActive', true)
        .is('deletedAt', null)
        .limit(1);

      if (techUsers && techUsers.length > 0) {
        const tech = techUsers[0];
        const techToken = jwt.sign(
          { id: tech.id, email: tech.email, role: tech.role },
          config.jwtSecret,
          { expiresIn: '5m' }
        );
        const techExportRes = await fetch(`${baseUrl}/api/repair-prices/export`, {
          headers: { Authorization: `Bearer ${techToken}` },
        });
        assert.equal(techExportRes.status, 403, 'TECHNICIAN must be denied access (403)');
      }

      // Fetch authorized SUPER_ADMIN or ADMIN user
      const { data: adminUsers } = await supabaseAdmin
        .from('User')
        .select('id, email, role')
        .in('role', ['SUPER_ADMIN', 'ADMIN'])
        .eq('isActive', true)
        .is('deletedAt', null)
        .limit(1);

      assert.ok(adminUsers && adminUsers.length > 0, 'Active ADMIN/SUPER_ADMIN required for live test');
      const admin = adminUsers[0];
      const adminToken = jwt.sign(
        { id: admin.id, email: admin.email, role: admin.role },
        config.jwtSecret,
        { expiresIn: '5m' }
      );

      // 5b. Template HTTP Download
      const tplRes = await fetch(`${baseUrl}/api/repair-prices/import/template?type=new-models&format=xlsx`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(tplRes.status, 200);
      const tplArrayBuf = Buffer.from(await tplRes.arrayBuffer());
      assert.equal(tplArrayBuf[0], 0x50);

      // 5c. Preview + Partial Validation + Error Report + ADD_AND_UPDATE Confirm
      const previewXlsx = await buildXlsxBuffer(
        ['brand_name', 'model_name', 'category', 'service_name', 'price', 'price_type', 'is_active', 'Extra Col'],
        [
          [`${testRunTag}_Brand`, 'Model One', 'Display', 'OLED Screen Replacement', 15500, 'FIXED', 'TRUE', 'ignored'],
          [`${testRunTag}_Brand`, 'Model One', 'Battery', 'Original Battery Replacement', 4200, 'FIXED', 'ACTIVE', 'ignored'],
          [`${testRunTag}_Brand`, 'Model One', 'Display', 'OLED Screen Replacement', 16000, 'FIXED', 'TRUE', 'ignored'], // Duplicate row 4
          [`${testRunTag}_Brand`, 'Model One', 'Camera', 'Camera Glass Repair', -250, 'FIXED', 'TRUE', 'ignored'], // Negative price row 5
        ]
      );

      const form1 = new FormData();
      form1.append('mode', 'ADD_AND_UPDATE');
      form1.append(
        'file',
        new Blob([previewXlsx], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        'batch1.xlsx'
      );

      const previewRes = await fetch(`${baseUrl}/api/repair-prices/import/preview`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form1,
      });
      const previewJson = (await previewRes.json()) as any;
      assert.equal(previewRes.status, 200, `Preview failed: ${JSON.stringify(previewJson)}`);
      assert.deepEqual(previewJson.unexpectedColumns, ['Extra Col']);
      assert.equal(previewJson.summary.totalRows, 4);
      assert.equal(previewJson.summary.newCount, 2);
      assert.equal(previewJson.summary.duplicateCount, 1);
      assert.equal(previewJson.summary.invalidCount, 1);

      const dupRow = previewJson.rows.find((r: any) => r.rowNumber === 4);
      assert.equal(dupRow.action, 'DUPLICATE');
      const invalidRow = previewJson.rows.find((r: any) => r.rowNumber === 5);
      assert.equal(invalidRow.action, 'INVALID');
      assert.equal(invalidRow.invalidField, 'price');

      // Download error report for invalid rows
      const errRepRes = await fetch(`${baseUrl}/api/repair-prices/import/error-report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          rows: [dupRow, invalidRow],
          format: 'csv',
          fileName: 'batch1.xlsx',
        }),
      });
      assert.equal(errRepRes.status, 200);
      const errCsvText = await errRepRes.text();
      assert.ok(errCsvText.includes('Price cannot be negative'));

      // Confirm import (should commit the 2 valid rows and report PARTIAL_SUCCESS)
      const submission1 = uuidv4();
      const confirmRes = await fetch(`${baseUrl}/api/repair-prices/import/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          mode: 'ADD_AND_UPDATE',
          submissionId: submission1,
          fileName: previewJson.fileName,
          fileSize: previewJson.fileSize,
          rows: previewJson.normalizedInputs,
        }),
      });
      const confirmJson = (await confirmRes.json()) as any;
      assert.equal(confirmRes.status, 200, `Confirm failed: ${JSON.stringify(confirmJson)}`);
      assert.equal(confirmJson.status, 'PARTIAL_SUCCESS');
      assert.equal(confirmJson.createdCount, 2);
      assert.equal(confirmJson.failedCount, 2);
      createdPriceIds.push(...confirmJson.createdIds);

      // Verify double-submission guard (same submissionId returns deduplicated without new DB writes)
      const duplicateSubmitRes = await fetch(`${baseUrl}/api/repair-prices/import/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          mode: 'ADD_AND_UPDATE',
          submissionId: submission1,
          fileName: previewJson.fileName,
          fileSize: previewJson.fileSize,
          rows: previewJson.normalizedInputs,
        }),
      });
      const dupSubmitJson = (await duplicateSubmitRes.json()) as any;
      assert.equal(duplicateSubmitRes.status, 200);
      assert.equal(dupSubmitJson.deduplicated, true);
      assert.equal(dupSubmitJson.createdCount, 2);

      // 5d. Verify ADD_ONLY mode skips existing and preserves prices
      const addOnlyCsv = buildCsvBuffer(
        ['brand_name', 'model_name', 'category', 'service_name', 'price'],
        [
          [`${testRunTag}_Brand`, 'Model One', 'Display', 'OLED Screen Replacement', 99999], // Existing -> MUST SKIP
          [`${testRunTag}_Brand`, 'Model One', 'Charging', 'Charging Port Replacement', 2400], // New -> MUST CREATE
        ]
      );
      const formAddOnly = new FormData();
      formAddOnly.append('mode', 'ADD_ONLY');
      formAddOnly.append('file', new Blob([addOnlyCsv], { type: 'text/csv' }), 'add_only.csv');

      const previewAddOnly = (await (
        await fetch(`${baseUrl}/api/repair-prices/import/preview`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: formAddOnly,
        })
      ).json()) as any;
      assert.equal(previewAddOnly.summary.skippedCount, 1);
      assert.equal(previewAddOnly.summary.newCount, 1);

      const confirmAddOnly = (await (
        await fetch(`${baseUrl}/api/repair-prices/import/confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mode: 'ADD_ONLY',
            submissionId: uuidv4(),
            fileName: 'add_only.csv',
            fileSize: addOnlyCsv.length,
            rows: previewAddOnly.normalizedInputs,
          }),
        })
      ).json()) as any;
      assert.equal(confirmAddOnly.status, 'COMPLETE_SUCCESS');
      assert.equal(confirmAddOnly.createdCount, 1);
      assert.equal(confirmAddOnly.skippedCount, 1);
      createdPriceIds.push(...confirmAddOnly.createdIds);

      // Verify DB price remained 15500 (not overwritten to 99999)
      const { data: checkScreen } = await supabaseAdmin
        .from('RepairPrice')
        .select('id, price')
        .eq('id', confirmJson.createdIds[0])
        .single();
      assert.equal(Number(checkScreen?.price), 15500);

      // 5e. Verify UPDATE_ONLY mode updates matched price, ignores unchanged, skips new
      const updateOnlyCsv = buildCsvBuffer(
        ['service_id', 'brand_name', 'model_name', 'category', 'service_name', 'price'],
        [
          [confirmJson.createdIds[0], `${testRunTag}_Brand`, 'Model One', 'Display', 'OLED Screen Replacement', 17200], // Update 15500 -> 17200
          [confirmJson.createdIds[1], `${testRunTag}_Brand`, 'Model One', 'Battery', 'Original Battery Replacement', 4200], // Unchanged
          ['', `${testRunTag}_Brand`, 'Model Two', 'Speaker', 'Speaker Replacement', 1800], // Unmatched -> SKIP
        ]
      );
      const formUpdateOnly = new FormData();
      formUpdateOnly.append('mode', 'UPDATE_ONLY');
      formUpdateOnly.append('file', new Blob([updateOnlyCsv], { type: 'text/csv' }), 'update_only.csv');

      const previewUpdateOnly = (await (
        await fetch(`${baseUrl}/api/repair-prices/import/preview`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: formUpdateOnly,
        })
      ).json()) as any;
      assert.equal(previewUpdateOnly.summary.updateCount, 1);
      assert.equal(previewUpdateOnly.summary.priceChangedCount, 1);
      assert.equal(previewUpdateOnly.summary.unchangedCount, 1);
      assert.equal(previewUpdateOnly.summary.skippedCount, 1);

      const updatedPreviewRow = previewUpdateOnly.rows.find((r: any) => r.action === 'UPDATE');
      assert.equal(updatedPreviewRow.existingPrice, 15500);
      assert.equal(updatedPreviewRow.newPrice, 17200);
      assert.equal(updatedPreviewRow.priceDelta, 1700);

      const confirmUpdateOnly = (await (
        await fetch(`${baseUrl}/api/repair-prices/import/confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mode: 'UPDATE_ONLY',
            submissionId: uuidv4(),
            fileName: 'update_only.csv',
            fileSize: updateOnlyCsv.length,
            rows: previewUpdateOnly.normalizedInputs,
          }),
        })
      ).json()) as any;
      assert.equal(confirmUpdateOnly.updatedCount, 1);
      assert.equal(confirmUpdateOnly.createdCount, 0);
      assert.equal(confirmUpdateOnly.unchangedCount, 1);
      assert.equal(confirmUpdateOnly.skippedCount, 1);

      // 5f. Verify Export Filtered XLSX & CSV HTTP headers, ExcelJS formatting, and full round-trip edit -> re-import
      const exportXlsxRes = await fetch(
        `${baseUrl}/api/repair-prices/export?format=xlsx&scope=brands&brands=${encodeURIComponent(
          `${testRunTag}_Brand`
        )}`,
        {
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      assert.equal(exportXlsxRes.status, 200);
      assert.equal(
        exportXlsxRes.headers.get('content-type'),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      assert.ok(
        (exportXlsxRes.headers.get('content-disposition') || '').includes('attachment; filename="MTS_LAB_Service_Prices_'),
        'XLSX export must include Content-Disposition attachment filename'
      );
      const exportBuf = Buffer.from(await exportXlsxRes.arrayBuffer());
      assert.equal(exportBuf[0], 0x50);
      assert.equal(exportBuf[1], 0x4b);
      assert.equal(Number(exportXlsxRes.headers.get('content-length')), exportBuf.length);

      // Inspect with ExcelJS directly (styles, bold header, numeric prices)
      const excelJsWb = new ExcelJS.Workbook();
      await excelJsWb.xlsx.load(exportBuf as any);
      const ws = excelJsWb.getWorksheet('Service_Prices');
      assert.ok(ws, 'Service_Prices worksheet must exist');
      assert.equal(ws.getRow(1).getCell(1).font?.bold, true, 'Header row must be bold');
      assert.equal(ws.views?.[0]?.state, 'frozen', 'Header row should be frozen');

      // Verify parser round-trip compatibility on exported XLSX
      const parsedXlsxExport = await parseSpreadsheetBuffer(exportBuf, 'xlsx', 'ADD_AND_UPDATE');
      assert.equal(parsedXlsxExport.rows.length, 3);
      const screenRow = parsedXlsxExport.rows.find((r) => r.serviceName === 'OLED Screen Replacement');
      assert.equal(Number(screenRow?.price), 17200);

      // CSV HTTP check
      const exportCsvRes = await fetch(
        `${baseUrl}/api/repair-prices/export?format=csv&scope=brands&brands=${encodeURIComponent(
          `${testRunTag}_Brand`
        )}`,
        {
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      assert.equal(exportCsvRes.status, 200);
      assert.equal(exportCsvRes.headers.get('content-type'), 'text/csv; charset=utf-8');
      const exportCsvBuf = Buffer.from(await exportCsvRes.arrayBuffer());
      assert.equal(exportCsvBuf[0], 0xef);
      assert.equal(exportCsvBuf[1], 0xbb);
      assert.equal(exportCsvBuf[2], 0xbf);
      assert.equal(Number(exportCsvRes.headers.get('content-length')), exportCsvBuf.length);
      const parsedCsvExport = await parseSpreadsheetBuffer(exportCsvBuf, 'csv', 'ADD_AND_UPDATE');
      assert.equal(parsedCsvExport.rows.length, 3);
      const csvScreen = parsedCsvExport.rows.find((r) => r.serviceName === 'OLED Screen Replacement');
      assert.equal(Number(csvScreen?.price), 17200);

      // 5g. Verify AuditLog recorded EXPORT and BULK_IMPORT
      const { data: logs } = await supabaseAdmin
        .from('AuditLog')
        .select('id, action, resource')
        .eq('resource', 'RepairPrice')
        .in('action', ['BULK_IMPORT', 'EXPORT'])
        .order('createdAt', { ascending: false })
        .limit(10);
      assert.ok(logs && logs.length >= 2, 'AuditLog must record BULK_IMPORT and EXPORT events');
      logs.forEach((l: any) => createdAuditIds.push(l.id));
    });

    // -----------------------------------------------------------------------
    // 6. Atomic Rollback Verification on DB Write Error
    // -----------------------------------------------------------------------
    await t.test('Rolls back newly inserted rows if a subsequent batch write throws an error', async () => {
      const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
      let insertCount = 0;

      // Create >100 rows so batch insert spans 2 chunks, and simulate failure on chunk #2
      const largeInputs = Array.from({ length: 120 }, (_, i) => ({
        rowNumber: i + 2,
        brand: `${testRunTag}_RollbackBrand`,
        model: 'RollbackModel',
        category: 'Display',
        serviceName: `Rollback Service ${i}`,
        price: 3000 + i,
        priceType: 'FIXED',
        status: 'ACTIVE',
        rawRow: {},
      }));

      (supabaseAdmin as any).from = (table: string) => {
        const builder = origFrom(table);
        if (table === 'RepairPrice') {
          const origInsert = builder.insert.bind(builder);
          (builder as any).insert = (vals: any) => {
            insertCount++;
            if (insertCount === 2) {
              return {
                select: async () => ({ data: null, error: { message: 'Simulated chunk 2 DB error' } }),
              };
            }
            return origInsert(vals);
          };
        }
        return builder;
      };

      try {
        await assert.rejects(
          () =>
            executeRepairPriceImport({
              mode: 'ADD_ONLY',
              submissionId: uuidv4(),
              fileName: 'rollback_test.xlsx',
              fileSize: 2048,
              rows: largeInputs,
              userId: null,
            }),
          /Simulated chunk 2 DB error/i
        );
      } finally {
        (supabaseAdmin as any).from = origFrom;
      }

      // Confirm zero orphaned RollbackBrand rows remain in Supabase DB!
      const { data: remaining } = await supabaseAdmin
        .from('RepairPrice')
        .select('id')
        .eq('brand', `${testRunTag}_RollbackBrand`);
      assert.equal((remaining || []).length, 0, 'Atomic rollback must remove chunk 1 inserts on chunk 2 failure');
    });

    // -----------------------------------------------------------------------
    // 7. Edge-Case Export Stress Check (Unicode, Quotes, Commas, Newlines, Control Chars)
    // -----------------------------------------------------------------------
    await t.test('Generates Excel-safe .xlsx and RFC-4180 .csv for Unicode, quotes, newlines, and control characters', async () => {
      const edgeRecords = [
        {
          id: 'edge-1',
          brand: 'Apple',
          model: 'iPhone 14 "Pro", Max',
          variant: 'Global / 5G',
          category: 'Display',
          serviceName: 'Display Replacement — काठमाडौँ',
          description: 'Line 1 with "quotes", commas,\nand control\x00\x0Bchars — NPR 28,500',
          price: 28500,
          priceType: 'FIXED',
          status: 'ACTIVE',
          estimatedTime: '1-2 Hours',
          deviceType: 'Smartphone',
          originalPrice: 32000,
          createdAt: '2026-10-09T12:09:00.000Z',
          updatedAt: '2026-10-20T11:36:00.000Z',
        },
        {
          id: 'edge-2',
          brand: 'Samsung',
          model: 'Galaxy S24 Ultra',
          variant: '',
          category: 'Battery',
          serviceName: 'Genuine Battery Replacement',
          description: '',
          price: 0,
          priceType: 'ON_INSPECTION',
          status: 'INACTIVE',
          estimatedTime: 'Same Day',
          deviceType: 'Smartphone',
          originalPrice: '',
          createdAt: null,
          updatedAt: null,
        },
      ];

      const xlsxOut = await buildExportFile(edgeRecords, 'xlsx');
      assert.equal(xlsxOut.buffer[0], 0x50);
      assert.equal(xlsxOut.buffer[1], 0x4b);
      const wbCheck = new ExcelJS.Workbook();
      await wbCheck.xlsx.load(xlsxOut.buffer as any);
      const wsCheck = wbCheck.getWorksheet('Service_Prices');
      assert.ok(wsCheck);
      assert.equal(wsCheck.rowCount, 3);
      assert.equal(wsCheck.getRow(2).getCell(8).value, 28500);
      assert.equal(wsCheck.getRow(2).getCell(8).numFmt, '#,##0');
      assert.equal(wsCheck.getRow(3).getCell(13).value, null, 'Empty optional numeric cell should be null');
      assert.ok(!String(wsCheck.getRow(2).getCell(7).value).includes('\x00'));

      const parsedEdgeXlsx = await parseSpreadsheetBuffer(xlsxOut.buffer, 'xlsx', 'ADD_AND_UPDATE');
      assert.equal(parsedEdgeXlsx.rows.length, 2);
      assert.equal(parsedEdgeXlsx.rows[0].serviceName, 'Display Replacement — काठमाडौँ');

      const csvOut = await buildExportFile(edgeRecords, 'csv');
      assert.equal(csvOut.buffer[0], 0xef);
      assert.equal(csvOut.buffer[1], 0xbb);
      assert.equal(csvOut.buffer[2], 0xbf);
      const parsedEdgeCsv = await parseSpreadsheetBuffer(csvOut.buffer, 'csv', 'ADD_AND_UPDATE');
      assert.equal(parsedEdgeCsv.rows.length, 2);
      assert.equal(parsedEdgeCsv.rows[0].model, 'iPhone 14 "Pro", Max');
      assert.equal(Number(parsedEdgeCsv.rows[0].price), 28500);
      assert.equal(parsedEdgeCsv.rows[1].originalPrice, '');
    });
  } finally {
    // Cleanup any test RepairPrice & AuditLog rows created during live test
    if (createdPriceIds.length > 0) {
      await supabaseAdmin.from('RepairPrice').delete().in('id', createdPriceIds);
    }
    await supabaseAdmin
      .from('RepairPrice')
      .delete()
      .ilike('brand', `${testRunTag}%`);

    if (createdAuditIds.length > 0) {
      await supabaseAdmin.from('AuditLog').delete().in('id', createdAuditIds);
    }

    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      server.close(() => resolve());
    });
  }

  t.after(async () => {
    await supabase.auth.stopAutoRefresh().catch(() => {});
    await supabaseAdmin.auth.stopAutoRefresh().catch(() => {});
    await supabase.realtime.disconnect().catch(() => {});
    await supabaseAdmin.realtime.disconnect().catch(() => {});
  });
});
