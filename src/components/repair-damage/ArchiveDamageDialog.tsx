import React, { useState } from 'react';
import { Trash2, Loader2 } from 'lucide-react';
import { 
  AlertDialog, 
  AlertDialogAction, 
  AlertDialogCancel, 
  AlertDialogContent, 
  AlertDialogDescription, 
  AlertDialogFooter, 
  AlertDialogHeader, 
  AlertDialogTitle 
} from '@/components/ui/alert-dialog';
import { DamageRecord } from './types';
import { api } from '@/services/api';
import { toast } from 'sonner';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  record: DamageRecord | null;
}

export const ArchiveDamageDialog: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  record,
}) => {
  const [submitting, setSubmitting] = useState(false);

  const handleDeleteDamage = async () => {
    if (!record) return;
    setSubmitting(true);
    try {
      await api.delete(`/repair-damage/${record.id}`);
      toast.success('Damage record safely archived.');
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('[DELETE DAMAGE ERROR]', err);
      toast.error(err?.message || 'Failed to archive damage record.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={onClose}>
      <AlertDialogContent 
        id="archive-damage-dialog"
        className="mts-modal-surface w-[calc(100vw-1rem)] sm:w-full max-w-md rounded-3xl p-5 sm:p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] space-y-4 max-h-[90dvh] overflow-y-auto"
      >
        <AlertDialogHeader>
          <div className="w-11 h-11 rounded-2xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 flex items-center justify-center text-[var(--bad)] shadow-2xs shrink-0">
            <Trash2 className="h-5 w-5" />
          </div>
          <AlertDialogTitle className="text-lg font-bold text-[var(--ink)]">
            Archive Damage Record?
          </AlertDialogTitle>
          <AlertDialogDescription className="text-xs text-[var(--ink-2)] leading-relaxed">
            This record (<span className="font-mono font-bold text-[var(--ink)]">{record?.recordNumber}</span>) will be safely removed from active views and archived with an immutable audit log.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2">
          <AlertDialogCancel 
            onClick={onClose}
            className="mts-btn-secondary rounded-xl text-xs font-bold text-[var(--ink-2)] border-[var(--line)] cursor-pointer min-h-[44px] sm:min-h-0 h-10 px-4 w-full sm:w-auto"
          >
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={submitting}
            onClick={handleDeleteDamage}
            className="rounded-xl text-xs font-bold min-h-[44px] sm:min-h-0 h-10 px-5 bg-rose-600 hover:bg-rose-700 text-white shadow-md cursor-pointer w-full sm:w-auto"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
            Confirm Archival
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
