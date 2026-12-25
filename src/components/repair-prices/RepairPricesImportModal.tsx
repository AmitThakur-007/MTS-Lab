import React, { useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  FileText,
  Download,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  XCircle,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  SkipForward,
  MinusCircle,
  Copy,
  Loader2,
  ChevronLeft,
  Info,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { api } from '@/services/api';
import { toast } from 'sonner';

export type ImportMode = 'ADD_ONLY' | 'UPDATE_ONLY' | 'ADD_AND_UPDATE';

interface FieldError {
  field: string;
  message: string;
}

interface PreviewRow {
  rowNumber: number;
  action: 'CREATE' | 'UPDATE' | 'UNCHANGED' | 'SKIP' | 'DUPLICATE' | 'INVALID';
  isValid: boolean;
  targetId: string | null;
  brand: string;
  model: string;
  variant: string | null;
  category: string;
  serviceName: string;
  description: string | null;
  price: number;
  priceType: string;
  status: string;
  estimatedTime: string | null;
  deviceType: string | null;
  originalPrice: number | null;
  existingPrice: number | null;
  newPrice: number | null;
  priceChanged: boolean;
  priceDelta: number | null;
  changedFields: string[];
  invalidField: string | null;
  reason: string | null;
  errors: FieldError[];
}

interface PreviewResponse {
  mode: ImportMode;
  fileName: string;
  fileSize: number;
  detectedColumns: string[];
  unexpectedColumns: string[];
  missingColumns: string[];
  summary: {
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
  };
  rows: PreviewRow[];
  normalizedInputs: any[];
}

interface ImportResult {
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

interface RepairPricesImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImportSuccess: () => void;
}

const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024;

function createSubmissionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `imp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatNpr(amount: number | null | undefined, priceType?: string): string {
  if (priceType === 'ON_INSPECTION' && (!amount || amount === 0)) return 'On Inspection';
  if (priceType === 'CONTACT_FOR_PRICE' && (!amount || amount === 0)) return 'Quote';
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  return `NPR ${Number(amount).toLocaleString()}`;
}

const IMPORT_MODE_META: Record<
  ImportMode,
  { title: string; subtitle: string; badge: string }
> = {
  ADD_AND_UPDATE: {
    title: 'Add New & Update Existing',
    subtitle:
      'Creates new brands/models/services and updates matching records; unchanged items are skipped.',
    badge: 'Recommended',
  },
  ADD_ONLY: {
    title: 'Add New Records Only',
    subtitle:
      'Adds new entries only. Existing services and current prices are strictly preserved.',
    badge: 'Safe Append',
  },
  UPDATE_ONLY: {
    title: 'Update Existing Records Only',
    subtitle:
      'Updates matched services cleanly by ID or Brand + Model + Service. New rows are skipped.',
    badge: 'Price Refresh',
  },
};

export default function RepairPricesImportModal({
  open,
  onOpenChange,
  onImportSuccess,
}: RepairPricesImportModalProps) {
  const [step, setStep] = useState<'setup' | 'preview' | 'result'>('setup');
  const [mode, setMode] = useState<ImportMode>('ADD_AND_UPDATE');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showFormatGuide, setShowFormatGuide] = useState(false);

  const [isValidating, setIsValidating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [progressStage, setProgressStage] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [submissionId, setSubmissionId] = useState<string>('');
  const [rowFilter, setRowFilter] = useState<
    'ALL' | 'CREATE' | 'UPDATE' | 'SKIP_OR_UNCHANGED' | 'ERRORS'
  >('ALL');
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [downloadingReport, setDownloadingReport] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetModal = () => {
    setStep('setup');
    setSelectedFile(null);
    setUploadError(null);
    setPreview(null);
    setSubmissionId('');
    setRowFilter('ALL');
    setImportResult(null);
    setProgressStage(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleOpenChange = (next: boolean) => {
    if (isValidating || isImporting) return;
    if (!next) {
      resetModal();
    }
    onOpenChange(next);
  };

  const handleDownloadTemplate = async (
    type: 'complete' | 'price-update' | 'new-models',
    format: 'xlsx' | 'csv'
  ) => {
    try {
      const nameMap = {
        complete: 'MTS_LAB_Complete_Service_Prices_Template',
        'price-update': 'MTS_LAB_Price_Update_Template',
        'new-models': 'MTS_LAB_New_Models_Import_Template',
      };
      await api.download(
        `/repair-prices/import/template?type=${type}&format=${format}`,
        `${nameMap[type]}.${format}`
      );
      toast.success(`Downloaded ${type} template (.${format.toUpperCase()}).`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to download template');
    }
  };

  const validateAndAttachFile = (file: File | null) => {
    setUploadError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setUploadError('Unsupported file type. Please select an Excel (.xlsx) or CSV (.csv) file.');
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setUploadError('The selected file is empty (0 bytes).');
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setUploadError('File exceeds the 4 MB maximum upload limit. Split large imports into smaller batches.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleValidatePreview = async () => {
    if (!selectedFile) {
      setUploadError('Please choose an .xlsx or .csv file before validating.');
      return;
    }

    try {
      setIsValidating(true);
      setUploadError(null);
      const formData = new FormData();
      formData.append('mode', mode);
      formData.append('file', selectedFile);

      const data = await api.post<PreviewResponse>('/repair-prices/import/preview', formData);
      setPreview(data);
      setSubmissionId(createSubmissionId());
      setRowFilter(
        data.summary.invalidCount + data.summary.duplicateCount > 0 && data.summary.actionableCount === 0
          ? 'ERRORS'
          : 'ALL'
      );
      setStep('preview');
    } catch (err: any) {
      const msg = err?.message || 'Unable to parse or validate spreadsheet.';
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setIsValidating(false);
    }
  };

  const filteredPreviewRows = useMemo(() => {
    if (!preview) return [];
    if (rowFilter === 'ALL') return preview.rows;
    if (rowFilter === 'CREATE') return preview.rows.filter((r) => r.action === 'CREATE');
    if (rowFilter === 'UPDATE') return preview.rows.filter((r) => r.action === 'UPDATE');
    if (rowFilter === 'SKIP_OR_UNCHANGED') {
      return preview.rows.filter((r) => r.action === 'SKIP' || r.action === 'UNCHANGED');
    }
    return preview.rows.filter((r) => r.action === 'INVALID' || r.action === 'DUPLICATE');
  }, [preview, rowFilter]);

  const errorPreviewRows = useMemo(() => {
    if (!preview) return [];
    return preview.rows.filter((r) => r.action === 'INVALID' || r.action === 'DUPLICATE');
  }, [preview]);

  const handleConfirmImport = async () => {
    if (!preview || !submissionId || isImporting) return;

    setStep('result');
    setIsImporting(true);
    setProgressStage(1);
    const stageTimer = window.setInterval(() => {
      setProgressStage((prev) => (prev < 3 ? prev + 1 : prev));
    }, 600);

    try {
      const result = await api.post<ImportResult>('/repair-prices/import/confirm', {
        mode: preview.mode,
        submissionId,
        fileName: preview.fileName,
        fileSize: preview.fileSize,
        rows: preview.normalizedInputs,
      });

      window.clearInterval(stageTimer);
      setProgressStage(4);
      setImportResult(result);

      if (result.createdCount > 0 || result.updatedCount > 0) {
        api.invalidate('/repair-prices');
        onImportSuccess();
      }

      if (result.status === 'COMPLETE_SUCCESS') {
        toast.success(result.message);
      } else if (result.status === 'PARTIAL_SUCCESS') {
        toast.warning(result.message);
      } else {
        toast.error(result.message);
      }
    } catch (err: any) {
      window.clearInterval(stageTimer);
      const errMsg = err?.message || 'Import failed unexpectedly. No partial changes were committed.';
      setImportResult({
        status: 'FAILED',
        mode: preview.mode,
        submissionId,
        fileName: preview.fileName,
        fileSize: preview.fileSize,
        totalRows: preview.summary.totalRows,
        createdCount: 0,
        updatedCount: 0,
        skippedCount: 0,
        unchangedCount: 0,
        failedCount: preview.summary.totalRows,
        message: errMsg,
        createdIds: [],
        updatedIds: [],
        errors: [],
        completedAt: new Date().toISOString(),
      });
      toast.error(errMsg);
    } finally {
      setIsImporting(false);
    }
  };

  const downloadBlobFromPost = async (
    endpoint: string,
    body: any,
    fallbackFilename: string
  ) => {
    try {
      setDownloadingReport(true);
      const rawBlob = await api.getBlob(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const lowerName = fallbackFilename.toLowerCase();
      const mimeType = lowerName.endsWith('.xlsx')
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : lowerName.endsWith('.csv')
          ? 'text/csv;charset=utf-8'
          : rawBlob.type || 'application/octet-stream';
      const typedBlob = new Blob([rawBlob], { type: mimeType });
      const url = window.URL.createObjectURL(typedBlob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = fallbackFilename;
      document.body.appendChild(a);
      a.click();
      window.setTimeout(() => {
        window.URL.revokeObjectURL(url);
        a.remove();
      }, 1500);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to download report');
    } finally {
      setDownloadingReport(false);
    }
  };

  const renderActionBadge = (row: PreviewRow) => {
    if (row.action === 'CREATE') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--ok)]/30">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          New
        </span>
      );
    }
    if (row.action === 'UPDATE') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[var(--info-soft)] text-[var(--info)] border border-[var(--info)]/30">
          <RefreshCw className="w-3 h-3 shrink-0" />
          {row.priceChanged ? 'Price Update' : 'Update'}
        </span>
      );
    }
    if (row.action === 'UNCHANGED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]">
          <MinusCircle className="w-3 h-3 shrink-0" />
          Unchanged
        </span>
      );
    }
    if (row.action === 'SKIP') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--warn)]/30">
          <SkipForward className="w-3 h-3 shrink-0" />
          Skipped
        </span>
      );
    }
    if (row.action === 'DUPLICATE') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--warn)]/30">
          <Copy className="w-3 h-3 shrink-0" />
          Duplicate
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[var(--bad-soft)] text-[var(--bad)] border border-[var(--bad)]/30">
        <XCircle className="w-3 h-3 shrink-0" />
        Invalid
      </span>
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-[96vw] sm:max-w-5xl bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-4 sm:p-6 shadow-2xl max-h-[92dvh] flex flex-col gap-0 overflow-hidden">
        {/* Header */}
        <DialogHeader className="pb-4 border-b border-[var(--line)] shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] border border-[var(--brand)]/30 flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-lg sm:text-xl font-black text-[var(--ink)] tracking-tight">
                  Bulk Import Services & Repair Prices
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)] font-medium mt-0.5">
                  Download structured templates, validate spreadsheet changes row-by-row, and apply safely.
                </DialogDescription>
              </div>
            </div>

            {/* Stepper */}
            <div className="flex items-center gap-1.5 text-[11px] font-bold shrink-0">
              {[
                { key: 'setup', label: '1. Upload & Mode' },
                { key: 'preview', label: '2. Preview & Validate' },
                { key: 'result', label: '3. Import Report' },
              ].map((s, idx) => {
                const isActive = step === s.key;
                const isPast =
                  (step === 'preview' && idx === 0) || (step === 'result' && idx < 2);
                return (
                  <span
                    key={s.key}
                    className={`px-2.5 py-1 rounded-lg border ${
                      isActive
                        ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--line-strong)]'
                        : isPast
                        ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                        : 'bg-[var(--raised)] text-[var(--ink-3)] border-[var(--line)]'
                    }`}
                  >
                    {s.label}
                  </span>
                );
              })}
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto py-4 sm:py-5 space-y-5 pr-1 min-h-0">
          {/* ===================================================== */}
          {/* STEP 1: TEMPLATES, IMPORT MODE & FILE UPLOAD          */}
          {/* ===================================================== */}
          {step === 'setup' && (
            <>
              {/* Templates Card */}
              <div className="p-4 rounded-2xl border border-[var(--line)] bg-[var(--raised)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
                      Download Import Templates
                    </h3>
                    <p className="text-[11px] text-[var(--ink-2)] mt-0.5">
                      Each Excel template includes formatted headers, NPR examples, and an Instructions sheet.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFormatGuide((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[var(--brand)] hover:underline"
                  >
                    <Info className="w-3.5 h-3.5" />
                    {showFormatGuide ? 'Hide Format Rules' : 'View Column & Format Rules'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {[
                    {
                      type: 'complete' as const,
                      title: 'Complete Catalog Template',
                      desc: 'Brand, Model, Variant, Category, Service, Price (NPR), Type & Status.',
                    },
                    {
                      type: 'price-update' as const,
                      title: 'Bulk Price Update Template',
                      desc: 'Includes Service ID + Brand/Model/Service to adjust prices fast.',
                    },
                    {
                      type: 'new-models' as const,
                      title: 'New Model Import Template',
                      desc: 'Add newly launched phone models with multiple repair services.',
                    },
                  ].map((tpl) => (
                    <div
                      key={tpl.type}
                      className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="font-bold text-xs text-[var(--ink)]">
                          {tpl.title}
                        </div>
                        <p className="text-[11px] text-[var(--ink-2)] mt-0.5 leading-snug">
                          {tpl.desc}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownloadTemplate(tpl.type, 'xlsx')}
                          className="h-8 flex-1 rounded-lg text-[11px] font-bold border-[var(--line)] gap-1"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--ok)]" />
                          .XLSX
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownloadTemplate(tpl.type, 'csv')}
                          className="h-8 flex-1 rounded-lg text-[11px] font-bold border-[var(--line)] gap-1"
                        >
                          <FileText className="w-3.5 h-3.5 text-[var(--brand)]" />
                          .CSV
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                {showFormatGuide && (
                  <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[11px] text-[var(--ink-2)] space-y-1.5">
                    <div className="font-bold text-[var(--ink)]">
                      Supported Columns & Validation Rules
                    </div>
                    <p>
                      <strong>Required columns:</strong> <code>brand_name</code>,{' '}
                      <code>model_name</code>, <code>category</code> (for new entries),{' '}
                      <code>service_name</code>, <code>price</code> (non-negative NPR number for
                      FIXED / STARTING_FROM).
                    </p>
                    <p>
                      <strong>Optional columns:</strong> <code>service_id</code> (recommended for
                      exact price updates), <code>variant</code>, <code>description</code>,{' '}
                      <code>price_type</code> (<code>FIXED</code>, <code>STARTING_FROM</code>,{' '}
                      <code>ON_INSPECTION</code>, <code>CONTACT_FOR_PRICE</code>),{' '}
                      <code>is_active</code> (<code>TRUE</code> / <code>FALSE</code> /{' '}
                      <code>ACTIVE</code> / <code>INACTIVE</code>), <code>estimated_time</code>,{' '}
                      <code>device_type</code>, <code>original_price</code>.
                    </p>
                    <p>
                      <strong>Batch limits:</strong> Up to <strong>4 MB</strong> file size and{' '}
                      <strong>2,000 rows</strong> per import. Formulas, negative prices, and binary/corrupted files are rejected automatically.
                    </p>
                  </div>
                )}
              </div>

              {/* Import Mode Selection */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
                  Select Import Behavior Mode
                </label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {(Object.keys(IMPORT_MODE_META) as ImportMode[]).map((mKey) => {
                    const meta = IMPORT_MODE_META[mKey];
                    const selected = mode === mKey;
                    return (
                      <button
                        key={mKey}
                        type="button"
                        onClick={() => setMode(mKey)}
                        className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 ${
                          selected
                            ? 'bg-[var(--brand-soft)] border-[var(--brand)]/50 ring-1 ring-[var(--brand)]/30'
                            : 'bg-[var(--surface)] border-[var(--line)] hover:border-[var(--line-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-xs text-[var(--ink)]">
                            {meta.title}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              selected
                                ? 'bg-indigo-600 text-white'
                                : 'bg-[var(--raised)] text-[var(--ink-2)]'
                            }`}
                          >
                            {meta.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--ink-2)] leading-relaxed">
                          {meta.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dropzone */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
                  Upload Spreadsheet (.xlsx or .csv)
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0] || null;
                    validateAndAttachFile(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`p-6 sm:p-8 rounded-2xl border-2 border-dashed cursor-pointer transition-all text-center space-y-2.5 ${
                    isDragging
                      ? 'border-[var(--brand)]/50 bg-[var(--brand-soft)]'
                      : selectedFile
                      ? 'border-[var(--ok)]/50 bg-[var(--ok-soft)]'
                      : 'border-[var(--line-strong)] bg-[var(--raised)] hover:border-[var(--line-strong)]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv"
                    className="hidden"
                    onChange={(e) => validateAndAttachFile(e.target.files?.[0] || null)}
                  />
                  <div className="w-12 h-12 rounded-2xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center mx-auto shadow-2xs">
                    {selectedFile ? (
                      <FileSpreadsheet className="w-6 h-6 text-[var(--ok)]" />
                    ) : (
                      <Upload className="w-6 h-6 text-[var(--ink-2)]" />
                    )}
                  </div>
                  {selectedFile ? (
                    <div className="space-y-1">
                      <p className="font-bold text-sm text-[var(--ink)]">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-[var(--ink-2)] tabular-nums">
                        {formatFileSize(selectedFile.size)} · Click to replace file
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="font-bold text-sm text-[var(--ink)]">
                        Drag & drop your Excel (.xlsx) or CSV (.csv) file here
                      </p>
                      <p className="text-xs text-[var(--ink-2)]">
                        or click to browse from your computer · Max 4 MB / 2,000 rows
                      </p>
                    </div>
                  )}
                </div>

                {uploadError && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 text-xs text-[var(--bad)] font-semibold">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{uploadError}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ===================================================== */}
          {/* STEP 2: VALIDATION SUMMARY, PRICE DIFF & PREVIEW      */}
          {/* ===================================================== */}
          {step === 'preview' && preview && (
            <>
              {/* Active Mode & File Confirmation Banner */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-[var(--raised)] border border-[var(--line)]">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[var(--ink)]">
                    <span>File: {preview.fileName}</span>
                    <span className="text-[var(--ink-3)] font-semibold tabular-nums">
                      ({formatFileSize(preview.fileSize)})
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand)] text-[11px]">
                      Mode: {IMPORT_MODE_META[preview.mode].title}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-2)]">
                    {IMPORT_MODE_META[preview.mode].subtitle} No changes are saved until you confirm below.
                  </p>
                </div>

                {errorPreviewRows.length > 0 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={downloadingReport}
                      onClick={() =>
                        downloadBlobFromPost(
                          '/repair-prices/import/error-report',
                          {
                            rows: errorPreviewRows,
                            format: 'xlsx',
                            fileName: preview.fileName,
                          },
                          `MTS_LAB_Import_Errors_${new Date().toISOString().slice(0, 10)}.xlsx`
                        )
                      }
                      className="h-8 rounded-lg text-[11px] font-bold border-[var(--bad)]/30 text-[var(--bad)] hover:bg-[var(--bad-soft)] gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Error Report (.xlsx)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={downloadingReport}
                      onClick={() =>
                        downloadBlobFromPost(
                          '/repair-prices/import/error-report',
                          {
                            rows: errorPreviewRows,
                            format: 'csv',
                            fileName: preview.fileName,
                          },
                          `MTS_LAB_Import_Errors_${new Date().toISOString().slice(0, 10)}.csv`
                        )
                      }
                      className="h-8 rounded-lg text-[11px] font-bold border-[var(--bad)]/30 text-[var(--bad)] hover:bg-[var(--bad-soft)]"
                    >
                      .csv
                    </Button>
                  </div>
                )}
              </div>

              {/* Unexpected Columns Warning */}
              {preview.unexpectedColumns.length > 0 && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn)]/30 text-xs text-[var(--warn)]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--warn)]" />
                  <div>
                    <span className="font-bold">Unrecognized column(s) ignored: </span>
                    <span className="font-medium">{preview.unexpectedColumns.join(', ')}</span>
                  </div>
                </div>
              )}

              {/* Summary Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                {[
                  { label: 'Total Rows', value: preview.summary.totalRows, tone: 'text-[var(--ink)]' },
                  { label: 'Valid Rows', value: preview.summary.validRows, tone: 'text-[var(--ok)]' },
                  { label: 'New Additions', value: preview.summary.newCount, tone: 'text-[var(--ok)]' },
                  { label: 'Price / Updates', value: preview.summary.updateCount, tone: 'text-[var(--info)]' },
                  { label: 'Unchanged', value: preview.summary.unchangedCount, tone: 'text-[var(--ink-2)]' },
                  { label: 'Skipped', value: preview.summary.skippedCount, tone: 'text-[var(--warn)]' },
                  { label: 'Duplicates', value: preview.summary.duplicateCount, tone: 'text-[var(--warn)]' },
                  { label: 'Invalid Rows', value: preview.summary.invalidCount, tone: 'text-[var(--bad)]' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--line)]"
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-3)] truncate">
                      {stat.label}
                    </div>
                    <div className={`text-lg font-black tabular-nums mt-0.5 ${stat.tone}`}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Partial warning when both actionable and error rows exist */}
              {preview.summary.actionableCount > 0 && errorPreviewRows.length > 0 && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn)]/30 text-xs text-[var(--warn)]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>{preview.summary.actionableCount}</strong> valid row(s) are ready to import, while{' '}
                    <strong>{errorPreviewRows.length}</strong> invalid or duplicate row(s) will be excluded and listed in your final report.
                  </span>
                </div>
              )}

              {/* Row Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'ALL' as const, label: `All (${preview.summary.totalRows})` },
                  { id: 'CREATE' as const, label: `New (${preview.summary.newCount})` },
                  { id: 'UPDATE' as const, label: `Updates (${preview.summary.updateCount})` },
                  {
                    id: 'SKIP_OR_UNCHANGED' as const,
                    label: `Unchanged / Skipped (${preview.summary.unchangedCount + preview.summary.skippedCount})`,
                  },
                  {
                    id: 'ERRORS' as const,
                    label: `Errors & Duplicates (${preview.summary.invalidCount + preview.summary.duplicateCount})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRowFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      rowFilter === tab.id
                        ? 'bg-[var(--ink)] text-[var(--surface)] border-[var(--line-strong)]'
                        : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--raised)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Scrollable Validation & Price Diff Preview Table */}
              <div className="min-w-0 rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
                <div className="mts-table-scroll max-h-[340px] overflow-y-auto">
                  <table className="w-full min-w-[920px] text-left text-xs text-[var(--ink-2)]">
                    <thead className="sticky top-0 z-10 bg-[var(--raised)] text-[11px] uppercase font-bold text-[var(--ink-2)] border-b border-[var(--line)]">
                      <tr>
                        <th className="px-3 py-2.5 w-14">Row</th>
                        <th className="px-3 py-2.5 w-32">Action</th>
                        <th className="px-3 py-2.5">Brand / Model</th>
                        <th className="px-3 py-2.5">Service & Category</th>
                        <th className="px-3 py-2.5">Price Comparison (NPR)</th>
                        <th className="px-3 py-2.5">Type / Status</th>
                        <th className="px-3 py-2.5">Validation / Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {filteredPreviewRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-4 py-8 text-center text-[var(--ink-3)] font-medium"
                          >
                            No rows match the selected preview filter.
                          </td>
                        </tr>
                      ) : (
                        filteredPreviewRows.map((row) => (
                          <tr
                            key={`${row.rowNumber}-${row.action}`}
                            className={
                              row.action === 'INVALID' || row.action === 'DUPLICATE'
                                ? 'bg-[var(--bad-soft)]'
                                : row.action === 'UPDATE' && row.priceChanged
                                ? 'bg-[var(--info-soft)]'
                                : ''
                            }
                          >
                            <td className="px-3 py-2.5 font-mono font-bold text-[var(--ink-2)] tabular-nums">
                              #{row.rowNumber}
                            </td>
                            <td className="px-3 py-2.5">{renderActionBadge(row)}</td>
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-[var(--ink)]">
                                {row.brand || '—'} {row.model || ''}
                              </div>
                              {row.variant && (
                                <div className="text-[11px] text-[var(--ink-3)]">{row.variant}</div>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-[var(--ink)] max-w-[240px] truncate">
                                {row.serviceName || '—'}
                              </div>
                              <div className="text-[11px] text-[var(--ink-3)]">{row.category || '—'}</div>
                            </td>
                            <td className="px-3 py-2.5 tabular-nums whitespace-nowrap">
                              {row.action === 'UPDATE' ? (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[var(--ink-3)] line-through">
                                    {formatNpr(row.existingPrice, row.priceType)}
                                  </span>
                                  <ArrowRight className="w-3 h-3 text-[var(--ink-3)]" />
                                  <span className="font-black text-[var(--ink)]">
                                    {formatNpr(row.newPrice, row.priceType)}
                                  </span>
                                  {row.priceChanged && row.priceDelta !== null && row.priceDelta !== 0 && (
                                    <span
                                      className={`inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                        row.priceDelta > 0
                                          ? 'bg-[var(--bad-soft)] text-[var(--bad)]'
                                          : 'bg-[var(--ok-soft)] text-[var(--ok)]'
                                      }`}
                                    >
                                      {row.priceDelta > 0 ? (
                                        <ArrowUpRight className="w-2.5 h-2.5 mr-0.5" />
                                      ) : (
                                        <ArrowDownRight className="w-2.5 h-2.5 mr-0.5" />
                                      )}
                                      {row.priceDelta > 0 ? '+' : ''}
                                      {row.priceDelta.toLocaleString()}
                                    </span>
                                  )}
                                </div>
                              ) : row.action === 'CREATE' ? (
                                <span className="font-black text-[var(--ok)]">
                                  {formatNpr(row.newPrice, row.priceType)}
                                </span>
                              ) : (
                                <span className="text-[var(--ink-2)]">
                                  {formatNpr(row.existingPrice ?? row.newPrice, row.priceType)}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="font-semibold text-[11px]">{row.priceType}</div>
                              <div
                                className={`text-[10px] font-bold ${
                                  row.status === 'ACTIVE'
                                    ? 'text-[var(--ok)]'
                                    : 'text-[var(--ink-3)]'
                                }`}
                              >
                                {row.status}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 max-w-[260px]">
                              {row.reason ? (
                                <div
                                  className={`text-[11px] leading-snug ${
                                    row.action === 'INVALID' || row.action === 'DUPLICATE'
                                      ? 'text-[var(--bad)] font-semibold'
                                      : 'text-[var(--ink-2)]'
                                  }`}
                                >
                                  {row.invalidField && (
                                    <span className="font-mono text-[10px] bg-[var(--bad-soft)] px-1 py-0.5 rounded mr-1">
                                      {row.invalidField}
                                    </span>
                                  )}
                                  {row.reason}
                                </div>
                              ) : row.action === 'UPDATE' ? (
                                <span className="text-[11px] text-[var(--info)] font-medium">
                                  Changed: {row.changedFields.join(', ')}
                                </span>
                              ) : (
                                <span className="text-[11px] text-[var(--ok)] font-medium">
                                  Ready to add
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ===================================================== */}
          {/* STEP 3: PROCESSING PROGRESS & FINAL IMPORT REPORT     */}
          {/* ===================================================== */}
          {step === 'result' && (
            <div className="space-y-4">
              {isImporting ? (
                <div className="p-8 rounded-2xl border border-[var(--line)] bg-[var(--raised)] text-center space-y-4">
                  <Loader2 className="w-10 h-10 text-[var(--brand)] animate-spin mx-auto" />
                  <div className="space-y-1">
                    <h3 className="text-base font-black text-[var(--ink)]">
                      Applying Service Catalog Import...
                    </h3>
                    <p className="text-xs text-[var(--ink-2)]">
                      Processing {preview?.summary.totalRows || 0} rows from{' '}
                      <strong>{preview?.fileName}</strong> ({formatFileSize(preview?.fileSize || 0)}).
                      Please do not close this window.
                    </p>
                  </div>
                  <div className="max-w-md mx-auto grid grid-cols-3 gap-2 text-[11px] font-bold pt-2">
                    {[
                      '1. Re-validating rows',
                      '2. Writing DB chunks',
                      '3. Refreshing catalog',
                    ].map((label, i) => (
                      <div
                        key={label}
                        className={`p-2 rounded-xl border ${
                          progressStage >= i + 1
                            ? 'bg-[var(--brand-soft)] border-[var(--brand)]/30 text-[var(--brand)]'
                            : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-3)]'
                        }`}
                      >
                        {label}
                      </div>
                    ))}
                  </div>
                </div>
              ) : importResult ? (
                <>
                  {/* Outcome Banner */}
                  <div
                    className={`p-4 rounded-2xl border flex items-start gap-3 ${
                      importResult.status === 'COMPLETE_SUCCESS'
                        ? 'bg-[var(--ok-soft)] border-[var(--ok)]/30 text-[var(--ok)]'
                        : importResult.status === 'PARTIAL_SUCCESS'
                        ? 'bg-[var(--warn-soft)] border-[var(--warn)]/30 text-[var(--warn)]'
                        : 'bg-[var(--bad-soft)] border-[var(--bad)]/30 text-[var(--bad)]'
                    }`}
                  >
                    {importResult.status === 'COMPLETE_SUCCESS' ? (
                      <CheckCircle2 className="w-6 h-6 text-[var(--ok)] shrink-0 mt-0.5" />
                    ) : importResult.status === 'PARTIAL_SUCCESS' ? (
                      <AlertTriangle className="w-6 h-6 text-[var(--warn)] shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-6 h-6 text-[var(--bad)] shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1">
                      <div className="font-black text-sm">
                        {importResult.status === 'COMPLETE_SUCCESS'
                          ? 'Import Completed Successfully'
                          : importResult.status === 'PARTIAL_SUCCESS'
                          ? 'Import Partially Completed (Some Rows Excluded)'
                          : 'Import Failed'}
                      </div>
                      <p className="text-xs font-medium opacity-90">{importResult.message}</p>
                    </div>
                  </div>

                  {/* Final Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {[
                      { label: 'Total Processed', value: importResult.totalRows, tone: 'text-[var(--ink)]' },
                      { label: 'Records Added', value: importResult.createdCount, tone: 'text-[var(--ok)]' },
                      { label: 'Records Updated', value: importResult.updatedCount, tone: 'text-[var(--info)]' },
                      { label: 'Skipped', value: importResult.skippedCount, tone: 'text-[var(--warn)]' },
                      { label: 'Unchanged', value: importResult.unchangedCount, tone: 'text-[var(--ink-2)]' },
                      { label: 'Failed / Invalid', value: importResult.failedCount, tone: 'text-[var(--bad)]' },
                    ].map((m) => (
                      <div
                        key={m.label}
                        className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--line)]"
                      >
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                          {m.label}
                        </div>
                        <div className={`text-xl font-black tabular-nums mt-0.5 ${m.tone}`}>
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Download Import Summary & Error Reports */}
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--raised)] border border-[var(--line)]">
                    <div className="text-xs text-[var(--ink-2)]">
                      <span className="font-bold text-[var(--ink)]">
                        Audit & Export Reports:
                      </span>{' '}
                      Download a full summary or rejected rows spreadsheet for staff review.
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={downloadingReport}
                        onClick={() =>
                          downloadBlobFromPost(
                            '/repair-prices/import/report',
                            { report: importResult, format: 'xlsx' },
                            `MTS_LAB_Import_Report_${new Date().toISOString().slice(0, 10)}.xlsx`
                          )
                        }
                        className="h-8 rounded-lg text-[11px] font-bold border-[var(--line)] gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Summary Report (.xlsx)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={downloadingReport}
                        onClick={() =>
                          downloadBlobFromPost(
                            '/repair-prices/import/report',
                            { report: importResult, format: 'csv' },
                            `MTS_LAB_Import_Report_${new Date().toISOString().slice(0, 10)}.csv`
                          )
                        }
                        className="h-8 rounded-lg text-[11px] font-bold border-[var(--line)]"
                      >
                        .csv
                      </Button>
                    </div>
                  </div>

                  {/* Failed / Rejected rows table */}
                  {importResult.errors && importResult.errors.length > 0 && (
                    <div className="rounded-2xl border border-[var(--bad)]/30 overflow-hidden">
                      <div className="px-4 py-2.5 bg-[var(--bad-soft)] border-b border-[var(--bad)]/30 text-xs font-bold text-[var(--bad)]">
                        Rejected Rows ({importResult.errors.length})
                      </div>
                      <div className="mts-table-scroll max-h-52 overflow-y-auto">
                        <table className="w-full min-w-[680px] text-left text-xs">
                          <thead className="bg-[var(--raised)] text-[11px] uppercase font-bold text-[var(--ink-2)]">
                            <tr>
                              <th className="px-3 py-2">Row</th>
                              <th className="px-3 py-2">Brand / Model</th>
                              <th className="px-3 py-2">Service Name</th>
                              <th className="px-3 py-2">Invalid Field</th>
                              <th className="px-3 py-2">Reason</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--line)]">
                            {importResult.errors.map((errItem, idx) => (
                              <tr key={idx}>
                                <td className="px-3 py-2 font-mono font-bold tabular-nums">
                                  #{errItem.rowNumber}
                                </td>
                                <td className="px-3 py-2 font-semibold">
                                  {errItem.brand} {errItem.model}
                                </td>
                                <td className="px-3 py-2">{errItem.serviceName || '—'}</td>
                                <td className="px-3 py-2 font-mono text-[11px] text-[var(--bad)]">
                                  {errItem.invalidField || '—'}
                                </td>
                                <td className="px-3 py-2 text-[var(--bad)]">
                                  {errItem.reason}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <DialogFooter className="pt-4 border-t border-[var(--line)] flex-col-reverse sm:flex-row sm:justify-between gap-2 shrink-0">
          {step === 'setup' && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={isValidating}
                className="rounded-xl h-10 px-4 text-xs font-bold border-[var(--line)]"
              >
                <X className="w-3.5 h-3.5 mr-1.5" />
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleValidatePreview}
                disabled={!selectedFile || isValidating}
                className="rounded-xl h-10 px-5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
              >
                {isValidating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Validating Spreadsheet...
                  </>
                ) : (
                  <>
                    Validate & Preview Changes
                    <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                  </>
                )}
              </Button>
            </>
          )}

          {step === 'preview' && preview && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setStep('setup');
                  setPreview(null);
                  setSubmissionId('');
                }}
                disabled={isImporting}
                className="rounded-xl h-10 px-4 text-xs font-bold border-[var(--line)]"
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                Change File / Mode
              </Button>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenChange(false)}
                  disabled={isImporting}
                  className="rounded-xl h-10 px-4 text-xs font-bold border-[var(--line)]"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={isImporting || preview.summary.actionableCount === 0}
                  className="rounded-xl h-10 px-5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                  {preview.summary.actionableCount === 0
                    ? 'No Valid Changes to Apply'
                    : `Confirm & Import ${preview.summary.actionableCount} Change${
                        preview.summary.actionableCount === 1 ? '' : 's'
                      }`}
                </Button>
              </div>
            </>
          )}

          {step === 'result' && (
            <>
              <div />
              <div className="flex items-center gap-2">
                {!isImporting && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetModal}
                      className="rounded-xl h-10 px-4 text-xs font-bold border-[var(--line)]"
                    >
                      Import Another File
                    </Button>
                    <Button
                      type="button"
                      onClick={() => handleOpenChange(false)}
                      className="rounded-xl h-10 px-5 text-xs font-bold bg-[var(--ink)] hover:bg-[var(--ink)] text-[var(--surface)]"
                    >
                      Done
                    </Button>
                  </>
                )}
              </div>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
