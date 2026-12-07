import React, { useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription, 
  DialogFooter 
} from '@/components/ui/dialog';
import { DamageRecord, STANDARD_COMPONENTS, DAMAGE_TYPES } from './types';
import { api } from '@/services/api';
import { toast } from 'sonner';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  record: DamageRecord | null;
}

export const EditDamageDialog: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  record,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [editFormData, setEditFormData] = useState({
    damagedComponent: 'Display Panel',
    damageType: 'CRACKED',
    damageDescription: '',
    damageDate: '',
    damageTime: '',
    quantity: 1,
    estimatedCost: '',
    notes: '',
    status: 'ACTIVE',
    auditReason: '',
  });

  useEffect(() => {
    if (record) {
      setEditFormData({
        damagedComponent: record.damagedComponent || 'Display Panel',
        damageType: record.damageType || 'CRACKED',
        damageDescription: record.damageDescription || '',
        damageDate: record.damageDate || '',
        damageTime: record.damageTime || '',
        quantity: record.quantity || 1,
        estimatedCost: record.estimatedCost !== null && record.estimatedCost !== undefined ? String(record.estimatedCost) : '',
        notes: record.notes || '',
        status: record.status || 'ACTIVE',
        auditReason: '',
      });
    }
  }, [record]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record) return;
    if (!editFormData.damageDescription.trim()) {
      toast.error('Description cannot be empty.');
      return;
    }
    if (!editFormData.auditReason.trim()) {
      toast.error('Please provide an audit change reason.');
      return;
    }

    setSubmitting(true);
    try {
      await api.patch(`/repair-damage/${record.id}`, {
        ...editFormData,
        quantity: Number(editFormData.quantity) || 1,
        estimatedCost: editFormData.estimatedCost ? parseFloat(editFormData.estimatedCost) : null,
      });
      toast.success('Damage record updated with audit log.');
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('[UPDATE DAMAGE ERROR]', err);
      toast.error(err?.message || 'Failed to update damage record.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent 
        id="edit-damage-dialog"
        className="mts-modal-surface w-[calc(100vw-1rem)] sm:w-full max-w-xl rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden bg-white dark:bg-slate-900 max-h-[90dvh] flex flex-col"
      >
        <DialogHeader className="p-4 sm:p-6 pr-10 pb-4 bg-slate-900 text-white shrink-0 text-left">
          <DialogTitle className="text-base sm:text-xl font-black text-white whitespace-normal break-words leading-snug">
            Edit Repair-Related Damage Record
          </DialogTitle>
          <DialogDescription className="font-medium text-slate-400 text-xs mt-0.5 whitespace-normal break-words leading-relaxed">
            Modify record parameters with mandatory audit tracking
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-4 sm:p-6 space-y-4 overflow-y-auto overscroll-contain flex-1 min-h-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Damaged Component</Label>
                <Select value={editFormData.damagedComponent} onValueChange={v => setEditFormData({ ...editFormData, damagedComponent: v })}>
                  <SelectTrigger className="mts-input-surface h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold dark:text-white">
                    <SelectValue placeholder="Component" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl max-h-56">
                    {STANDARD_COMPONENTS.map(c => (
                      <SelectItem key={c} value={c} className="text-xs font-bold">{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Damage Classification</Label>
                <Select value={editFormData.damageType} onValueChange={v => setEditFormData({ ...editFormData, damageType: v })}>
                  <SelectTrigger className="mts-input-surface h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold dark:text-white">
                    <SelectValue placeholder="Type" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {DAMAGE_TYPES.map(t => (
                      <SelectItem key={t.value} value={t.value} className="text-xs font-medium">{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Damage Description *</Label>
              <Textarea 
                rows={3}
                value={editFormData.damageDescription}
                onChange={e => setEditFormData({ ...editFormData, damageDescription: e.target.value })}
                className="mts-input-surface rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-xs font-medium resize-none dark:text-white"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Date</Label>
                <Input 
                  type="date"
                  value={editFormData.damageDate}
                  onChange={e => setEditFormData({ ...editFormData, damageDate: e.target.value })}
                  className="mts-input-surface h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium dark:text-white"
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Time</Label>
                <Input 
                  type="time"
                  value={editFormData.damageTime}
                  onChange={e => setEditFormData({ ...editFormData, damageTime: e.target.value })}
                  className="mts-input-surface h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Est. Cost (NPR)</Label>
                <Input 
                  type="number"
                  value={editFormData.estimatedCost}
                  onChange={e => setEditFormData({ ...editFormData, estimatedCost: e.target.value })}
                  className="mts-input-surface h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium dark:text-white"
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Status</Label>
                <Select value={editFormData.status} onValueChange={v => setEditFormData({ ...editFormData, status: v })}>
                  <SelectTrigger className="mts-input-surface h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold dark:text-white">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="ACTIVE" className="text-xs font-bold">ACTIVE</SelectItem>
                    <SelectItem value="RESOLVED" className="text-xs font-bold">RESOLVED</SelectItem>
                    <SelectItem value="REPLACED" className="text-xs font-bold">REPLACED</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Audit Change Reason *</Label>
              <Input 
                placeholder="Reason for modifying this damage record (mandatory audit note)..."
                value={editFormData.auditReason}
                onChange={e => setEditFormData({ ...editFormData, auditReason: e.target.value })}
                className="mts-input-surface h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium dark:text-white"
                required
              />
            </div>
          </div>

          <DialogFooter className="mts-surface-secondary p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              className="mts-btn-secondary rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer min-h-[44px] sm:min-h-0 h-10 px-4 w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button 
              type="submit" 
              className="mts-btn-primary rounded-xl min-h-[44px] sm:min-h-0 h-10 px-5 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-xs shadow-md cursor-pointer w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save Changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
