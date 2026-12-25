import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

const MIGRATED_FILES = [
  // Batch A
  'src/pages/dashboard/Repairs.tsx',
  'src/pages/dashboard/RepairDetails.tsx',
  'src/pages/technician/TechnicianRepairs.tsx',
  'src/pages/dashboard/NewRepair.tsx',
  'src/pages/dashboard/RepairPrices.tsx',
  'src/pages/dashboard/Overview.tsx',
  'src/pages/technician/TechnicianOverview.tsx',
  'src/pages/dashboard/ManagerDashboard.tsx',
  'src/components/repair/EditRepairModal.tsx',
  'src/components/repair/RepairPagination.tsx',
  'src/components/repair/RepairRecordDetail.tsx',
  'src/components/repair/RepairTimelineTracker.tsx',
  'src/components/repair/SearchableCatalogCombobox.tsx',
  'src/components/repair/SendSmsModal.tsx',
  'src/components/repair/ServiceSlipModal.tsx',
  'src/components/repair/UpdateCourierModal.tsx',
  'src/components/repair-prices/RepairPricesExportModal.tsx',
  'src/components/repair-prices/RepairPricesImportModal.tsx',
  'src/components/dashboard/UserOverviewCards.tsx',
  // Batch B
  'src/pages/dashboard/Inventory.tsx',
  'src/pages/dashboard/Products.tsx',
  'src/components/inventory/InventoryFilesManager.tsx',
  'src/pages/dashboard/CustomerHub.tsx',
  'src/pages/dashboard/CustomerProfile.tsx',
  'src/pages/dashboard/Staff.tsx',
  'src/pages/dashboard/AccessRequests.tsx',
  'src/components/security/AccessRequestsManager.tsx',
  // Batch C
  'src/pages/dashboard/Revenue.tsx',
  'src/components/revenue/BreakEvenForecastingStudio.tsx',
  'src/components/revenue/FinancialReportsHub.tsx',
  'src/components/revenue/FinancialTransactionsJournal.tsx',
  'src/components/revenue/FixedOverheadManager.tsx',
  'src/components/revenue/OverheadAllocationStudio.tsx',
  'src/components/revenue/ProductProfitabilityDetailModal.tsx',
  'src/components/revenue/ProductProfitabilityTable.tsx',
  'src/components/revenue/RecordPaymentModal.tsx',
  'src/components/revenue/RepairProfitabilityTable.tsx',
  'src/components/revenue/RevenueSummaryCards.tsx',
  'src/components/revenue/UnitEconomicsCalculator.tsx',
  'src/components/revenue/UnitEconomicsManager.tsx',
  'src/pages/technician/TechnicianTransfers.tsx',
  'src/pages/dashboard/TechnicianManager.tsx',
  'src/components/technician-manager/PriorityManagementTab.tsx',
  'src/components/technician-manager/RepairAssignmentsTab.tsx',
  'src/components/technician-manager/TechnicianOverviewTab.tsx',
  'src/components/technician-manager/TechnicianWorkloadTab.tsx',
  'src/components/technician-manager/TransferRequestsTab.tsx',
  'src/components/courier/CourierDetailModal.tsx',
  'src/components/courier/CourierEditModal.tsx',
  'src/components/courier/CourierSkeletons.tsx',
  'src/pages/dashboard/BatteryWarrantyManagement.tsx',
  'src/pages/dashboard/TechnicianDashboard.tsx',
  // Batch D
  'src/pages/dashboard/SmsCenter.tsx',
  'src/pages/dashboard/SmsReports.tsx',
  'src/pages/dashboard/Attendance.tsx',
  'src/pages/dashboard/RepairRelatedDamage.tsx',
  'src/components/repair-damage/ArchiveDamageDialog.tsx',
  'src/components/repair-damage/DamageCard.tsx',
  'src/components/repair-damage/DamageDetailsDialog.tsx',
  'src/components/repair-damage/DamageFilters.tsx',
  'src/components/repair-damage/DamageOverviewCards.tsx',
  'src/components/repair-damage/DamageTableView.tsx',
  'src/components/repair-damage/EditDamageDialog.tsx',
  'src/components/repair-damage/RecordDamageDialog.tsx',
  // Batch E
  'src/pages/dashboard/ThemeController.tsx',
  'src/pages/dashboard/SecuritySurveillance.tsx',
  'src/components/security/ActiveStaffSurveillance.tsx',
  'src/components/security/SecurityMetricsSummary.tsx',
  'src/pages/dashboard/SuperAdmin.tsx',
  'src/components/DashboardLayout.tsx',
];

// Blocks solid light/neutral hardcoded utilities and one-off dark: neutral overrides
// (allows print:, translucent bg-white/10..bg-white/30 pills, keep-white, and service-slip-root).
const FORBIDDEN_RE =
  /(?<!print:)\b(?:bg-white(?!\/(?:[1-4]\d|5)\b)|bg-(?:slate|gray|zinc|neutral|stone)-(?:50|100|200|300)|text-(?:slate|gray|zinc|neutral|stone)-\d{2,3}|border-(?:slate|gray|zinc|neutral|stone)-\d{2,3}|divide-(?:slate|gray|zinc|neutral|stone)-\d{2,3}|dark:(?:bg|text|border|divide)-(?:white|black|(?:slate|gray|zinc|neutral|stone)-\d{2,3}))\b/g;

test('Dashboard Theme Tokens Guard (Phases 1–4 Regression Suite)', async (t) => {
  await t.test('1. Legacy .bg-white/.bg-slate-* override block removed from src/index.css', () => {
    const indexCss = read('src/index.css');
    assert.doesNotMatch(indexCss, /\.bg-white:not\(/, 'Legacy .bg-white override rule must remain removed');
    assert.doesNotMatch(indexCss, /\.bg-slate-50:not\(/, 'Legacy .bg-slate-50 override rule must remain removed');
    assert.doesNotMatch(indexCss, /\.text-slate-900:not\(/, 'Legacy .text-slate-900 override rule must remain removed');
    assert.doesNotMatch(indexCss, /\.border-slate-200:not\(/, 'Legacy .border-slate-200 override rule must remain removed');
  });

  await t.test('2. Shared UI primitives do not sniff legacy className strings', () => {
    for (const file of [
      'src/components/ui/input.tsx',
      'src/components/ui/textarea.tsx',
      'src/components/ui/select.tsx',
      'src/components/ui/card.tsx',
      'src/components/ui/dialog.tsx',
    ]) {
      const src = read(file);
      assert.doesNotMatch(src, /\b(hasLightBg|hasDarkBg|hasLightBorder|hasDarkBorder|hasDarkSlateText|hasFocusWhite)\b/, `${file} must not sniff legacy color class names`);
    }
  });

  await t.test('3. All four festival themes define the full 22 canonical base tokens', () => {
    const indexCss = read('src/index.css');
    const requiredTokens = [
      '--bg',
      '--surface',
      '--raised',
      '--line',
      '--line-strong',
      '--ink',
      '--ink-2',
      '--ink-3',
      '--brand',
      '--brand-fill',
      '--brand-fill-hover',
      '--on-brand',
      '--brand-soft',
      '--ok',
      '--ok-soft',
      '--warn',
      '--warn-soft',
      '--bad',
      '--bad-soft',
      '--info',
      '--info-soft',
      '--shadow',
    ];
    for (const cls of [
      '.theme-festival-dashain',
      '.theme-festival-tihar',
      '.theme-festival-holi',
      '.theme-festival-nepali-new-year',
    ]) {
      const re = new RegExp(`^${cls.replace('.', '\\.')}(?:\\s*\\{|,)`, 'm');
      const m = re.exec(indexCss);
      assert.ok(m, `${cls} block must exist in src/index.css`);
      const braceStart = indexCss.indexOf('{', m.index);
      const end = indexCss.indexOf('}', braceStart);
      const block = indexCss.slice(braceStart, end);
      for (const tok of requiredTokens) {
        assert.match(block, new RegExp(`${tok}\\s*:`), `${cls} must define ${tok}`);
      }
    }
  });

  await t.test('4. Migrated dashboard files contain zero hardcoded light/neutral or one-off dark: neutral classes', () => {
    const violations: string[] = [];
    for (const rel of MIGRATED_FILES) {
      const src = read(rel);
      const lines = src.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/keep-white|service-slip-root|mts-a4-print-target|mts-thermal-receipt-sheet/.test(line)) continue;
        // Skip comments
        if (/^\s*(\/\/|\*|\{\/\*)/.test(line)) continue;
        const matches = line.match(FORBIDDEN_RE);
        if (matches) {
          violations.push(`${rel}:${i + 1} [${matches.join(', ')}]`);
        }
      }
    }
    assert.deepEqual(
      violations,
      [],
      `Found hardcoded neutral/light/dark: color classes in migrated files:\n${violations.slice(0, 20).join('\n')}`
    );
  });
});
