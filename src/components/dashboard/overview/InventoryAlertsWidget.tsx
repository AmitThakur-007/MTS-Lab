import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { InventorySummary } from './types';

interface InventoryAlertsWidgetProps {
  summary: InventorySummary;
}

export const InventoryAlertsWidget: React.FC<InventoryAlertsWidgetProps> = ({ summary }) => {
  const navigate = useNavigate();
  const lowStock = summary.lowStockItems || [];

  return (
    <div id="inventory-alerts-widget" className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card min-w-0">
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight truncate">
              Inventory &amp; Spare Parts Alert
            </h2>
            <p className="text-xs text-[var(--text-muted)] truncate">
              Low-stock replacement parts needing replenishment
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/dashboard/inventory')}
          className="text-xs font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-light)] hover:bg-[var(--accent-subtle)] h-8 px-2.5 rounded-xl shrink-0"
        >
          <span>Inventory Hub</span>
          <ArrowRight className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>

      {lowStock.length === 0 ? (
        <div className="py-6 text-center bg-[var(--surface-secondary)] rounded-xl border border-dashed border-[var(--border-default)]">
          <CheckCircle2 className="w-7 h-7 mx-auto text-[var(--status-success)] mb-1.5 opacity-90" />
          <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">All parts adequately stocked</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Total of {summary.totalItems} catalog items active in lab.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {lowStock.map((item) => (
            <div
              key={item.id}
              onClick={() => navigate('/dashboard/inventory')}
              className="p-2.5 sm:p-3 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="font-semibold text-xs sm:text-sm text-[var(--text-primary)] truncate">
                  {item.name}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {item.brand} {item.model ? `— ${item.model}` : ''} • {item.category || 'Spare Parts'}
                </div>
              </div>

              <div className="text-right shrink-0">
                <StatusBadge
                  tone="danger"
                  showIcon={false}
                  label={`${item.currentStock} ${item.unit || 'pcs'} left`}
                />
                <div className="text-[10px] text-[var(--text-muted)] mt-1 font-mono tabular-nums">
                  Min: {item.minStockLevel}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
