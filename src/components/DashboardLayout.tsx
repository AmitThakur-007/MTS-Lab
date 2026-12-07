import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import BrandLogo from '@/components/BrandLogo';
import { 
  LayoutDashboard, 
  Users, 
  PlusCircle, 
  Settings, 
  LogOut, 
  Bell, 
  Menu, 
  X, 
  ClipboardList, 
  Package, 
  HelpCircle, 
  BarChart3, 
  Plus, 
  ShieldAlert, 
  ShieldCheck, 
  Tag, 
  Layers, 
  CheckCheck, 
  BatteryCharging, 
  Briefcase, 
  UserCheck, 
  Truck, 
  FileWarning,
  Wrench,
  ChevronDown,
  CircleCheck,
  ChevronRight,
  Sun,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Laptop,
  Check,
  Smartphone,
  MessageSquare,
  UserCog,
  ArrowLeftRight,
  Search
} from 'lucide-react';
import { CommandPalette } from '@/components/common/CommandPalette';
import { KeyboardShortcutsModal } from '@/components/common/KeyboardShortcutsModal';
import { RoleTierBadge } from '@/components/common/RoleTierBadge';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { FestivalDecorations } from '@/components/theme/FestivalDecorations';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuLabel, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger,
  DropdownMenuGroup
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { api } from '@/services/api';
import { format } from 'date-fns';
import { NavCountBadge } from '@/components/common/NavCountBadge';
import { useNavigationBadges, resolveBadgeCountForNavItem } from '@/hooks/useNavigationBadges';
import { useAppTheme } from '@/context/ThemeContext';
import { SidebarProvider, useDashboardSidebar } from '@/context/SidebarContext';
import {
  normalizeRole,
  isTechnicianRole as checkTechnicianRole,
  isLeadTechnicianRole,
  isSuperAdminRole,
  hasAnyRole,
  formatRoleLabel,
} from '@/lib/roles';
import {
  resolveDashboardRouteMeta,
  isDashboardNavItemActive,
} from '@/lib/dashboardRoutes';

export { useDashboardSidebar } from '@/context/SidebarContext';

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuthStore();
  const { 
    effectiveTheme, 
    userPreference, 
    setUserPreference, 
    isFestivalEnforced, 
    globalTheme, 
    previewFestival, 
    setPreviewFestival 
  } = useAppTheme();

  const { isSidebarOpen, setIsSidebarOpen, isCollapsed, toggleSidebarCollapse } = useDashboardSidebar();

  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const sidebarNavRef = useRef<HTMLElement | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const normalizedRole = normalizeRole(user?.role);
  const isTechnicianRole = checkTechnicianRole(user?.role);
  const isSuperAdmin = isSuperAdminRole(user?.role);
  const isManagerRole = normalizedRole === 'MANAGER';

  const activeRouteMeta = useMemo(
    () => resolveDashboardRouteMeta(location.pathname, user?.role),
    [location.pathname, user?.role]
  );

  // Centralized real-time badge counts (backed by /api/dashboard/nav-badges, /notifications, /repair-transfers/my-requests, /attendance/pending-requests, /access-requests)
  const {
    counts: badgeCounts,
    notifications,
    unreadCount,
    pendingTransferCount,
    markAllNotificationsRead,
    markNotificationRead,
  } = useNavigationBadges(user);

  // Desktop keyboard shortcut listener (Ctrl+[ / Cmd+[ / Ctrl+B / Cmd+B) & Mobile Escape key close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isSidebarOpen) {
        setIsSidebarOpen(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '[' || e.key === 'b' || e.key === 'B')) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea') {
          e.preventDefault();
          toggleSidebarCollapse();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleSidebarCollapse, isSidebarOpen, setIsSidebarOpen]);

  // Lock body scroll when mobile drawer is open
  useEffect(() => {
    if (!isSidebarOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isSidebarOpen]);

  // Automatically close mobile drawer on route navigation
  useEffect(() => {
    setIsSidebarOpen(false);
  }, [location.pathname, setIsSidebarOpen]);

  // Keep the active navigation item smoothly visible within the scrollable sidebar nav
  useEffect(() => {
    const navEl = sidebarNavRef.current;
    if (!navEl) return;
    const activeEl = navEl.querySelector<HTMLElement>('[aria-current="page"]');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [location.pathname, isCollapsed, isSidebarOpen]);

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
    } catch (err) {
      console.error(err);
    }
  };

  const handleNotificationClick = async (item: any) => {
    if (item.link) {
      navigate(item.link);
    } else if (item.repairId) {
      navigate(`/dashboard/repairs/${item.repairId}`);
    } else if (item.type === 'TRANSFER_REQUEST' && isTechnicianRole) {
      navigate('/technician/transfers');
    }

    const isUnread = !item.isRead && !item.read;
    if (isUnread) {
      try {
        await markNotificationRead(item.id);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout', {});
    } catch (_) { }
    logout();
    navigate('/login');
  };

  // Authoritative role styling & labels
  const getRoleDetails = (role?: string) => {
    const r = normalizeRole(role);
    switch (r) {
      case 'SUPER_ADMIN':
        return {
          label: 'Super Admin',
          workspace: 'Super Admin Workspace',
          badgeClass: 'bg-slate-900 text-white border-slate-700 dark:bg-slate-100 dark:text-slate-900',
          dotClass: 'bg-emerald-400',
          icon: ShieldAlert
        };
      case 'ADMIN':
        return {
          label: 'Admin',
          workspace: 'Administrative Command',
          badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
          dotClass: 'bg-indigo-500',
          icon: ShieldCheck
        };
      case 'MANAGER':
        return {
          label: 'Manager',
          workspace: 'Operations Control Hub',
          badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
          dotClass: 'bg-amber-500',
          icon: Briefcase
        };
      case 'HEAD_TECHNICIAN':
        return {
          label: 'Head Technician',
          workspace: 'Master Bench & QA',
          badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
          dotClass: 'bg-blue-500',
          icon: Wrench
        };
      case 'LEAD_TECHNICIAN':
        return {
          label: 'Lead Technician',
          workspace: 'Lead Technician Bench',
          badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
          dotClass: 'bg-blue-500',
          icon: Wrench
        };
      case 'TECHNICIAN':
      case 'TECHNICAL_ASSISTANT':
        return {
          label: 'Technician',
          workspace: 'Diagnostic & Repair Bench',
          badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
          dotClass: 'bg-emerald-500',
          icon: Wrench
        };
      case 'RECEPTIONIST':
        return {
          label: 'Receptionist',
          workspace: 'Front-Desk & Intake Hub',
          badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
          dotClass: 'bg-teal-500',
          icon: UserCheck
        };
      case 'ACCOUNTANT':
        return {
          label: 'Accountant',
          workspace: 'Finance & Invoicing Hub',
          badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
          dotClass: 'bg-cyan-500',
          icon: BarChart3
        };
      case 'INVENTORY_MANAGER':
        return {
          label: 'Inventory Manager',
          workspace: 'Parts Catalog & Stock Hub',
          badgeClass: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
          dotClass: 'bg-violet-500',
          icon: Package
        };
      case 'USER':
        return {
          label: 'User',
          workspace: 'User Workspace',
          badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
          dotClass: 'bg-emerald-500',
          icon: UserCheck
        };
      default:
        return {
          label: formatRoleLabel(role),
          workspace: 'MTS Lab Workspace',
          badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
          dotClass: 'bg-emerald-500',
          icon: Briefcase
        };
    }
  };

  const roleInfo = getRoleDetails(user?.role);

  const isLinkActive = (item: { path: string }) =>
    isDashboardNavItemActive(item.path, location.pathname, normalizedRole);

  const getFeatureTooltip = (item: { name: string; path: string }): string => {
    switch (item.name) {
      case 'Overview':
        return 'Overview Dashboard';
      case 'Manager Hub':
        return 'Manager Hub';
      case 'Repairs':
        return 'Repair Workorders';
      case 'New Repair':
        return 'New Repair Intake';
      case 'Transfers':
        return 'Transfer Queue';
      case 'Technician Manager':
        return 'Technician Manager';
      case 'Customer Hub':
        return 'Customer Hub';
      case 'SMS Center':
        return 'SMS Center';
      case 'SMS Reports':
        return 'SMS Reports';
      case 'Courier Hub':
        return 'Courier Hub';
      case 'Battery Warranty Hub':
        return 'Battery Warranty Hub';
      case 'Services & Repair Prices':
        return 'Services & Repair Prices';
      case 'Slideshow CMS':
        return 'Slideshow CMS';
      case 'Inventory Hub':
        return 'Inventory Hub';
      case 'Attendance':
        return 'Attendance Hub';
      case 'Repair-Related Damage':
        return 'Repair-Related Damage QA';
      case 'Staff Management':
        return 'Staff Management';
      case 'Security & Surveillance':
        return 'Security & Surveillance';
      case 'Revenue Hub':
        return 'Revenue Hub';
      case 'Super Admin':
        return 'Super Admin Audit Console';
      case 'Theme Controller':
        return 'Theme Controller';
      case 'Settings':
        return 'Settings';
      default:
        return item.name;
    }
  };

  const navItems = useMemo(() => {
    if (isTechnicianRole) {
      return [
        {
          name: 'Overview',
          path: '/technician/overview',
          icon: LayoutDashboard,
          roles: ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT'],
          group: 'MANAGEMENT CORE',
        },
        {
          name: 'Repairs',
          path: '/technician/repairs',
          icon: Wrench,
          roles: ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT'],
          group: 'MANAGEMENT CORE',
        },
        {
          name: 'Transfers',
          path: '/technician/transfers',
          icon: ArrowLeftRight,
          roles: ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT'],
          group: 'MANAGEMENT CORE',
          badgeCount: pendingTransferCount,
        },
        {
          name: 'Attendance',
          path: '/dashboard/attendance',
          icon: UserCheck,
          roles: ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT'],
          group: 'OPERATIONS',
        },
        {
          name: 'Repair-Related Damage',
          path: '/dashboard/repair-damage',
          icon: FileWarning,
          roles: ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT'],
          group: 'WARRANTY & SUPPORT',
        },
        ...(isLeadTechnicianRole(normalizedRole) ? [
          {
            name: 'Revenue Hub',
            path: '/dashboard/revenue',
            icon: BarChart3,
            roles: ['LEAD_TECHNICIAN', 'HEAD_TECHNICIAN'],
            group: 'OPERATIONS',
          }
        ] : []),
        {
          name: 'Settings',
          path: '/dashboard/settings',
          icon: Settings,
          roles: ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT'],
          group: 'ACCOUNT',
        },
      ];
    }

    return [
      { name: isManagerRole ? 'Manager Hub' : 'Overview', path: '/dashboard', icon: isManagerRole ? Briefcase : LayoutDashboard, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'USER'], group: 'MANAGEMENT CORE' },
      { name: 'Repairs', path: '/dashboard/repairs', icon: ClipboardList, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'], group: 'MANAGEMENT CORE' },
      { name: 'New Repair', path: '/dashboard/repairs/new', icon: PlusCircle, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'], group: 'MANAGEMENT CORE' },
      { name: 'Technician Manager', path: '/dashboard/technician-manager', icon: UserCog, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER'], group: 'MANAGEMENT CORE' },
      { name: 'Customer Hub', path: '/dashboard/customers', icon: Users, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'], group: 'MANAGEMENT CORE' },
      { name: 'SMS Center', path: '/dashboard/sms-center', icon: Smartphone, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'], group: 'COMMUNICATION' },
      { name: 'SMS Reports', path: '/dashboard/sms-reports', icon: MessageSquare, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'], group: 'COMMUNICATION' },
      { name: 'Courier Hub', path: '/dashboard/courier', icon: Truck, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'], group: 'OPERATIONS' },
      { name: 'Battery Warranty Hub', path: '/dashboard/battery-warranty', icon: BatteryCharging, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'], group: 'WARRANTY & SUPPORT' },
      { name: 'Services & Repair Prices', path: '/dashboard/repair-prices', icon: Tag, roles: ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'], group: 'OPERATIONS' },
      { name: 'Slideshow CMS', path: '/dashboard/slides', icon: Layers, roles: ['SUPER_ADMIN', 'ADMIN'], group: 'OPERATIONS' },
      { name: 'Inventory Hub', path: '/dashboard/inventory', icon: Package, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'INVENTORY_MANAGER'], group: 'OPERATIONS' },
      { name: 'Attendance', path: '/dashboard/attendance', icon: UserCheck, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'ACCOUNTANT'], group: 'OPERATIONS' },
      { name: 'Repair-Related Damage', path: '/dashboard/repair-damage', icon: FileWarning, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'], group: 'WARRANTY & SUPPORT' },
      { name: 'Staff Management', path: '/dashboard/staff', icon: Users, roles: ['SUPER_ADMIN'], group: 'ADMINISTRATION' },
      { name: 'Security & Surveillance', path: '/dashboard/security-surveillance', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'ADMIN'], group: 'ADMINISTRATION' },
      { name: 'Revenue Hub', path: '/dashboard/revenue', icon: BarChart3, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'ACCOUNTANT'], group: 'OPERATIONS' },
      { name: 'Super Admin', path: '/dashboard/super-admin', icon: ShieldAlert, roles: ['SUPER_ADMIN'], group: 'ADMINISTRATION' },
      { name: 'Theme Controller', path: '/dashboard/theme-controller', icon: Palette, roles: ['SUPER_ADMIN'], group: 'ADMINISTRATION' },
      { name: 'Settings', path: '/dashboard/settings', icon: Settings, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'INVENTORY_MANAGER', 'ACCOUNTANT', 'USER'], group: 'ACCOUNT' },
    ].filter(item => hasAnyRole(normalizedRole, item.roles));
  }, [normalizedRole, isTechnicianRole, isManagerRole, pendingTransferCount]);

  const groupedNavSections = useMemo(() => {
    const groupOrder = [
      'MANAGEMENT CORE',
      'COMMUNICATION',
      'OPERATIONS',
      'WARRANTY & SUPPORT',
      'ADMINISTRATION',
      'ACCOUNT',
    ] as const;

    return groupOrder
      .map((group) => ({
        group,
        items: navItems.filter((item: any) => item.group === group),
      }))
      .filter((section) => section.items.length > 0);
  }, [navItems]);

  return (
    <div className="flex h-dvh min-h-screen w-full max-w-full bg-[#f8f9fa] dark:bg-slate-950 overflow-x-clip overflow-y-hidden font-sans transition-colors">
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-slate-950/65 backdrop-blur-xs md:hidden transition-opacity duration-200"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Authoritative Desktop Collapsible Sidebar & Mobile Drawer */}
      <aside
        id="dashboard-sidebar-nav"
        aria-label="Primary dashboard sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-50 bg-white dark:bg-[#000000] text-slate-800 dark:text-white border-r border-slate-200/85 dark:border-white/[0.08] transform transition-[width,transform] duration-200 ease-out motion-reduce:transition-none md:relative md:translate-x-0 shadow-2xl md:shadow-none flex flex-col shrink-0 select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:pr-0",
          isSidebarOpen ? "translate-x-0" : "-translate-x-full",
          isCollapsed ? "w-[min(288px,85vw)] md:w-[72px]" : "w-[min(288px,85vw)] md:w-[248px] lg:w-[264px]"
        )}
      >
        <div className="flex flex-col h-full min-h-0 bg-white dark:bg-[#000000]">

          {/* Sidebar Header: Brand + Desktop Collapse Toggle + Mobile Close */}
          <div className={cn(
            "flex items-center h-16 sm:h-[70px] border-b border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#000000] shrink-0 transition-[padding] duration-200 ease-out",
            isCollapsed ? "px-4 md:px-0 md:justify-center" : "justify-between px-4"
          )}>
            {/* Expanded Desktop & Mobile view */}
            <div className={cn("flex items-center justify-between gap-2 w-full", isCollapsed && "md:hidden")}>
              <NavLink
                to={isTechnicianRole ? '/technician/overview' : '/dashboard'}
                className="flex items-center gap-2.5 min-w-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60"
                title="MTS Lab Dashboard"
                onClick={() => setIsSidebarOpen(false)}
              >
              <BrandLogo
                variant="icon"
                size="md"
                linkTo={null}
                imgClassName="w-8 h-8 drop-shadow-sm group-hover:scale-105 transition-transform duration-150"
              />
                <div className="min-w-0">
                  <span className="font-extrabold tracking-tight text-slate-900 dark:text-white block truncate text-[15px] leading-tight">
                    MTS<span className="text-violet-600 dark:text-[#A78BFA] font-bold ml-1">LAB</span>
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-[#71717A] uppercase tracking-[0.12em] block mt-0.5 truncate">
                    Repair Systems
                  </span>
                </div>
              </NavLink>

              <div className="flex items-center gap-1 shrink-0">
                {/* Desktop Collapse Toggle */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden md:flex h-8 w-8 rounded-none bg-transparent hover:bg-transparent dark:hover:bg-transparent text-slate-500 hover:text-slate-900 dark:text-[#A1A1AA] dark:hover:text-white shrink-0 cursor-pointer transition-colors"
                  onClick={toggleSidebarCollapse}
                  aria-label="Collapse sidebar navigation"
                  title="Collapse sidebar (Ctrl+[)"
                >
                  <PanelLeftClose className="h-4 w-4 shrink-0" />
                </Button>

                {/* Mobile Close Button */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden h-11 w-11 min-h-[44px] min-w-[44px] rounded-none bg-transparent hover:bg-transparent dark:hover:bg-transparent text-slate-500 hover:text-slate-900 dark:text-[#A1A1AA] dark:hover:text-white shrink-0 cursor-pointer transition-colors"
                  onClick={() => setIsSidebarOpen(false)}
                  aria-label="Close sidebar"
                >
                  <X className="h-5 w-5 shrink-0" />
                </Button>
              </div>
            </div>

            {/* Collapsed Desktop View: Centered Brand Mark aligned with Header Divider */}
            {isCollapsed && (
              <div className="hidden md:flex items-center justify-center w-full">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <NavLink
                        to={isTechnicianRole ? '/technician/overview' : '/dashboard'}
                        className="cursor-pointer group flex items-center justify-center w-11 h-11 bg-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60"
                        aria-label="MTS Lab Repair Systems"
                      >
                        <BrandLogo
                          variant="icon"
                          size="sm"
                          linkTo={null}
                          imgClassName="w-8 h-8 drop-shadow-sm group-hover:scale-105 transition-transform duration-150"
                        />
                      </NavLink>
                    }
                  />
                  <TooltipContent
                    side="right"
                    sideOffset={14}
                    className="font-semibold text-xs py-1.5 px-3 z-50 shadow-xl border border-slate-200 dark:border-white/[0.12] bg-slate-900 text-white dark:bg-[#09090B] dark:text-white"
                  >
                    MTS Lab Repair Systems
                  </TooltipContent>
                </Tooltip>
              </div>
            )}
          </div>

          {/* Collapsed Desktop Rail Expand Trigger */}
          {isCollapsed && (
            <div className="hidden md:flex items-center justify-center pt-2 pb-1.5 border-b border-slate-100 dark:border-white/[0.06] bg-white dark:bg-[#000000] shrink-0">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-11 rounded-none bg-transparent hover:bg-transparent dark:hover:bg-transparent text-slate-500 hover:text-slate-900 dark:text-[#A1A1AA] dark:hover:text-white shrink-0 cursor-pointer transition-colors"
                      onClick={toggleSidebarCollapse}
                      aria-label="Expand sidebar navigation"
                    >
                      <PanelLeftOpen className="h-4 w-4 shrink-0" />
                    </Button>
                  }
                />
                <TooltipContent
                  side="right"
                  sideOffset={14}
                  className="font-semibold text-xs py-1.5 px-3 z-50 shadow-xl border border-slate-200 dark:border-white/[0.12] bg-slate-900 text-white dark:bg-[#09090B] dark:text-white"
                >
                  Expand sidebar (Ctrl+[)
                </TooltipContent>
              </Tooltip>
            </div>
          )}

          {/* Sidebar Navigation — Pure Black Surface with Active-Only Rounded Rectangular Highlight */}
          <nav
            ref={sidebarNavRef}
            aria-label="Dashboard navigation sections"
            className={cn(
              "flex-1 min-h-0 mts-sidebar-scroll bg-white dark:bg-[#000000] py-3",
              isCollapsed ? "px-2 space-y-2.5" : "px-2.5 space-y-4"
            )}
          >
            {groupedNavSections.map((section, sectionIdx) => (
              <div key={section.group} className="space-y-1">
                {/* Group Heading in Expanded & Mobile Modes */}
                <div className={cn("px-3 pb-1", isCollapsed && "md:hidden")}>
                  <p className="text-[10px] font-semibold text-slate-400 dark:text-[#71717A] uppercase tracking-[0.08em]">
                    {section.group}
                  </p>
                </div>

                {/* Subtle Centered Group Divider in Collapsed Desktop Mode */}
                {isCollapsed && sectionIdx > 0 && (
                  <div
                    aria-hidden="true"
                    className="hidden md:block h-px w-6 mx-auto my-2 bg-slate-200/80 dark:bg-white/[0.08]"
                  />
                )}

                {section.items.map((item: any) => {
                  const alertCount = resolveBadgeCountForNavItem(item.name, badgeCounts, normalizedRole);
                  const badgeTone = item.name === 'Transfers' ? 'amber' : 'crimson';
                  const active = isLinkActive(item);
                  const tooltipLabel = getFeatureTooltip(item);

                  // When collapsed on desktop: Display centered feature icons with portaled right tooltips
                  if (isCollapsed) {
                    return (
                      <div key={item.path} className="relative">
                        {/* Collapsed desktop item */}
                        <div className="hidden md:block">
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <NavLink
                                  to={item.path}
                                  aria-current={active ? 'page' : undefined}
                                  className={cn(
                                    "relative flex items-center justify-center w-11 h-10 mx-auto transition-colors duration-150 ease-out cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60",
                                    active
                                      ? "rounded-[10px] border bg-violet-50/95 text-violet-700 border-violet-200/75 dark:bg-[#16161D] dark:text-white dark:border-[rgba(139,92,246,0.35)] font-semibold"
                                      : "bg-transparent text-slate-500 hover:text-slate-900 dark:text-[#A1A1AA] dark:hover:text-white"
                                  )}
                                  aria-label={tooltipLabel}
                                >
                                  {active && (
                                    <span
                                      aria-hidden="true"
                                      className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-violet-600 dark:bg-[#8B5CF6]"
                                    />
                                  )}
                                  <item.icon
                                    strokeWidth={1.75}
                                    className={cn(
                                      "h-[18px] w-[18px] shrink-0 transition-colors duration-150",
                                      active
                                        ? "text-violet-600 dark:text-[#A78BFA]"
                                        : "text-slate-400 dark:text-[#A1A1AA] group-hover:text-slate-800 dark:group-hover:text-white"
                                    )}
                                  />
                                  <NavCountBadge count={alertCount} variant="collapsed" tone={badgeTone} />
                                </NavLink>
                              }
                            />
                            <TooltipContent
                              side="right"
                              sideOffset={14}
                              className="font-semibold text-xs py-1.5 px-3 z-50 shadow-xl border border-slate-200 dark:border-white/[0.12] bg-slate-900 text-white dark:bg-[#09090B] dark:text-white"
                            >
                              <div className="flex items-center gap-2">
                                <span>{tooltipLabel}</span>
                                <NavCountBadge count={alertCount} variant="tooltip" tone={badgeTone} />
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        </div>

                        {/* Mobile drawer rendering (active-only 10px rounded rectangle with 44px touch target) */}
                        <div className="md:hidden">
                          <NavLink
                            to={item.path}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                              "relative flex items-center justify-between gap-2.5 px-3 py-2 text-[13px] transition-colors duration-150 ease-out group min-h-[44px] focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60",
                              active
                                ? "rounded-[10px] border bg-violet-50/95 text-violet-950 font-semibold border-violet-200/75 dark:bg-[#16161D] dark:text-white dark:border-[rgba(139,92,246,0.35)]"
                                : "bg-transparent text-slate-600 font-medium hover:text-slate-950 dark:text-[#A1A1AA] dark:hover:text-white"
                            )}
                            onClick={() => setIsSidebarOpen(false)}
                          >
                            {active && (
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-violet-600 dark:bg-[#8B5CF6]"
                              />
                            )}
                            <span className="flex items-center gap-2.5 min-w-0">
                              <item.icon
                                strokeWidth={1.75}
                                className={cn(
                                  "h-[18px] w-[18px] shrink-0 transition-colors",
                                  active
                                    ? "text-violet-600 dark:text-[#A78BFA]"
                                    : "text-slate-400 dark:text-[#A1A1AA] group-hover:text-slate-800 dark:group-hover:text-white"
                                )}
                              />
                              <span className="truncate">{item.name}</span>
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <NavCountBadge count={alertCount} variant="default" tone={badgeTone} />
                              {item.path.includes('new') && (
                                <Plus className={cn("h-3.5 w-3.5 shrink-0 transition-opacity", active ? "text-violet-600 dark:text-[#A78BFA] opacity-95" : "opacity-55 group-hover:opacity-95")} />
                              )}
                            </div>
                          </NavLink>
                        </div>
                      </div>
                    );
                  }

                  // Normal expanded rendering (Desktop Expanded + Mobile Drawer)
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        "relative flex items-center justify-between gap-2.5 px-3 py-2 text-[13px] transition-colors duration-150 ease-out group min-h-[44px] md:min-h-[40px] focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60",
                        active
                          ? "rounded-[10px] border bg-violet-50/95 text-violet-950 font-semibold border-violet-200/75 dark:bg-[#16161D] dark:text-white dark:border-[rgba(139,92,246,0.35)]"
                          : "bg-transparent text-slate-600 font-medium hover:text-slate-950 dark:text-[#A1A1AA] dark:hover:text-white"
                      )}
                      onClick={() => setIsSidebarOpen(false)}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-violet-600 dark:bg-[#8B5CF6]"
                        />
                      )}
                      <span className="flex items-center gap-2.5 min-w-0">
                        <item.icon
                          strokeWidth={1.75}
                          className={cn(
                            "h-[18px] w-[18px] shrink-0 transition-colors",
                            active
                              ? "text-violet-600 dark:text-[#A78BFA]"
                              : "text-slate-400 dark:text-[#A1A1AA] group-hover:text-slate-800 dark:group-hover:text-white"
                          )}
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <NavCountBadge count={alertCount} variant="default" tone={badgeTone} />
                        {item.path.includes('new') && (
                          <Plus className={cn("h-3.5 w-3.5 shrink-0 transition-opacity", active ? "text-violet-600 dark:text-[#A78BFA] opacity-95" : "opacity-55 group-hover:opacity-95")} />
                        )}
                      </div>
                    </NavLink>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Anchored Bottom Profile & Logout Area */}
          <div className="shrink-0 border-t border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#000000]">
            {isCollapsed ? (
              <div className="hidden md:flex flex-col items-center gap-1.5 py-2.5 px-2">
                {/* User Avatar with Tooltip */}
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        onClick={() => navigate('/dashboard/settings')}
                        className="bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60 cursor-pointer group"
                        aria-label={`Account Settings: ${user?.name || 'Staff'}`}
                      >
                        <Avatar className="h-9 w-9 border border-slate-200 dark:border-white/15 font-semibold overflow-hidden rounded-[10px] transition-transform duration-150 group-hover:scale-105">
                          {user?.profileImage ? (
                            <AvatarImage src={user.profileImage} className="object-cover" />
                          ) : null}
                          <AvatarFallback className="bg-violet-600/90 text-white text-xs font-semibold">
                            {user?.name ? user.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() : 'U'}
                          </AvatarFallback>
                        </Avatar>
                      </button>
                    }
                  />
                  <TooltipContent
                    side="right"
                    sideOffset={14}
                    className="font-medium text-xs py-1.5 px-3 z-50 shadow-xl border border-slate-200 dark:border-white/[0.12] bg-slate-900 text-white dark:bg-[#09090B] dark:text-white"
                  >
                    <div className="font-semibold text-white">{user?.name || 'Staff'}</div>
                    <div className="text-[10px] text-slate-300 dark:text-[#A1A1AA]">{roleInfo.label} • Settings</div>
                  </TooltipContent>
                </Tooltip>

                {/* Logout Button with Tooltip */}
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-10 w-11 rounded-none bg-transparent hover:bg-transparent dark:hover:bg-transparent text-slate-500 dark:text-[#A1A1AA] hover:text-rose-600 dark:hover:text-rose-400 shrink-0 cursor-pointer transition-colors"
                        onClick={handleLogout}
                        aria-label="Log Out"
                      >
                        <LogOut className="h-[17px] w-[17px] shrink-0" strokeWidth={1.75} />
                      </Button>
                    }
                  />
                  <TooltipContent
                    side="right"
                    sideOffset={14}
                    className="font-semibold text-xs py-1 px-2.5 z-50 shadow-xl border border-slate-200 dark:border-white/[0.12] bg-slate-900 text-white dark:bg-[#09090B] dark:text-white"
                  >
                    Log Out
                  </TooltipContent>
                </Tooltip>
              </div>
            ) : null}

            {/* Compact Profile & Logout Area (Expanded Desktop & Mobile Drawer) */}
            <div className={cn("p-2.5 space-y-1", isCollapsed && "md:hidden")}>
              <button
                type="button"
                onClick={() => {
                  setIsSidebarOpen(false);
                  navigate('/dashboard/settings');
                }}
                aria-label={`Account Settings: ${user?.name || 'Staff'}`}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 min-h-[44px] bg-transparent hover:bg-transparent transition-colors text-left cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60"
              >
                <Avatar className="h-8 w-8 border border-slate-200/80 dark:border-white/15 font-semibold overflow-hidden rounded-[10px] shrink-0">
                  {user?.profileImage ? (
                    <AvatarImage src={user.profileImage} className="object-cover" />
                  ) : null}
                  <AvatarFallback className="bg-violet-600/90 text-white text-[11px] font-semibold">
                    {user?.name ? user.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() : 'U'}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate leading-tight">
                    {user?.name || 'Staff User'}
                  </p>
                  <p className="text-[10px] font-medium text-slate-500 dark:text-[#A1A1AA] truncate mt-0.5 uppercase tracking-[0.06em]">
                    {roleInfo.label}
                  </p>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-[#71717A] group-hover:text-slate-800 dark:group-hover:text-white shrink-0 transition-colors" />
              </button>

              <Button
                variant="ghost"
                className="w-full justify-start h-10 min-h-[44px] md:min-h-[38px] rounded-none bg-transparent hover:bg-transparent dark:hover:bg-transparent text-slate-500 dark:text-[#A1A1AA] hover:text-rose-600 dark:hover:text-rose-400 font-medium text-[13px] gap-2.5 px-2.5 cursor-pointer transition-colors"
                onClick={handleLogout}
              >
                <LogOut className="h-[17px] w-[17px] shrink-0" strokeWidth={1.75} />
                <span>Log Out</span>
              </Button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Layout Area — flex-1 smoothly adapts when sidebar collapses/expands */}
      <main className="flex-1 flex flex-col min-w-0 max-w-full bg-[#F8FAFC] dark:bg-slate-950 md:m-2 lg:m-3 md:rounded-2xl lg:rounded-3xl md:shadow-md md:border border-slate-200/70 dark:border-slate-800/80 overflow-x-clip overflow-y-hidden relative transition-colors">
        
        {/* Clean, Responsive Shared Dashboard Header */}
        <header className="pt-[env(safe-area-inset-top)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800 shrink-0 z-20 w-full min-w-0 max-w-full overflow-x-clip transition-colors">
          <div className="h-16 sm:h-[70px] flex items-center justify-between px-3 sm:px-5 lg:px-7 gap-2 sm:gap-4 w-full min-w-0">
          
          {/* Left: Mobile Drawer Trigger + Dynamic Active Module Title & Optional Breadcrumb */}
          <div className="flex items-center min-w-0 gap-2 sm:gap-3 flex-1">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden rounded-xl h-11 w-11 min-h-[44px] min-w-[44px] bg-slate-50/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0 cursor-pointer shadow-2xs"
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={isSidebarOpen}
              aria-controls="dashboard-sidebar-nav"
            >
              <Menu className="h-5 w-5" />
            </Button>
            
            {/* Compact Mobile Logo Mark */}
            <NavLink to={isTechnicianRole ? '/technician/overview' : '/dashboard'} className="md:hidden flex items-center gap-1.5 font-black text-slate-900 dark:text-white tracking-tight text-sm select-none shrink-0" aria-label="MTS Lab Dashboard">
              <BrandLogo
                variant="icon"
                size="xs"
                linkTo={null}
                imgClassName="w-7 h-7 drop-shadow-sm shrink-0"
              />
              <span className="hidden min-[360px]:inline text-slate-300 dark:text-slate-700 font-normal" aria-hidden="true">/</span>
            </NavLink>

            {/* Synchronized Page Title & Nested Route Breadcrumb */}
            <div className="min-w-0 flex flex-col justify-center">
              {activeRouteMeta.parentTitle && activeRouteMeta.parentPath && (
                <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 leading-none mb-0.5 min-w-0">
                  <Link
                    to={activeRouteMeta.parentPath}
                    className="hover:text-slate-900 dark:hover:text-white transition-colors truncate"
                  >
                    {activeRouteMeta.parentTitle}
                  </Link>
                  <ChevronRight className="w-3 h-3 shrink-0 opacity-60" />
                  <span className="text-slate-700 dark:text-slate-300 truncate">
                    {activeRouteMeta.title}
                  </span>
                </nav>
              )}
              <h1
                data-testid="dashboard-header-title"
                className="font-extrabold tracking-tight text-slate-900 dark:text-white text-sm sm:text-base lg:text-lg leading-tight truncate"
              >
                {activeRouteMeta.title}
              </h1>
            </div>
          </div>

          {/* Right: Quick Search + Help + Festival Indicator + Theme Selector + Notifications + User Account */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
            {/* Quick Command Palette Trigger (Cmd+K) */}
            <button
              onClick={() => setIsCommandPaletteOpen(true)}
              className="hidden sm:flex items-center gap-2 h-9 lg:h-10 px-2.5 lg:px-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-700/90 border border-slate-200/80 dark:border-slate-700/80 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer shadow-2xs shrink-0"
              title="Search or press Cmd+K / Ctrl+K"
              aria-label="Open Command Palette"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="hidden lg:inline">Quick Search...</span>
              <kbd className="hidden xl:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-600 dark:text-slate-300">
                ⌘K
              </kbd>
            </button>

            {/* Mobile Command Palette Icon */}
            <button
              onClick={() => setIsCommandPaletteOpen(true)}
              className="sm:hidden flex items-center justify-center w-9 h-9 rounded-xl bg-slate-50/90 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 cursor-pointer shadow-2xs shrink-0"
              title="Open Command Palette (Cmd+K)"
              aria-label="Search"
            >
              <Search className="w-4 h-4 shrink-0" />
            </button>

            {/* Help & Keyboard Shortcuts Trigger Button */}
            <button
              onClick={() => setIsShortcutsOpen(true)}
              className="hidden min-[380px]:flex items-center justify-center w-9 h-9 lg:w-10 lg:h-10 rounded-xl bg-slate-50/90 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-700/90 border border-slate-200/80 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shadow-2xs shrink-0"
              title="Workspace Help & Shortcuts (Cmd + /)"
              aria-label="Workspace Help and Shortcuts"
            >
              <HelpCircle className="w-4 h-4 shrink-0" />
            </button>
            
            {/* Global Festival Mode Indicator (Active) */}
            {isFestivalEnforced && (
              <div 
                className={cn(
                  "hidden xl:flex items-center gap-1.5 h-9 lg:h-10 px-3 rounded-xl text-xs font-black shadow-2xs border transition-all select-none shrink-0",
                  globalTheme.activeFestival === 'holi' && "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
                  globalTheme.activeFestival === 'dashain' && "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
                  globalTheme.activeFestival === 'tihar' && "bg-yellow-50 dark:bg-yellow-950/50 text-yellow-800 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800",
                  globalTheme.activeFestival === 'nepali-new-year' && "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                )}
                title={`Super Admin globally enabled ${globalTheme.activeFestival.toUpperCase()} theme for all staff`}
              >
                <span>
                  {globalTheme.activeFestival === 'holi' ? '🎨' : 
                   globalTheme.activeFestival === 'dashain' ? '🌾' : 
                   globalTheme.activeFestival === 'tihar' ? '🪔' : '🌸'}
                </span>
                <span className="uppercase tracking-wider font-extrabold text-[11px]">
                  {globalTheme.activeFestival === 'nepali-new-year' ? 'New Year' : globalTheme.activeFestival} Festival
                </span>
              </div>
            )}

            {/* Local Preview Active Indicator (Super Admin) */}
            {previewFestival && (
              <div className="hidden lg:flex items-center gap-1.5 h-9 lg:h-10 px-2.5 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300 shadow-xs shrink-0">
                <span>👁️ Preview: {previewFestival.toUpperCase()}</span>
                <button 
                  onClick={() => setPreviewFestival(null)} 
                  className="ml-1 text-[10px] uppercase font-black underline hover:text-indigo-900 cursor-pointer"
                  title="Close preview and return to normal view"
                >
                  Exit
                </button>
              </div>
            )}

            {/* Authoritative Global Theme Selector Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Select Color Theme"
                className="outline-none relative rounded-xl h-9 w-9 lg:h-10 lg:w-10 bg-slate-50/90 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-700/90 active:bg-slate-200 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center transition-colors cursor-pointer shadow-2xs shrink-0"
                title={isFestivalEnforced ? "Festival Theme active (Super Admin Enforced)" : "Choose Theme"}
              >
                {isFestivalEnforced ? (
                  <Palette className="h-4 w-4 text-amber-500" />
                ) : (effectiveTheme === 'dark' || effectiveTheme === 'night') ? (
                  <Moon className="h-4 w-4 text-indigo-400" />
                ) : (
                  <Sun className="h-4 w-4 text-amber-500" />
                )}
              </DropdownMenuTrigger>

              <DropdownMenuContent
                className="w-56 rounded-2xl p-2 shadow-2xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                align="end"
                sideOffset={8}
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="px-2 py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Theme Settings
                  </DropdownMenuLabel>
                </DropdownMenuGroup>

                {isFestivalEnforced && (
                  <div className="p-2 mb-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 font-medium leading-relaxed">
                    <strong>{globalTheme.activeFestival.toUpperCase()} Mode</strong> is currently active across all staff workstations.
                  </div>
                )}

                <DropdownMenuGroup className="space-y-0.5">
                  <DropdownMenuItem
                    onClick={() => setUserPreference('global')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer",
                      userPreference === 'global' && "bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-white"
                    )}
                  >
                    <Palette className="h-4 w-4 text-slate-500" />
                    <span className="flex-1">Follow Global (Default)</span>
                    {userPreference === 'global' && <Check className="h-3.5 w-3.5 text-slate-900 dark:text-white" />}
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => setUserPreference('neutral-default')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer",
                      userPreference === 'neutral-default' && !isFestivalEnforced && "bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-white"
                    )}
                  >
                    <Sun className="h-4 w-4 text-slate-600" />
                    <span className="flex-1">Neutral Default</span>
                    {userPreference === 'neutral-default' && !isFestivalEnforced && <Check className="h-3.5 w-3.5 text-slate-900 dark:text-white" />}
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => setUserPreference('light')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer",
                      userPreference === 'light' && !isFestivalEnforced && "bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-white"
                    )}
                  >
                    <Sun className="h-4 w-4 text-amber-500" />
                    <span className="flex-1">Light Mode</span>
                    {userPreference === 'light' && !isFestivalEnforced && <Check className="h-3.5 w-3.5 text-slate-900 dark:text-white" />}
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => setUserPreference('dark')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer",
                      userPreference === 'dark' && !isFestivalEnforced && "bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-white"
                    )}
                  >
                    <Moon className="h-4 w-4 text-indigo-500" />
                    <span className="flex-1">Dark Mode</span>
                    {userPreference === 'dark' && !isFestivalEnforced && <Check className="h-3.5 w-3.5 text-slate-900 dark:text-white" />}
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => setUserPreference('system')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer",
                      userPreference === 'system' && !isFestivalEnforced && "bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-white"
                    )}
                  >
                    <Laptop className="h-4 w-4 text-slate-500" />
                    <span className="flex-1">System (Auto)</span>
                    {userPreference === 'system' && !isFestivalEnforced && <Check className="h-3.5 w-3.5 text-slate-900 dark:text-white" />}
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => setUserPreference('night')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer",
                      userPreference === 'night' && !isFestivalEnforced && "bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-white"
                    )}
                  >
                    <Moon className="h-4 w-4 text-sky-400" />
                    <span className="flex-1">Night Mode (OLED)</span>
                    {userPreference === 'night' && !isFestivalEnforced && <Check className="h-3.5 w-3.5 text-slate-900 dark:text-white" />}
                  </DropdownMenuItem>
                </DropdownMenuGroup>

                {isSuperAdmin && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => navigate('/dashboard/theme-controller')}
                      className="rounded-xl h-9 px-2.5 font-bold text-xs gap-2 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                    >
                      <Palette className="h-3.5 w-3.5" />
                      <span>Theme Controller Hub</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Notification Bell Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={`View notifications (${unreadCount} unread)`}
                className="outline-none relative rounded-xl h-9 w-9 lg:h-10 lg:w-10 bg-slate-50/90 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-700/90 active:bg-slate-200 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center transition-colors cursor-pointer shadow-2xs shrink-0"
              >
                <Bell className="h-4 w-4 text-slate-700 dark:text-slate-300 shrink-0" />
                <NavCountBadge count={unreadCount} variant="bell" maxDisplay={99} />
              </DropdownMenuTrigger>
              
              <DropdownMenuContent 
                className="w-[calc(100vw-24px)] max-w-sm sm:w-96 rounded-2xl p-0 shadow-2xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden" 
                align="end"
                sideOffset={8}
              >
                <div className="flex items-center justify-between p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800">
                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>Notifications</span>
                      {unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
                          {unreadCount}
                        </span>
                      )}
                    </h4>
                    <p className="text-[11px] font-medium text-slate-400">
                      {unreadCount === 0 ? 'No new unread alerts' : `${unreadCount} unread update${unreadCount > 1 ? 's' : ''}`}
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={handleMarkAllRead}
                      className="h-7 px-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <CheckCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Mark read</span>
                    </Button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-50 dark:divide-slate-800">
                  {!Array.isArray(notifications) || notifications.length === 0 ? (
                    <div className="p-8 text-center text-slate-400">
                      <CircleCheck className="w-8 h-8 mx-auto text-emerald-500 mb-2 opacity-80" />
                      <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">All caught up!</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">No notifications recorded in your queue.</p>
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const isUnread = !n.isRead && !n.read;
                      return (
                        <div 
                          key={n.id}
                          onClick={() => handleNotificationClick(n)}
                          className={cn(
                            "p-3 sm:p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors flex items-start gap-2.5 sm:gap-3",
                            isUnread && "bg-indigo-50/40 dark:bg-indigo-950/30"
                          )}
                        >
                          <div className={cn(
                            "w-2 h-2 rounded-full shrink-0 mt-1.5",
                            isUnread ? "bg-indigo-600" : "bg-transparent"
                          )} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{n.title}</p>
                              {n.createdAt && (
                                <span className="text-[10px] text-slate-400 font-medium shrink-0">
                                  {format(new Date(n.createdAt), 'dd MMM • HH:mm')}
                                </span>
                              )}
                            </div>
                            {n.priority && (
                              <span className={cn(
                                "inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.2 rounded-md mb-1",
                                n.priority === 'URGENT' && "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300",
                                n.priority === 'HIGH' && "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300",
                                n.priority === 'MEDIUM' && "bg-yellow-100 dark:bg-yellow-950 text-yellow-700 dark:text-yellow-300",
                                n.priority === 'NORMAL' && "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                              )}>
                                {n.priority === 'URGENT' ? '🔴' : n.priority === 'HIGH' ? '🟠' : n.priority === 'MEDIUM' ? '🟡' : '⚪'} {n.priority}
                              </span>
                            )}
                            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium line-clamp-2">{n.message}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {isSuperAdmin && (
                  <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                    <Button 
                      variant="ghost" 
                      onClick={() => navigate('/dashboard/super-admin')}
                      className="w-full h-8 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span>Super Admin Hub</span>
                      <ChevronRight className="w-3.5 h-3.5 ml-1" />
                    </Button>
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Desktop User Account Control Trigger */}
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="User Account Menu"
                className="outline-none flex items-center gap-2 h-9 lg:h-10 p-1 sm:px-2 lg:pr-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-700/90 active:bg-slate-200 border border-slate-200/80 dark:border-slate-700/80 transition-all cursor-pointer shadow-2xs group shrink-0"
              >
                <div className="relative">
                  <Avatar className="h-7 w-7 lg:h-7.5 lg:w-7.5 border border-white dark:border-slate-700 shadow-xs font-bold overflow-hidden rounded-lg shrink-0">
                    {user?.profileImage ? (
                      <AvatarImage src={user.profileImage} className="object-cover" />
                    ) : null}
                    <AvatarFallback className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-extrabold text-[10px] sm:text-xs">
                      {user?.name ? user.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <span className={cn("absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-800 shrink-0", roleInfo.dotClass)} />
                </div>
                
                {/* Name and Role on Desktop */}
                <div className="hidden sm:flex flex-col items-start text-left min-w-0 max-w-[105px] lg:max-w-[140px] xl:max-w-[160px]">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate w-full leading-tight">
                    {user?.name || 'Staff User'}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate w-full leading-none mt-0.5">
                    {roleInfo.label}
                  </span>
                </div>

                <ChevronDown className="hidden sm:inline h-3.5 w-3.5 text-slate-400 group-hover:text-slate-600 transition-colors shrink-0" />
              </DropdownMenuTrigger>

              <DropdownMenuContent 
                className="w-64 rounded-2xl p-2 shadow-2xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" 
                align="end"
                sideOffset={8}
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="p-2.5">
                    <div className="flex flex-col space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">{user?.name || 'Staff User'}</p>
                        <Badge variant="outline" className={cn("text-[9px] font-bold px-1.5 py-0 rounded-md shrink-0", roleInfo.badgeClass)}>
                          {roleInfo.label}
                        </Badge>
                      </div>
                      <p className="text-xs font-medium text-slate-400 truncate" title={user?.email || ''}>
                        {user?.email || 'No email provided'}
                      </p>
                    </div>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>

                <DropdownMenuSeparator />

                <DropdownMenuGroup className="p-1 space-y-0.5">
                  <DropdownMenuItem 
                    onClick={() => navigate('/dashboard/settings')} 
                    className="rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    <Settings className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    <span>Account Settings</span>
                  </DropdownMenuItem>
                  
                  {hasAnyRole(normalizedRole, ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'TECHNICIAN', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT', 'RECEPTIONIST', 'ACCOUNTANT']) && (
                    <DropdownMenuItem 
                      onClick={() => navigate('/dashboard/attendance')} 
                      className="rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      <UserCheck className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                      <span>Attendance Hub</span>
                    </DropdownMenuItem>
                  )}

                  <DropdownMenuItem 
                    onClick={() => setIsShortcutsOpen(true)} 
                    className="rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    <span>Help &amp; Shortcuts</span>
                  </DropdownMenuItem>
                </DropdownMenuGroup>

                <DropdownMenuSeparator />

                <DropdownMenuItem 
                  onClick={handleLogout} 
                  className="rounded-xl h-9 px-2.5 font-bold text-xs text-rose-600 focus:bg-rose-50 dark:focus:bg-rose-950/40 focus:text-rose-700 gap-2.5 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  <span>Log Out System</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

          </div>
          </div>
        </header>

        {/* Viewport Content Area */}
        <div className={cn(
          "flex-1 overflow-y-auto overflow-x-clip p-3 sm:p-5 min-w-0 w-full max-w-full transition-all",
          isCollapsed ? "lg:p-7 xl:p-8" : "lg:p-5 xl:p-6"
        )}>
          <div className="max-w-7xl 2xl:max-w-[1600px] min-[1920px]:max-w-[1800px] mx-auto w-full min-w-0">
            <FestivalDecorations />
            {children}
          </div>
        </div>

        {/* Global Command Palette and Keyboard Shortcuts Modal */}
        <CommandPalette open={isCommandPaletteOpen} onOpenChange={setIsCommandPaletteOpen} />
        <KeyboardShortcutsModal open={isShortcutsOpen} onOpenChange={setIsShortcutsOpen} />
      </main>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </SidebarProvider>
  );
}

