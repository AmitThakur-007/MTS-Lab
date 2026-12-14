import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import type { ShopDeviceNavKey } from '@/components/shop/ShopHeader';
import {
  X,
  Home,
  Wrench,
  Store,
  Smartphone,
  TabletSmartphone,
  Cpu,
  Tablet,
  MonitorSmartphone,
  ClipboardCheck,
  Phone,
  ChevronRight,
} from 'lucide-react';

interface ShopMobileDrawerProps {
  open: boolean;
  onClose: () => void;
  activeDeviceFilter?: ShopDeviceNavKey;
  onSelectDeviceFilter?: (device: ShopDeviceNavKey) => void;
}

const DRAWER_LINKS: Array<{
  label: string;
  href?: string;
  deviceKey?: ShopDeviceNavKey;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { label: 'Home', href: '/', icon: Home },
  { label: 'Services', href: '/services', icon: Wrench },
  { label: 'Shop', href: '/shop', icon: Store },
  { label: 'Smartphones', deviceKey: 'smartphones', icon: Smartphone },
  { label: 'iPhones', deviceKey: 'iphones', icon: TabletSmartphone },
  { label: 'Android Phones', deviceKey: 'android', icon: Cpu },
  { label: 'iPads', deviceKey: 'ipads', icon: Tablet },
  { label: 'Tablets', deviceKey: 'tablets', icon: MonitorSmartphone },
  { label: 'Track Repair', href: '/track', icon: ClipboardCheck },
  { label: 'Contact Us', href: '/contact', icon: Phone },
];

export function ShopMobileDrawer({
  open,
  onClose,
  activeDeviceFilter = 'all',
  onSelectDeviceFilter,
}: ShopMobileDrawerProps) {
  const location = useLocation();
  const navigate = useNavigate();

  // Lock background scrolling while open and handle Escape key
  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const handleLinkClick = (item: (typeof DRAWER_LINKS)[number]) => {
    onClose();
    if (item.href) {
      if (item.href === '/shop' && location.pathname === '/shop') {
        onSelectDeviceFilter?.('all');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      navigate(item.href);
      return;
    }
    if (item.deviceKey) {
      if (location.pathname !== '/shop') {
        navigate(`/shop?device=${item.deviceKey}`);
        return;
      }
      onSelectDeviceFilter?.(item.deviceKey);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Shop navigation drawer"
      data-testid="shop-mobile-drawer"
    >
      {/* Backdrop overlay */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
      />

      {/* Right-aligned slide-in drawer */}
      <aside className="fixed inset-y-0 right-0 w-[min(85vw,330px)] bg-white dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
        {/* Drawer Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/images/mts-lab-logo.png"
              alt="MTS LAB"
              className="h-8 w-8 rounded-lg object-contain bg-slate-900/5 dark:bg-white/5 p-0.5 border border-slate-200 dark:border-slate-800"
            />
            <div className="min-w-0">
              <p className="text-sm font-black text-slate-900 dark:text-white truncate">
                MTS LAB
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Navigation Menu
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={onClose}
            className="h-9 w-9 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Exact 10 Navigation Links */}
        <nav aria-label="Mobile shop navigation" className="flex-1 overflow-y-auto p-3 space-y-1">
          {DRAWER_LINKS.map((item) => {
            const Icon = item.icon;
            const isActive = item.deviceKey
              ? location.pathname === '/shop' && activeDeviceFilter === item.deviceKey
              : item.href === '/shop'
              ? location.pathname === '/shop' && activeDeviceFilter === 'all'
              : location.pathname === item.href;

            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleLinkClick(item)}
                className={cn(
                  'w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left text-sm font-semibold transition-colors cursor-pointer',
                  isActive
                    ? 'bg-blue-50 dark:bg-cyan-950/60 text-blue-700 dark:text-cyan-300 border border-blue-200/70 dark:border-cyan-800/60'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 border border-transparent'
                )}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={cn(
                      'w-4 h-4 shrink-0',
                      isActive
                        ? 'text-blue-600 dark:text-cyan-400'
                        : 'text-slate-500 dark:text-slate-400'
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 opacity-40 shrink-0" />
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          Pakosadak, New Road, Kathmandu
        </div>
      </aside>
    </div>
  );
}
