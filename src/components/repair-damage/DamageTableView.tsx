import React from 'react';
import { Eye, Edit3, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DamageRecord, getComponentBadgeColor } from './types';
import { formatDeviceName } from '@/lib/device';
import { cn } from '@/lib/utils';
import { useDashboardSidebar } from '@/context/SidebarContext';

interface Props {
  records: DamageRecord[];
  canEditOrDelete: boolean;
  onViewDetails: (record: DamageRecord) => void;
  onEdit: (record: DamageRecord) => void;
  onDelete: (record: DamageRecord) => void;
}

export const DamageTableView: React.FC<Props> = ({
  records,
  canEditOrDelete,
  onViewDetails,
  onEdit,
  onDelete,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  return (
    <div className="w-full min-w-0 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/70 dark:border-slate-800 shadow-xs overflow-hidden" id="damage-table-container">
      <div className="mts-table-scroll">
        <table className={cn(
          "w-full text-left text-xs border-collapse",
          isCollapsed ? "min-w-[760px] lg:min-w-0" : "min-w-[820px] xl:min-w-0"
        )}>
          <thead>
            <tr className="bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200/70 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Record #</th>
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Staff Member</th>
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Damaged Component</th>
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Device & Repair</th>
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Date & Time</th>
              <th className="py-3.5 px-4 font-black text-right whitespace-nowrap">Est. Cost</th>
              <th className="py-3.5 px-4 font-black text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-200">
            {records.map((rec) => {
              const compBadgeClass = getComponentBadgeColor(rec.damagedComponent);
              const deviceName = formatDeviceName(rec.deviceBrand, rec.deviceModel).fullName || '—';

              return (
                <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                  {/* Record # */}
                  <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                    {rec.recordNumber}
                  </td>

                  {/* Staff Member */}
                  <td className="py-3 px-4">
                    <div className="min-w-0 max-w-[180px]">
                      <div className="font-extrabold text-slate-900 dark:text-white truncate" title={rec.staffName}>
                        {rec.staffName}
                      </div>
                      <div className="text-[10px] text-slate-400 uppercase tracking-wider truncate" title={rec.staffRole?.replace(/_/g, ' ') || 'Staff'}>
                        {rec.staffRole?.replace(/_/g, ' ') || 'Staff'}
                      </div>
                    </div>
                  </td>

                  {/* Damaged Component */}
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge className={cn("text-[10px] font-extrabold px-2.5 py-0.5 rounded-lg border shrink-0", compBadgeClass)}>
                        {rec.damagedComponent}
                      </Badge>
                      {rec.damageType && (
                        <span className="text-[10px] text-slate-400 dark:text-slate-400">({rec.damageType})</span>
                      )}
                    </div>
                  </td>

                  {/* Device & Repair */}
                  <td className="py-3 px-4">
                    <div className="min-w-0 max-w-[200px]">
                      <div className="font-bold text-slate-800 dark:text-slate-200 truncate" title={deviceName}>
                        {deviceName}
                      </div>
                      {rec.repairNumber ? (
                        <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                          #{rec.repairNumber}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400">Unlinked</span>
                      )}
                    </div>
                  </td>

                  {/* Date & Time */}
                  <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                    <div>{rec.damageDate}</div>
                    {rec.damageTime && <div className="text-[10px] text-slate-400">{rec.damageTime}</div>}
                  </td>

                  {/* Est. Cost */}
                  <td className="py-3 px-4 text-right font-extrabold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    {rec.estimatedCost !== null && rec.estimatedCost !== undefined ? (
                      `NPR ${rec.estimatedCost.toLocaleString()}`
                    ) : (
                      <span className="text-slate-400 font-normal">—</span>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onViewDetails(rec)}
                        className="h-8 px-2.5 rounded-xl text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer gap-1"
                        title="View damage record details"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        <span>Details</span>
                      </Button>

                      {canEditOrDelete && (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onEdit(rec)}
                            className="h-8 w-8 p-0 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Edit Record"
                            aria-label="Edit damage record"
                          >
                            <Edit3 className="h-3.5 w-3.5 shrink-0" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onDelete(rec)}
                            className="h-8 w-8 p-0 rounded-xl text-rose-500 dark:text-rose-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="Archive Record"
                            aria-label="Archive damage record"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                          </Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
