import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Smartphone } from 'lucide-react';
import { TopBrand } from './types';

interface BrandDistributionWidgetProps {
  brands: TopBrand[];
  totalRepairs: number;
  clickable?: boolean;
}

const BRAND_BAR_COLORS = [
  'bg-[var(--accent-primary)]',
  'bg-indigo-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-blue-500',
];

export const BrandDistributionWidget: React.FC<BrandDistributionWidgetProps> = ({
  brands,
  totalRepairs,
  clickable = true,
}) => {
  const navigate = useNavigate();

  return (
    <div
      id="brand-distribution-widget"
      className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card flex flex-col justify-between min-w-0"
    >
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate tracking-tight">
              Device Brand Distribution
            </h2>
            <p className="text-xs text-[var(--text-muted)] truncate">
              {clickable ? 'Click any brand to inspect matching repairs' : 'Top repair intake categories'}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-3 pt-1">
        {brands.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-8 text-center">
            No brand repair records yet
          </p>
        ) : (
          brands.map((item, idx) => {
            const percentage = totalRepairs > 0 ? Math.round((item.count / totalRepairs) * 100) : 0;
            const barClass = BRAND_BAR_COLORS[idx % BRAND_BAR_COLORS.length];

            return (
              <button
                key={item.brand}
                type="button"
                disabled={!clickable}
                onClick={() => {
                  if (clickable) {
                    navigate(`/dashboard/repairs?search=${encodeURIComponent(item.brand)}`);
                  }
                }}
                className={`w-full text-left space-y-1.5 rounded-xl p-2 -mx-2 transition-colors ${
                  clickable ? 'hover:bg-[var(--surface-hover)] cursor-pointer' : 'cursor-default'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="font-semibold text-[var(--text-primary)] flex items-center gap-2 truncate">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${barClass}`} />
                    <span className="truncate">{item.brand}</span>
                  </span>
                  <span className="text-[var(--text-secondary)] font-mono text-xs tabular-nums shrink-0">
                    {item.count.toLocaleString()} ({percentage}%)
                  </span>
                </div>
                <div className="w-full bg-[var(--surface-secondary)] border border-[var(--border-subtle)] h-2 rounded-full overflow-hidden">
                  <div
                    className={`${barClass} h-2 rounded-full transition-all duration-500`}
                    style={{ width: `${Math.max(percentage, 4)}%` }}
                  />
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
