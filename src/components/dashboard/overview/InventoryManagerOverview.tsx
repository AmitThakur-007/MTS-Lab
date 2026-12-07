import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Package,
  Boxes,
  AlertTriangle,
  XCircle,
  ArrowRight,
  Layers,
  Settings,
  CheckCircle2,
} from 'lucide-react';
import { OverviewData } from './types';
import { OverviewStatCard } from './OverviewStatCard';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/common/StatusBadge';

interface InventoryManagerOverviewProps {
  data: OverviewData;
}

export const InventoryManagerOverview: React.FC<InventoryManagerOverviewProps> = ({ data }) => {
  const navigate = useNavigate();
  const inv = data.inventorySummary;
  const totalItems = inv?.totalItems || 0;
  const totalStockUnits = inv?.totalStockUnits ?? 0;
  const lowStockCount = inv?.lowStockCount || 0;
  const outOfStockCount = inv?.outOfStockCount || 0;
  const categoryBreakdown = inv?.categoryBreakdown || [];

  // Combine out-of-stock items and low-stock items without duplicates for reorder watchlist
  const combinedWatchlist = React.useMemo(() => {
    const seen = new Set<string>();
    const list = [...(inv?.outOfStockItems || []), ...(inv?.lowStockItems || [])];
    return list.filter((item) => {
      if (!item?.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [inv?.outOfStockItems, inv?.lowStockItems]);

  return (
    <div className="space-y-6 min-w-0" id="inventory-manager-overview-layout">
      {/* 1. Inventory KPI Cards (Strictly scoped to Inventory Hub data) */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <OverviewStatCard
          id="inv-stat-total-skus"
          title="Total Catalog SKUs"
          value={totalItems.toLocaleString()}
          subtitle="Active spare parts & components"
          icon={Package}
          colorScheme="indigo"
          onClick={() => navigate('/dashboard/inventory')}
        />

        <OverviewStatCard
          id="inv-stat-stock-units"
          title="Total Stock Units"
          value={totalStockUnits.toLocaleString()}
          subtitle="Available physical stock count"
          icon={Boxes}
          colorScheme="teal"
          onClick={() => navigate('/dashboard/inventory')}
        />

        <OverviewStatCard
          id="inv-stat-low-stock"
          title="Low Stock Alerts"
          value={lowStockCount.toLocaleString()}
          subtitle="At or below reorder threshold"
          icon={AlertTriangle}
          colorScheme={lowStockCount > 0 ? 'amber' : 'emerald'}
          badgeText={lowStockCount > 0 ? 'Reorder Soon' : 'Healthy'}
          badgeVariant={lowStockCount > 0 ? 'secondary' : 'outline'}
          onClick={() => navigate('/dashboard/inventory')}
        />

        <OverviewStatCard
          id="inv-stat-out-of-stock"
          title="Out of Stock Parts"
          value={outOfStockCount.toLocaleString()}
          subtitle="Zero remaining bench inventory"
          icon={XCircle}
          colorScheme={outOfStockCount > 0 ? 'rose' : 'gray'}
          badgeText={outOfStockCount > 0 ? 'Urgent Restock' : undefined}
          badgeVariant="destructive"
          onClick={() => navigate('/dashboard/inventory')}
        />
      </div>

      {/* 2. Reorder Watchlist & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Reorder Watchlist */}
        <div className="lg:col-span-2 bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate tracking-tight">
                  Reorder &amp; Stock Watchlist
                </h2>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  Parts requiring immediate replenishment or threshold review
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/dashboard/inventory')}
              className="text-xs h-8 rounded-xl shrink-0"
            >
              <span>Manage Inventory</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>

          {combinedWatchlist.length === 0 ? (
            <div className="py-10 text-center bg-[var(--status-success-bg)] rounded-xl border border-dashed border-[var(--status-success-border)]">
              <CheckCircle2 className="w-7 h-7 text-[var(--status-success)] mx-auto mb-2" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                All catalog items are sufficiently stocked
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                No low-stock or out-of-stock spare parts detected right now.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {combinedWatchlist.slice(0, 10).map((item) => {
                const isOut = item.currentStock <= 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate('/dashboard/inventory')}
                    className="w-full text-left p-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] hover:border-[var(--accent-border)] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {item.name}
                        </span>
                        {item.category && (
                          <StatusBadge tone="neutral" showIcon={false} label={item.category} />
                        )}
                      </div>
                      {(item.brand || item.model) && (
                        <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                          {[item.brand, item.model].filter(Boolean).join(' • ')}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                        {item.currentStock} / {item.minStockLevel} {item.unit || 'pcs'}
                      </span>
                      <StatusBadge
                        tone={isOut ? 'danger' : 'warning'}
                        showIcon={false}
                        label={isOut ? 'Out of Stock' : 'Low Stock'}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Category Breakdown & Quick Links */}
        <div className="space-y-6 min-w-0">
          <div className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card">
            <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-[var(--border-subtle)]">
              <div className="p-2 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate tracking-tight">
                  Stock by Category
                </h2>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  Catalog distribution across part groups
                </p>
              </div>
            </div>

            {categoryBreakdown.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                No inventory categories recorded yet
              </p>
            ) : (
              <div className="space-y-3">
                {categoryBreakdown.map((cat) => {
                  const share = totalItems > 0 ? Math.round((cat.count / totalItems) * 100) : 0;
                  return (
                    <div key={cat.category} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {cat.category}
                        </span>
                        <span className="text-[var(--text-muted)] font-mono tabular-nums shrink-0">
                          {cat.count} SKUs • {cat.totalStock.toLocaleString()} units
                        </span>
                      </div>
                      <div className="w-full bg-[var(--surface-secondary)] border border-[var(--border-subtle)] h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-[var(--accent-primary)] h-2 rounded-full transition-all duration-500"
                          style={{ width: `${Math.max(share, 5)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card">
            <h3 className="text-sm font-bold text-[var(--text-primary)] mb-1">
              Workspace Controls
            </h3>
            <p className="text-xs text-[var(--text-muted)] mb-4">
              Manage spare parts stock levels, reorder points, or your account security preferences.
            </p>
            <div className="flex flex-col gap-2">
              <Button
                size="sm"
                variant="accent"
                onClick={() => navigate('/dashboard/inventory')}
                className="w-full justify-between rounded-xl"
              >
                <span className="flex items-center gap-2">
                  <Package className="w-4 h-4" />
                  Open Inventory Hub
                </span>
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate('/dashboard/settings')}
                className="w-full justify-between rounded-xl"
              >
                <span className="flex items-center gap-2">
                  <Settings className="w-4 h-4" />
                  Account &amp; Security Settings
                </span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
