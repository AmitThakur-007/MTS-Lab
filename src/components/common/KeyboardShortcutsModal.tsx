import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { HelpCircle, Keyboard, LifeBuoy, Phone, ShieldCheck, ArrowRight } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { formatRoleLabel, isTechnicianRole, normalizeRole } from '@/lib/roles';
import { cn } from '@/lib/utils';

export interface KeyboardShortcutsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function KeyboardShortcutsModal({ open, onOpenChange }: KeyboardShortcutsModalProps) {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'guide' | 'shortcuts'>('guide');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onOpenChange]);

  const role = normalizeRole(user?.role);
  const roleLabel = formatRoleLabel(role);

  const roleGuideItems = useMemo(() => {
    if (isTechnicianRole(role)) {
      return [
        { title: 'Assigned Repairs & Diagnostics', desc: 'Open Repairs to inspect assigned devices, log diagnostic notes, and advance repair stages.', path: '/technician/repairs' },
        { title: 'Repair Transfer Queue', desc: 'Review incoming bench handoffs or send devices to another technician cleanly.', path: '/technician/transfers' },
        { title: 'Attendance & Damage QA', desc: 'Record daily attendance check-in/out and document pre-existing or repair-related damage.', path: '/dashboard/repair-damage' },
      ];
    }
    if (role === 'INVENTORY_MANAGER') {
      return [
        { title: 'Inventory Hub', desc: 'Monitor spare parts availability, reorder low-stock items, and update catalog quantities.', path: '/dashboard/inventory' },
        { title: 'Stock Alerts Overview', desc: 'Track out-of-stock SKUs and parts running low from your Overview workspace.', path: '/dashboard' },
        { title: 'Account & Theme Preferences', desc: 'Manage your profile details, security credentials, and display theme.', path: '/dashboard/settings' },
      ];
    }
    if (role === 'ACCOUNTANT') {
      return [
        { title: 'Revenue & Settlements Hub', desc: 'Verify paid invoices, pending receivables, cash/digital breakdowns, and export statements.', path: '/dashboard/revenue' },
        { title: 'Staff Attendance Logs', desc: 'Review attendance records and shift histories across workshop staff.', path: '/dashboard/attendance' },
        { title: 'Financial Overview', desc: 'Monitor daily, weekly, and monthly turnover trends directly from Overview.', path: '/dashboard' },
      ];
    }
    if (role === 'RECEPTIONIST') {
      return [
        { title: 'New Repair Intake', desc: 'Register walk-in or courier devices, issue service slips, and record advance deposits.', path: '/dashboard/repairs/new' },
        { title: 'Customer Hub & SMS Center', desc: 'Look up client history, dispatch status updates, and manage battery warranties.', path: '/dashboard/customers' },
        { title: 'Courier & Front Desk Dispatch', desc: 'Coordinate incoming and outgoing Nepal courier parcels and device handovers.', path: '/dashboard/courier' },
      ];
    }
    if (role === 'USER') {
      return [
        { title: 'Portal Overview', desc: 'View your active device repair tickets and latest status notifications.', path: '/dashboard' },
        { title: 'Account Settings', desc: 'Update your profile information, password, and light/dark appearance.', path: '/dashboard/settings' },
      ];
    }
    return [
      { title: 'Operations Overview & Charts', desc: 'Monitor live workshop status counts, turnaround trends, and revenue metrics.', path: '/dashboard' },
      { title: 'Repairs & Technician Assignment', desc: 'Manage repair queues, assign bench technicians, and verify quality inspection logs.', path: '/dashboard/repairs' },
      { title: 'Settings & Security', desc: 'Manage workstation sessions, theme preferences, and account security controls.', path: '/dashboard/settings' },
    ];
  }, [role]);

  const shortcuts = [
    { key: 'Cmd/Ctrl + K', description: 'Open Quick Search & Command Center from any page' },
    { key: 'Cmd/Ctrl + [', description: 'Expand or collapse the desktop sidebar navigation' },
    { key: 'Cmd/Ctrl + B', description: 'Toggle compact icon-only sidebar mode' },
    { key: 'Cmd/Ctrl + /', description: 'Open this Help & Keyboard Shortcuts dialog' },
    { key: 'Escape', description: 'Close any open modal, drawer, or search overlay' },
    { key: '↑ / ↓', description: 'Move through Quick Search results' },
    { key: 'Enter', description: 'Open the highlighted Quick Search destination' },
  ];

  const handleGoTo = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg p-0 overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)] text-[var(--text-primary)] mts-popover-shadow">
        <div className="bg-[var(--sidebar-background)] text-[var(--text-primary)] p-5 sm:p-6 border-b border-[var(--border-default)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] dark:text-[var(--accent-light)] shrink-0">
              {activeTab === 'guide' ? <HelpCircle className="w-5 h-5" /> : <Keyboard className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base sm:text-lg font-black tracking-tight text-[var(--text-primary)]">
                Workspace Help &amp; Shortcuts
              </DialogTitle>
              <DialogDescription className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                {roleLabel} workspace guide &amp; quick controls
              </DialogDescription>
            </div>
          </div>
        </div>

        {/* Switcher tabs */}
        <div className="px-4 sm:px-5 pt-3.5 pb-1 flex items-center gap-2 border-b border-[var(--border-default)] bg-[var(--surface-secondary)]">
          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer mb-2',
              activeTab === 'guide'
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
            )}
          >
            Role Quick Guide
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('shortcuts')}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer mb-2',
              activeTab === 'shortcuts'
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
            )}
          >
            Keyboard Shortcuts
          </button>
        </div>

        {activeTab === 'guide' ? (
          <div className="p-4 sm:p-5 space-y-3 max-h-[60vh] overflow-y-auto">
            <div className="space-y-2">
              {roleGuideItems.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => handleGoTo(item.path)}
                  className="w-full text-left p-3 rounded-2xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-default)] transition-colors flex items-center justify-between gap-3 cursor-pointer group"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] dark:group-hover:text-[var(--accent-light)] shrink-0 transition-transform group-hover:translate-x-0.5" />
                </button>
              ))}
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-start gap-2.5">
                <LifeBuoy className="w-4 h-4 text-[var(--accent-primary)] dark:text-[var(--accent-light)] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[var(--text-primary)]">MTS Lab Support Desk</p>
                  <p className="text-[11px] text-[var(--text-secondary)]">New Road, Pakosadak, Kathmandu</p>
                </div>
              </div>
              <div className="flex items-center gap-3 font-semibold text-[var(--text-secondary)] text-[11px]">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-[var(--accent-primary)] dark:text-[var(--accent-light)]" />
                  9869276668
                </span>
                <button
                  type="button"
                  onClick={() => handleGoTo('/dashboard/settings')}
                  className="inline-flex items-center gap-1 text-[var(--accent-primary)] dark:text-[var(--accent-light)] hover:underline font-bold cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Settings
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 sm:p-5 space-y-2 max-h-[60vh] overflow-y-auto">
            {shortcuts.map((sc, i) => (
              <div
                key={i}
                className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-default)] text-xs"
              >
                <span className="text-[var(--text-secondary)] font-medium">
                  {sc.description}
                </span>
                <kbd className="px-2 py-1 rounded-lg bg-[var(--surface-primary)] border border-[var(--border-default)] font-mono text-[11px] font-bold text-[var(--text-primary)] shadow-2xs whitespace-nowrap ml-2">
                  {sc.key}
                </kbd>
              </div>
            ))}
          </div>
        )}

        <div className="p-3 bg-[var(--surface-secondary)] border-t border-[var(--border-default)] text-center text-[11px] text-[var(--text-muted)]">
          Press <kbd className="font-mono font-bold px-1 py-0.5 rounded bg-[var(--surface-primary)] border border-[var(--border-default)] text-[var(--text-secondary)]">ESC</kbd> or <kbd className="font-mono font-bold px-1 py-0.5 rounded bg-[var(--surface-primary)] border border-[var(--border-default)] text-[var(--text-secondary)]">⌘/</kbd> to dismiss.
        </div>
      </DialogContent>
    </Dialog>
  );
}
