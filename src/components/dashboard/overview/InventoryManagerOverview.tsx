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
import { Badge } from '@/components/ui/badge';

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
        <div className="lg:col-span-2 bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 rounded-xl p-4 sm:p-5 shadow-xs min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-white truncate">
                  Reorder &amp; Stock Watchlist
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                  Parts requiring immediate replenishment or threshold review
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/dashboard/inventory')}
              className="text-xs h-8 shrink-0"
            >
              <span>Manage Inventory</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>

          {combinedWatchlist.length === 0 ? (
            <div className="py-10 text-center bg-emerald-50/40 dark:bg-emerald-950/20 rounded-xl border border-dashed border-emerald-200 dark:border-emerald-800/60">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                All catalog items are sufficiently stocked
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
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
                    className="w-full text-left p-3 rounded-lg border border-gray-100 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/30 hover:bg-gray-100/80 dark:hover:bg-gray-800/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                          {item.name}
                        </span>
                        {item.category && (
                          <Badge variant="outline" className="text-[10px] font-medium">
                            {item.category}
                          </Badge>
                        )}
                      </div>
                      {(item.brand || item.model) && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                          {[item.brand, item.model].filter(Boolean).join(' • ')}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="font-mono text-xs text-gray-600 dark:text-gray-300 tabular-nums">
                        {item.currentStock} / {item.minStockLevel} {item.unit || 'pcs'}
                      </span>
                      <Badge
                        variant={isOut ? 'destructive' : 'secondary'}
                        className="text-[11px] font-semibold"
                      >
                        {isOut ? 'Out of Stock' : 'Low Stock'}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Category Breakdown & Quick Links */}
        <div className="space-y-6 min-w-0">
          <div className="bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 rounded-xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-gray-100 dark:border-gray-800">
              <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-white truncate">
                  Stock by Category
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                  Catalog distribution across part groups
                </p>
              </div>
            </div>

            {categoryBreakdown.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 py-6 text-center">
                No inventory categories recorded yet
              </p>
            ) : (
              <div className="space-y-3">
                {categoryBreakdown.map((cat) => {
                  const share = totalItems > 0 ? Math.round((cat.count / totalItems) * 100) : 0;
                  return (
                    <div key={cat.category} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-gray-800 dark:text-gray-200 truncate">
                          {cat.category}
                        </span>
                        <span className="text-gray-500 dark:text-gray-400 font-mono tabular-nums shrink-0">
                          {cat.count} SKUs • {cat.totalStock.toLocaleString()} units
                        </span>
                      </div>
                      <div className="w-full bg-gray-100 dark:bg-gray-800 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-indigo-600 dark:bg-indigo-500 h-2 rounded-full transition-all duration-500"
                          style={{ width: `${Math.max(share, 5)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 rounded-xl p-4 sm:p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">
              Workspace Controls
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
              Manage spare parts stock levels, reorder points, or your account security preferences.
            </p>
            <div className="flex flex-col gap-2">
              <Button
                size="sm"
                onClick={() => navigate('/dashboard/inventory')}
                className="w-full justify-between bg-indigo-600 hover:bg-indigo-700 text-white"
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
                className="w-full justify-between"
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
