import React from 'react';
import { Eye, Edit3, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DamageRecord, getComponentBadgeColor } from './types';
import { formatDeviceName } from '@/lib/device';
import { cn } from '@/lib/utils';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { Tooltip } from '@/components/ui/tooltip';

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
    <div className="w-full min-w-0 bg-[var(--surface)] rounded-3xl border border-[var(--line)] shadow-xs overflow-hidden" id="damage-table-container">
      <div className="mts-table-scroll">
        <table className={cn(
          "w-full text-left text-xs border-collapse",
          isCollapsed ? "min-w-[760px] lg:min-w-0" : "min-w-[820px] xl:min-w-0"
        )}>
          <thead>
            <tr className="bg-[var(--raised)] border-b border-[var(--line)] text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Record #</th>
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Staff Member</th>
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Damaged Component</th>
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Device & Repair</th>
              <th className="py-3.5 px-4 font-black whitespace-nowrap">Date & Time</th>
              <th className="py-3.5 px-4 font-black text-right whitespace-nowrap">Est. Cost</th>
              <th className="py-3.5 px-4 font-black text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)] font-medium text-[var(--ink-2)]">
            {records.map((rec) => {
              const compBadgeClass = getComponentBadgeColor(rec.damagedComponent);
              const deviceName = formatDeviceName(rec.deviceBrand, rec.deviceModel).fullName || '—';

              return (
                <tr key={rec.id} className="hover:bg-[var(--raised)] transition-colors">
                  {/* Record # */}
                  <td className="py-3 px-4 font-mono font-bold text-[var(--ink)] whitespace-nowrap">
                    {rec.recordNumber}
                  </td>

                  {/* Staff Member */}
                  <td className="py-3 px-4">
                    <div className="min-w-0 max-w-[180px]">
                      <Tooltip content={rec.staffName} side="top" maxWidth={260}>
                        <div className="font-extrabold text-[var(--ink)] truncate">
                          {rec.staffName}
                        </div>
                      </Tooltip>
                      <Tooltip content={rec.staffRole?.replace(/_/g, ' ') || 'Staff'} side="bottom" maxWidth={240}>
                        <div className="text-[10px] text-[var(--ink-3)] uppercase tracking-wider truncate">
                          {rec.staffRole?.replace(/_/g, ' ') || 'Staff'}
                        </div>
                      </Tooltip>
                    </div>
                  </td>

                  {/* Damaged Component */}
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge className={cn("text-[10px] font-extrabold px-2.5 py-0.5 rounded-lg border shrink-0", compBadgeClass)}>
                        {rec.damagedComponent}
                      </Badge>
                      {rec.damageType && (
                        <span className="text-[10px] text-[var(--ink-3)]">({rec.damageType})</span>
                      )}
                    </div>
                  </td>

                  {/* Device & Repair */}
                  <td className="py-3 px-4">
                    <div className="min-w-0 max-w-[200px]">
                      <Tooltip content={deviceName} side="top" maxWidth={280}>
                        <div className="font-bold text-[var(--ink)] truncate">
                          {deviceName}
                        </div>
                      </Tooltip>
                      {rec.repairNumber ? (
                        <span className="font-mono text-[11px] font-bold text-[var(--brand)]">
                          #{rec.repairNumber}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[var(--ink-3)]">Unlinked</span>
                      )}
                    </div>
                  </td>

                  {/* Date & Time */}
                  <td className="py-3 px-4 whitespace-nowrap text-[var(--ink-2)]">
                    <div>{rec.damageDate}</div>
                    {rec.damageTime && <div className="text-[10px] text-[var(--ink-3)]">{rec.damageTime}</div>}
                  </td>

                  {/* Est. Cost */}
                  <td className="py-3 px-4 text-right font-extrabold text-[var(--ok)] whitespace-nowrap">
                    {rec.estimatedCost !== null && rec.estimatedCost !== undefined ? (
                      `NPR ${rec.estimatedCost.toLocaleString()}`
                    ) : (
                      <span className="text-[var(--ink-3)] font-normal">—</span>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      <Tooltip content="View damage record details" side="top">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onViewDetails(rec)}
                          className="h-8 px-2.5 rounded-xl text-xs font-bold text-[var(--brand)] hover:bg-[var(--brand-soft)] cursor-pointer gap-1"
                        >
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                          <span>Details</span>
                        </Button>
                      </Tooltip>

                      {canEditOrDelete && (
                        <>
                          <Tooltip content="Edit Record" side="top">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => onEdit(rec)}
                              className="h-8 w-8 p-0 rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] cursor-pointer"
                              aria-label="Edit damage record"
                            >
                              <Edit3 className="h-3.5 w-3.5 shrink-0" />
                            </Button>
                          </Tooltip>
                          <Tooltip content="Archive Record" side="top">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => onDelete(rec)}
                              className="h-8 w-8 p-0 rounded-xl text-[var(--bad)] hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer"
                              aria-label="Archive damage record"
                            >
                              <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            </Button>
                          </Tooltip>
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
