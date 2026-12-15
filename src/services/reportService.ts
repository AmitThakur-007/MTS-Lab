import type { jsPDF as JsPDFInstance } from 'jspdf';
import { formatDeviceName } from '../lib/device';
import { formatNepalDateTime, toNepalDateString } from '../lib/nepalDate';
import { formatNPR } from '../lib/format';

// Extending jsPDF with autotable type
interface jsPDFWithAutoTable extends JsPDFInstance {
  autoTable: (options: any) => JsPDFInstance;
}

async function loadPdfModules() {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  return { jsPDF, autoTable: autoTableMod.default };
}

const runAutoTable = (doc: jsPDFWithAutoTable, autoTable: any, options: any) => {
  if (typeof doc.autoTable === 'function') {
    return doc.autoTable(options);
  }
  return autoTable(doc, options);
};

export interface RepairReportOptions {
  filterSummary?: string;
  hideFinancials?: boolean;
}

export const generateRepairReport = async (data: any[], title: string, options: RepairReportOptions = {}) => {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as jsPDFWithAutoTable;
  const timestamp = formatNepalDateTime(new Date());
  const hideFinancials = Boolean(options.hideFinancials);

  // Page setup
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Background
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 38, 'F');
  
  // Company Logo (Stylized)
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text('MTS LAB', 14, 18);
  
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text('PREMIUM SMARTPHONE RESTORATION · KATHMANDU, NEPAL', 14, 25);
  if (options.filterSummary) {
    doc.text(`Filters: ${options.filterSummary}`.slice(0, 110), 14, 32);
  }
  
  // Report Meta (Header Right)
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('REPAIR WORKORDER REPORT', pageWidth - 14, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text(`Generated (NPT): ${timestamp}`, pageWidth - 14, 21, { align: 'right' });
  doc.text(`Total Records: ${data.length}`, pageWidth - 14, 27, { align: 'right' });

  // Title Section
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(title.toUpperCase(), 14, 48);
  
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.line(14, 52, pageWidth - 14, 52);

  // Table Data Preparation
  const headRow = hideFinancials
    ? [['REPAIR # & DATE (NPT)', 'CUSTOMER', 'DEVICE / MODEL', 'PROBLEM', 'TECHNICIAN', 'STATUS']]
    : [['REPAIR # & DATE (NPT)', 'CUSTOMER', 'DEVICE / MODEL', 'PROBLEM', 'TECHNICIAN', 'STATUS', 'PAYMENT (NPR)']];

  const tableRows = data.map(repair => {
    const dev = formatDeviceName(repair.deviceBrand, repair.deviceModel);
    const createdNpt = formatNepalDateTime(repair.createdAt);
    const num = repair.repairNumber ? (String(repair.repairNumber).startsWith('#') ? repair.repairNumber : `#${repair.repairNumber}`) : 'N/A';
    const tech = repair.technician?.name || 'Unassigned';
    const est = Number(repair.estimatedCost ?? 0) || 0;
    const paid = Number(repair.totalPaid ?? repair.advancePaid ?? 0) || 0;
    const row = [
      `${num}\n${createdNpt}`,
      `${repair.customerName || 'Walk-in'}\n${repair.customerPhone || 'No Phone'}`,
      dev.fullName,
      repair.problemDescription || '—',
      tech,
      { content: String(repair.status || '').replace(/_/g, ' '), styles: { fontStyle: 'bold' } },
    ];
    if (!hideFinancials) {
      row.push(`Est: ${formatNPR(est)}\nPaid: ${formatNPR(paid)}\n${repair.paymentStatus || 'UNPAID'}`);
    }
    return row;
  });

  runAutoTable(doc, autoTable, {
    startY: 56,
    head: headRow,
    body: tableRows.length > 0 ? tableRows : [['—', 'No matching repair records', '—', '—', '—', '—', ...(hideFinancials ? [] : ['—'])]],
    theme: 'striped',
    headStyles: { 
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 7.5,
      fontStyle: 'bold',
      cellPadding: 3
    },
    bodyStyles: { 
      fontSize: 7.5,
      cellPadding: 3,
      textColor: [51, 65, 85],
      valign: 'top'
    },
    alternateRowStyles: { 
      fillColor: [248, 250, 252]
    },
    styles: {
      overflow: 'linebreak',
    },
    columnStyles: hideFinancials ? {
      0: { cellWidth: 40 },
      1: { cellWidth: 42 },
      2: { cellWidth: 46 },
      3: { cellWidth: 78 },
      4: { cellWidth: 34 },
      5: { cellWidth: 29 }
    } : {
      0: { cellWidth: 38 },
      1: { cellWidth: 38 },
      2: { cellWidth: 40 },
      3: { cellWidth: 66 },
      4: { cellWidth: 28 },
      5: { cellWidth: 25 },
      6: { cellWidth: 34 }
    },
    margin: { left: 14, right: 14 },
    didDrawPage: (drawData: any) => {
      const pageCount = (doc as any).internal.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Page ${drawData.pageNumber} of ${pageCount} | MTS Lab Official Workorder Report (Asia/Kathmandu NPT)`,
        drawData.settings.margin.left,
        doc.internal.pageSize.getHeight() - 8
      );
    }
  });

  if (!hideFinancials) {
    const finalY = ((doc as any).lastAutoTable?.finalY || 120) + 10;
    const summaryBoxW = 96;

    if (finalY + 34 < doc.internal.pageSize.getHeight()) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(pageWidth - summaryBoxW - 14, finalY, summaryBoxW, 28, 3, 3, 'FD');

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(9.5);
      doc.setFont('helvetica', 'bold');

      const totalCost = data.reduce((sum, r) => sum + (Number(r.estimatedCost ?? 0) || 0), 0);
      const totalPaid = data.reduce((sum, r) => sum + (Number(r.totalPaid ?? r.advancePaid ?? 0) || 0), 0);
      const outstanding = Math.max(0, totalCost - totalPaid);

      doc.text('Financial Summary (NPR)', pageWidth - summaryBoxW - 8, finalY + 8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(`Estimated Total: ${formatNPR(totalCost)}`, pageWidth - summaryBoxW - 8, finalY + 14);
      doc.text(`Collected Paid: ${formatNPR(totalPaid)}`, pageWidth - summaryBoxW - 8, finalY + 20);
      doc.text(`Outstanding Due: ${formatNPR(outstanding)}`, pageWidth - summaryBoxW - 8, finalY + 25.5);
    }
  }

  const nepalFilenameStamp = `${toNepalDateString(new Date()).replace(/-/g, '_')}_${formatNepalDateTime(new Date()).slice(12, 17).replace(':', '')}`;
  doc.save(`MTS_LAB_REPAIRS_${nepalFilenameStamp}.pdf`);
};

/**
 * Generate Comprehensive Financial & Profit/Loss (P&L) PDF Report
 */
export const generateFinancialPLReport = async (
  summary: any,
  categoryBreakdown: any[],
  brandBreakdown: any[],
  technicianPerformance: any[],
  timeframeLabel: string
) => {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF() as jsPDFWithAutoTable;
  const timestamp = formatNepalDateTime(new Date());
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Background
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 45, 'F');

  // Company Logo (Stylized)
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(26);
  doc.setFont('helvetica', 'bold');
  doc.text('MTS LAB', 20, 24);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text('OFFICIAL FINANCIAL STATEMENT & P&L REPORT', 20, 32);

  // Report Meta (Header Right)
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('FINANCIAL INTELLIGENCE', 140, 18);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text(`Period: ${timeframeLabel}`, 140, 24);
  doc.text(`Generated (NPT): ${timestamp}`, 140, 30);
  doc.text(`Currency: Nepalese Rupee (NPR)`, 140, 36);

  // Executive Summary Title
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('1. EXECUTIVE FINANCIAL SUMMARY', 20, 58);

  const summaryRows = [
    ['Gross Revenue (Actual Collections)', formatNPR(summary?.grossRevenue || 0)],
    ['Total Quoted / Estimated Billing', formatNPR(summary?.estimatedBilled || 0)],
    ['Outstanding Receivables (Pending Balance)', formatNPR(summary?.outstandingReceivables || 0)],
    ['Parts & Inventory Cost (COGS)', formatNPR(summary?.totalPartsCost || 0)],
    ['Workshop Damage & Loss Deductions', formatNPR(summary?.totalDamageLoss || 0)],
    ['Gross Profit (Before Fixed Overhead)', formatNPR(summary?.grossProfit || 0)],
    ['Monthly Fixed Overhead (Operating Expenses)', formatNPR(summary?.operatingExpenses || 0)],
    ['Net Operating Profit', formatNPR(summary?.netProfit || 0)],
    ['Profit Margin', `${summary?.profitMargin || 0}%`],
    ['Average Ticket Value', formatNPR(summary?.averageTicket || 0)],
    ['Total Repair Jobs in Period', `${summary?.totalRepairsCount || 0} (${summary?.completedRepairsCount || 0} Delivered/Ready)`],
  ];

  runAutoTable(doc, autoTable, {
    startY: 63,
    head: [['METRIC', 'AUTHORITATIVE VALUE']],
    body: summaryRows,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold', cellPadding: 3 },
    bodyStyles: { fontSize: 8, cellPadding: 3, textColor: [51, 65, 85] },
    columnStyles: { 0: { cellWidth: 100, fontStyle: 'bold' }, 1: { cellWidth: 70, halign: 'right' } },
    margin: { left: 20, right: 20 },
  });

  // Category Breakdown Table
  let currentY = (doc as any).lastAutoTable.finalY + 12;
  if (currentY > 230) {
    doc.addPage();
    currentY = 20;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('2. SERVICE & REPAIR CATEGORY PERFORMANCE', 20, currentY);

  const categoryRows = (categoryBreakdown || []).map((c) => [
    c.category,
    `${c.count} jobs`,
    formatNPR(c.revenue || 0),
    formatNPR(c.cost || 0),
    formatNPR(c.profit || 0),
    `${c.margin || 0}%`,
  ]);

  runAutoTable(doc, autoTable, {
    startY: currentY + 5,
    head: [['SERVICE CATEGORY', 'VOLUME', 'REVENUE', 'PARTS COST', 'GROSS PROFIT', 'MARGIN']],
    body: categoryRows.length > 0 ? categoryRows : [['No category data', '-', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold', cellPadding: 3 },
    bodyStyles: { fontSize: 8, cellPadding: 3, textColor: [51, 65, 85] },
    margin: { left: 20, right: 20 },
    columnStyles: {
      0: { cellWidth: 50 },
      1: { cellWidth: 20, halign: 'center' },
      2: { cellWidth: 25, halign: 'right' },
      3: { cellWidth: 25, halign: 'right' },
      4: { cellWidth: 25, halign: 'right' },
      5: { cellWidth: 20, halign: 'right' },
    },
  });

  // Technician Performance Table
  currentY = (doc as any).lastAutoTable.finalY + 12;
  if (currentY > 230) {
    doc.addPage();
    currentY = 20;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('3. TECHNICIAN REVENUE CONTRIBUTION', 20, currentY);

  const techRows = (technicianPerformance || []).map((t) => [
    t.name,
    t.role?.replace(/_/g, ' ') || 'Staff',
    `${t.completedCount || 0} completed`,
    formatNPR(t.revenue || 0),
    formatNPR(t.profit || 0),
  ]);

  runAutoTable(doc, autoTable, {
    startY: currentY + 5,
    head: [['STAFF NAME', 'ROLE', 'COMPLETED JOBS', 'REVENUE GENERATED', 'NET CONTRIBUTION']],
    body: techRows.length > 0 ? techRows : [['No staff data', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold', cellPadding: 3 },
    bodyStyles: { fontSize: 8, cellPadding: 3, textColor: [51, 65, 85] },
    margin: { left: 20, right: 20 },
    columnStyles: {
      0: { cellWidth: 45 },
      1: { cellWidth: 35 },
      2: { cellWidth: 25, halign: 'center' },
      3: { cellWidth: 30, halign: 'right' },
      4: { cellWidth: 30, halign: 'right' },
    },
    didDrawPage: (data) => {
      const pageCount = (doc as any).internal.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Page ${data.pageNumber} of ${pageCount} | MTS Lab Financial Statement`,
        data.settings.margin.left,
        doc.internal.pageSize.getHeight() - 10
      );
    },
  });

  doc.save(`MTS_LAB_FINANCIAL_REPORT_${toNepalDateString(new Date()).replace(/-/g, '_')}.pdf`);
};

/**
 * Generate Repair-Level Profitability PDF Report
 */
export const generateRepairProfitabilityReport = async (repairs: any[], title: string) => {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF() as jsPDFWithAutoTable;
  const timestamp = formatNepalDateTime(new Date());
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 40, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text('MTS LAB', 20, 20);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text('REPAIR-LEVEL FINANCIAL & PROFITABILITY LEDGER', 20, 28);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.text(`Generated (NPT): ${timestamp}`, 145, 20);
  doc.text(`Total Records: ${repairs.length}`, 145, 26);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(title.toUpperCase(), 20, 52);

  const tableRows = repairs.map((r) => [
    r.repairNumber || 'N/A',
    `${r.customerName}\n${formatDeviceName(r.deviceBrand, r.deviceModel).fullName}`,
    formatNPR(r.estimatedCost || 0),
    formatNPR(r.totalPaid || 0),
    formatNPR(r.partsCost || 0),
    formatNPR(r.damageCost || 0),
    formatNPR(r.grossProfit || 0),
    `${r.profitMargin || 0}%`,
    r.paymentStatus || 'UNPAID',
  ]);

  runAutoTable(doc, autoTable, {
    startY: 58,
    head: [['JOB #', 'CUSTOMER / DEVICE', 'QUOTED', 'COLLECTED', 'PARTS', 'DAMAGE', 'PROFIT', 'MARGIN', 'PAYMENT']],
    body: tableRows,
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 7, fontStyle: 'bold', cellPadding: 2 },
    bodyStyles: { fontSize: 7, cellPadding: 2, textColor: [51, 65, 85] },
    columnStyles: {
      0: { cellWidth: 20 },
      1: { cellWidth: 36 },
      2: { cellWidth: 16, halign: 'right' },
      3: { cellWidth: 16, halign: 'right' },
      4: { cellWidth: 14, halign: 'right' },
      5: { cellWidth: 14, halign: 'right' },
      6: { cellWidth: 16, halign: 'right' },
      7: { cellWidth: 14, halign: 'right' },
      8: { cellWidth: 16, halign: 'center' },
    },
    margin: { left: 15, right: 15 },
    didDrawPage: (data) => {
      const pageCount = (doc as any).internal.getNumberOfPages();
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Page ${data.pageNumber} of ${pageCount} | MTS Lab Official Profitability Audit`,
        data.settings.margin.left,
        doc.internal.pageSize.getHeight() - 8
      );
    },
  });

  doc.save(`MTS_LAB_PROFITABILITY_${toNepalDateString(new Date()).replace(/-/g, '_')}.pdf`);
};

export const sanitizeCsvCell = (cell: unknown): string => {
  if (cell === null || cell === undefined) return '""';
  let str = String(cell).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  const trimmedStart = str.replace(/^[\s\uFEFF\xA0]+/, '');
  if (/^[=+\-@]/.test(trimmedStart) || /^[\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

/**
 * Universal CSV Export Helper with UTF-8 BOM and formula neutralization
 */
export const exportToCSV = (filename: string, headers: string[], rows: (string | number)[][]) => {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const rowLines = rows.map((row) => row.map(sanitizeCsvCell).join(',')).join('\n');
  const csvContent = '\uFEFF' + headerLine + '\n' + rowLines;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

/**
 * Generate Phase 2 Structured Management Financial Reports PDF (NPR)
 */
export const generatePhase2PortfolioReportPDF = async (reportData: any) => {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF() as jsPDFWithAutoTable;
  const timestamp = formatNepalDateTime(new Date());
  const pageWidth = doc.internal.pageSize.getWidth();
  const period = reportData?.reportingMonth || 'Current Month';

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 42, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text('MTS LAB', 18, 20);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text('MANAGEMENT FINANCIAL STATEMENTS & UNIT ECONOMICS REPORT', 18, 28);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Accounting Period: ${period}`, pageWidth - 18, 18, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text(`Generated (NPT): ${timestamp}`, pageWidth - 18, 25, { align: 'right' });
  doc.text('Currency: Nepalese Rupee (NPR)', pageWidth - 18, 32, { align: 'right' });

  const profSummary = reportData?.profitabilityReport?.companySummary || {};
  const alloc = reportData?.allocationReport || {};
  const rev = reportData?.revenueReport || {};

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('1. REVENUE, OVERHEAD & PROFITABILITY SUMMARY', 18, 54);

  runAutoTable(doc, autoTable, {
    startY: 59,
    head: [['METRIC', 'AMOUNT / VALUE']],
    body: [
      ['Repair Ledger Actual Revenue (NPT)', formatNPR(rev.repairActualRevenue || 0)],
      ['Portfolio Actual Line Revenue', formatNPR(rev.actualPortfolioRevenue || 0)],
      ['Portfolio Projected Line Revenue', formatNPR(rev.projectedPortfolioRevenue || 0)],
      ['Total Portfolio Direct Costs', formatNPR(profSummary.totalDirectCosts || 0)],
      ['Total Contribution Margin', formatNPR(profSummary.totalContribution || 0)],
      ['Total Active Fixed Overhead', formatNPR(alloc.totalOverhead || 0)],
      ['Allocated Overhead / Unallocated Pool', `${formatNPR(alloc.allocatedOverhead || 0)} / ${formatNPR(alloc.unallocatedOverhead || 0)}`],
      ['Allocation Method', String(alloc.method || 'REVENUE_WEIGHTED').replace(/_/g, ' ')],
      ['Company Operating Profit / Loss', formatNPR(profSummary.companyOperatingProfit || 0)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold', cellPadding: 2.5 },
    bodyStyles: { fontSize: 8, cellPadding: 2.5, textColor: [51, 65, 85] },
    columnStyles: { 0: { cellWidth: 105, fontStyle: 'bold' }, 1: { cellWidth: 68, halign: 'right' } },
    margin: { left: 18, right: 18 },
  });

  let nextY = ((doc as any).lastAutoTable?.finalY || 120) + 10;
  if (nextY > 225) {
    doc.addPage();
    nextY = 20;
  }

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('2. PRODUCT / SERVICE PROFITABILITY & ALLOCATION', 18, nextY);

  const productRows = (reportData?.profitabilityReport?.lines || []).map((l: any) => [
    `${l.name}\n(${l.volumeClassification})`,
    String(l.monthlyVolume || 0),
    formatNPR(l.monthlyRevenue || 0),
    formatNPR(l.monthlyDirectCosts || 0),
    formatNPR(l.allocatedOverhead || 0),
    formatNPR(l.allocatedNetProfit || 0),
    l.netProfitMarginPct !== null && l.netProfitMarginPct !== undefined
      ? `${Number(l.netProfitMarginPct).toFixed(1)}%`
      : 'N/A',
  ]);

  runAutoTable(doc, autoTable, {
    startY: nextY + 5,
    head: [['PRODUCT / SERVICE', 'UNITS', 'REVENUE', 'DIRECT COST', 'ALLOC. OH', 'NET PROFIT', 'MARGIN']],
    body: productRows.length > 0 ? productRows : [['No active lines configured', '-', '-', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 7.5, fontStyle: 'bold', cellPadding: 2.5 },
    bodyStyles: { fontSize: 7.5, cellPadding: 2.5, textColor: [51, 65, 85] },
    margin: { left: 18, right: 18 },
  });

  nextY = ((doc as any).lastAutoTable?.finalY || 180) + 10;
  if (nextY > 225) {
    doc.addPage();
    nextY = 20;
  }

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('3. FIXED OVERHEAD SCHEDULE', 18, nextY);

  const overheadRows = (reportData?.fixedOverheadReport?.items || []).map((item: any) => [
    item.name,
    item.category,
    `${item.expenseType} · ${item.frequency}`,
    formatNPR(item.amount || 0),
    formatNPR(item.monthlyEquivalent || 0),
  ]);

  runAutoTable(doc, autoTable, {
    startY: nextY + 5,
    head: [['EXPENSE', 'CATEGORY', 'CLASSIFICATION', 'RECORDED', 'MONTHLY EQUIV.']],
    body: overheadRows.length > 0 ? overheadRows : [['No active overhead items', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 7.5, fontStyle: 'bold', cellPadding: 2.5 },
    bodyStyles: { fontSize: 7.5, cellPadding: 2.5, textColor: [51, 65, 85] },
    margin: { left: 18, right: 18 },
    didDrawPage: (d) => {
      const pageCount = (doc as any).internal.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Page ${d.pageNumber} of ${pageCount} | MTS Lab Financial Reports (${period})`,
        d.settings.margin.left,
        doc.internal.pageSize.getHeight() - 8
      );
    },
  });

  doc.save(`MTS_LAB_MANAGEMENT_REPORTS_${period}.pdf`);
};
