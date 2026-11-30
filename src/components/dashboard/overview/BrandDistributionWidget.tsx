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
  'bg-indigo-600 dark:bg-indigo-500',
  'bg-blue-600 dark:bg-blue-500',
  'bg-teal-600 dark:bg-teal-500',
  'bg-purple-600 dark:bg-purple-500',
  'bg-amber-600 dark:bg-amber-500',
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
      className="bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 rounded-xl p-4 sm:p-5 shadow-xs flex flex-col justify-between min-w-0"
    >
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-white truncate">
              Device Brand Distribution
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
              {clickable ? 'Click any brand to inspect matching repairs' : 'Top repair intake categories'}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-3 pt-1">
        {brands.length === 0 ? (
          <p className="text-xs text-gray-500 dark:text-gray-400 py-8 text-center">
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
                className={`w-full text-left space-y-1.5 rounded-lg p-1.5 -mx-1.5 transition-colors ${
                  clickable ? 'hover:bg-gray-50 dark:hover:bg-gray-800/60 cursor-pointer' : 'cursor-default'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="font-medium text-gray-800 dark:text-gray-200 flex items-center gap-2 truncate">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${barClass}`} />
                    <span className="truncate">{item.brand}</span>
                  </span>
                  <span className="text-gray-600 dark:text-gray-300 font-mono text-xs tabular-nums shrink-0">
                    {item.count.toLocaleString()} ({percentage}%)
                  </span>
                </div>
                <div className="w-full bg-gray-100 dark:bg-gray-800 h-2 rounded-full overflow-hidden">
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
