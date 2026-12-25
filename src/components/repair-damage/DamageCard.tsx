import React from 'react';
import { Clock, Eye, Edit3, Trash2, Smartphone, Hash, DollarSign } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DamageRecord, getComponentBadgeColor } from './types';
import { formatDeviceName } from '@/lib/device';
import { cn } from '@/lib/utils';
import { Tooltip } from '@/components/ui/tooltip';

interface Props {
  record: DamageRecord;
  canEditOrDelete: boolean;
  onViewDetails: (record: DamageRecord) => void;
  onEdit: (record: DamageRecord) => void;
  onDelete: (record: DamageRecord) => void;
}

export const DamageCard: React.FC<Props> = ({
  record,
  canEditOrDelete,
  onViewDetails,
  onEdit,
  onDelete,
}) => {
  const compBadgeClass = getComponentBadgeColor(record.damagedComponent);
  const deviceName = formatDeviceName(record.deviceBrand, record.deviceModel).fullName || 'Unspecified Device';

  return (
    <div 
      className="mts-surface-card bg-[var(--surface)] rounded-3xl border border-[var(--line)] p-4 sm:p-5 hover:border-[var(--line-strong)] hover:shadow-lg transition-all flex flex-col justify-between min-w-0 overflow-hidden group shadow-2xs space-y-3.5"
      id={`damage-card-${record.id}`}
    >
      {/* Top Bar: Record #, Date & Component Badge */}
      <div className="flex items-start justify-between gap-2 min-w-0 pb-3 border-b border-[var(--line)]">
        <div className="min-w-0 flex-1">
          <span className="text-[11px] font-black tracking-wider text-[var(--ink)] uppercase block font-mono truncate">
            {record.recordNumber}
          </span>
          <span className="text-[10px] font-semibold text-[var(--ink-3)] flex items-center gap-1 mt-0.5 truncate">
            <Clock className="h-3 w-3 text-[var(--ink-3)] shrink-0" />
            <span className="truncate">{record.damageDate} {record.damageTime ? `• ${record.damageTime}` : ''}</span>
          </span>
        </div>
        
        <Badge className={cn("text-[10px] font-extrabold px-2.5 py-0.5 rounded-lg shrink-0 border truncate max-w-[140px]", compBadgeClass)}>
          {record.damagedComponent}
        </Badge>
      </div>

      {/* Middle Content: Staff Info & Device Box */}
      <div className="space-y-2.5 min-w-0">
        {/* Staff Person */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[var(--raised)] border border-[var(--line)] flex items-center justify-center text-[var(--ink-2)] font-bold text-xs shrink-0">
            {record.staffName ? record.staffName[0].toUpperCase() : 'S'}
          </div>
          <div className="min-w-0 flex-1">
            <Tooltip content={record.staffName} side="top" maxWidth={260}>
              <p className="text-xs sm:text-sm font-extrabold text-[var(--ink)] truncate">
                {record.staffName}
              </p>
            </Tooltip>
            <p className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider truncate">
              {record.staffRole?.replace(/_/g, ' ') || 'Staff Member'}
            </p>
          </div>
        </div>

        {/* Device & Repair Reference Box */}
        <div className="mts-surface-secondary p-2.5 bg-[var(--raised)] rounded-2xl border border-[var(--line)] space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-xs min-w-0 gap-2">
            <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider shrink-0 flex items-center gap-1">
              <Smartphone className="h-3 w-3 text-[var(--ink-3)] shrink-0" />
              <span>Device</span>
            </span>
            <Tooltip content={deviceName} side="top" maxWidth={260}>
              <span className="font-bold text-[var(--ink)] truncate text-right">
                {deviceName}
              </span>
            </Tooltip>
          </div>
          
          {record.repairNumber && (
            <div className="flex items-center justify-between text-xs min-w-0 gap-2">
              <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider shrink-0 flex items-center gap-1">
                <Hash className="h-3 w-3 text-[var(--ink-3)] shrink-0" />
                <span>Repair</span>
              </span>
              <span className="font-mono font-bold text-[var(--brand)] truncate text-right">
                #{record.repairNumber}
              </span>
            </div>
          )}

          {record.estimatedCost !== null && record.estimatedCost !== undefined && (
            <div className="flex items-center justify-between text-xs min-w-0 gap-2">
              <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider shrink-0 flex items-center gap-1">
                <DollarSign className="h-3 w-3 text-[var(--ink-3)] shrink-0" />
                <span>Est. Cost</span>
              </span>
              <span className="font-extrabold text-[var(--ok)] truncate text-right">
                NPR {record.estimatedCost.toLocaleString()}
              </span>
            </div>
          )}
        </div>

        {/* Incident Summary text */}
        <Tooltip content={record.damageDescription} side="top" maxWidth={320}>
          <p className="text-xs text-[var(--ink-2)] font-medium line-clamp-2 leading-relaxed break-words">
            {record.damageDescription}
          </p>
        </Tooltip>
      </div>

      {/* Bottom Actions Bar */}
      <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--line)] shrink-0 min-w-0">
        <div className="min-w-0 flex-1 text-[10px] text-[var(--ink-3)] truncate">
          <span className="truncate block">By: <b className="text-[var(--ink-2)] font-bold">{record.recordedByName || 'Manager'}</b></span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onViewDetails(record)}
            className="h-8 px-2.5 rounded-xl text-xs font-bold text-[var(--brand)] hover:bg-[var(--brand-soft)] hover:text-[var(--brand)] cursor-pointer gap-1"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Details</span>
          </Button>

          {canEditOrDelete && (
            <>
              <Tooltip content="Edit Record" side="top">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onEdit(record)}
                  className="h-8 w-8 p-0 rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] cursor-pointer"
                  aria-label="Edit Record"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </Button>
              </Tooltip>
              <Tooltip content="Archive Record" side="top">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onDelete(record)}
                  className="h-8 w-8 p-0 rounded-xl text-[var(--bad)] hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer"
                  aria-label="Archive Record"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </Tooltip>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
