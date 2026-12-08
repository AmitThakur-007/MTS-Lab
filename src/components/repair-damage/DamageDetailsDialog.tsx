import React from 'react';
import { FileWarning, History, Edit3, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogFooter 
} from '@/components/ui/dialog';
import { DamageRecord, getComponentBadgeColor } from './types';
import { formatDeviceName } from '@/lib/device';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { Tooltip } from '@/components/ui/tooltip';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  record: DamageRecord | null;
  loading: boolean;
  canEditOrDelete: boolean;
  onEdit: (record: DamageRecord) => void;
}

export const DamageDetailsDialog: React.FC<Props> = ({
  isOpen,
  onClose,
  record,
  loading,
  canEditOrDelete,
  onEdit,
}) => {
  if (!record && !loading) return null;

  const compBadgeClass = record ? getComponentBadgeColor(record.damagedComponent) : '';
  const deviceName = record ? formatDeviceName(record.deviceBrand, record.deviceModel).fullName || '—' : '—';

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent 
        id="damage-details-dialog"
        className="mts-modal-surface w-[calc(100vw-1rem)] sm:w-full max-w-xl rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden bg-white dark:bg-slate-900 max-h-[90dvh] flex flex-col"
      >
        <DialogHeader className="p-4 sm:p-6 pr-10 pb-4 bg-slate-900 text-white shrink-0">
          <div className="flex flex-wrap items-start sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-rose-600/30 border border-rose-400/30 text-rose-400 flex items-center justify-center font-bold shrink-0">
                <FileWarning className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 text-left">
                <DialogTitle className="text-base sm:text-xl font-black text-white whitespace-normal break-words leading-snug">
                  Repair Damage Record Details
                </DialogTitle>
                <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">{record?.recordNumber}</p>
              </div>
            </div>

            {record?.status && (
              <Badge className="bg-emerald-600 text-white text-[10px] font-black border-transparent shrink-0">
                {record.status}
              </Badge>
            )}
          </div>
        </DialogHeader>

        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto overscroll-contain flex-1 min-h-0">
          {loading ? (
            <div className="py-12 text-center flex flex-col items-center justify-center gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Loading record details and audit history...</p>
            </div>
          ) : record ? (
            <>
              {/* Staff & Incident Core */}
              <div className="mts-surface-secondary grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/60 dark:border-slate-800 text-xs">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Responsible Staff</span>
                  <Tooltip content={record.staffName} side="top" maxWidth={280}>
                    <span className="font-extrabold text-slate-900 dark:text-white text-sm truncate block">
                      {record.staffName}
                    </span>
                  </Tooltip>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                    ({record.staffRole?.replace(/_/g, ' ') || 'Staff'})
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Damaged Component</span>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                    <Badge className={cn("text-[10px] font-extrabold px-2.5 py-0.5 rounded-lg border", compBadgeClass)}>
                      {record.damagedComponent}
                    </Badge>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">{record.damageType || 'Accidental'}</span>
                  </div>
                </div>
              </div>

              {/* Device & Repair Details */}
              <div className="space-y-1.5 text-xs">
                <h4 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider">Device & Repair Context</h4>
                <div className="mts-surface-card grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-white dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 font-bold block">Device Model</span>
                    <Tooltip content={deviceName} side="top" maxWidth={280}>
                      <span className="font-bold text-slate-900 dark:text-white truncate block">
                        {deviceName}
                      </span>
                    </Tooltip>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 font-bold block">Repair Job #</span>
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 truncate block">
                      {record.repairNumber ? `#${record.repairNumber}` : 'Unlinked'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 font-bold block">Estimated Cost</span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400 truncate block">
                      {record.estimatedCost !== null && record.estimatedCost !== undefined 
                        ? `NPR ${record.estimatedCost.toLocaleString()}` 
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1.5 text-xs">
                <h4 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider">Incident Description</h4>
                <div className="mts-surface-secondary p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-medium leading-relaxed break-words">
                  {record.damageDescription}
                </div>
              </div>

              {/* Date, Recorded By & Notes */}
              <div className="mts-surface-secondary grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/60 dark:border-slate-800">
                <div className="min-w-0">
                  <span className="text-[10px] text-slate-400 font-bold block">Date & Time</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 truncate block">
                    {record.damageDate} {record.damageTime ? `• ${record.damageTime}` : ''}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-slate-400 font-bold block">Recorded By</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 truncate block">
                    {record.recordedByName || 'System'} ({record.recordedByRole?.replace(/_/g, ' ') || 'MANAGER'})
                  </span>
                </div>
              </div>

              {record.notes && (
                <div className="space-y-1 text-xs">
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Internal Notes</span>
                  <p className="mts-surface-secondary text-slate-600 dark:text-slate-300 italic bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200/50 dark:border-slate-800 break-words">
                    "{record.notes}"
                  </p>
                </div>
              )}

              {/* Audit Trail */}
              {record.audits && record.audits.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5" />
                    <span>Traceable Audit History ({record.audits.length})</span>
                  </h4>
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {record.audits.map((log: any) => (
                      <div key={log.id} className="mts-surface-secondary p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/60 dark:border-slate-800 text-[11px] space-y-0.5">
                        <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200 gap-2">
                          <span className="truncate">{log.action}</span>
                          <span className="text-[10px] text-slate-400 font-normal shrink-0">
                            {format(new Date(log.createdAt), 'dd MMM yyyy, HH:mm')}
                          </span>
                        </div>
                        <p className="text-slate-500 dark:text-slate-400 break-words">
                          By <b className="text-slate-700 dark:text-slate-300">{log.performedByName}</b> ({log.performedByRole?.replace(/_/g, ' ')}) • {log.reason || 'No remarks'}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>

        <DialogFooter className="mts-surface-secondary p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="mts-btn-secondary rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 dark:bg-slate-800 dark:border-slate-700 cursor-pointer min-h-[44px] sm:min-h-0 h-10 px-4 w-full sm:w-auto"
          >
            Close
          </Button>

          {canEditOrDelete && record && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onClose();
                onEdit(record);
              }}
              className="mts-btn-secondary rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 dark:bg-slate-800 dark:border-slate-700 cursor-pointer gap-1.5 min-h-[44px] sm:min-h-0 h-10 px-4 w-full sm:w-auto"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Edit Record</span>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
