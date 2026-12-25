import React, { Suspense, lazy, useState, useEffect, useMemo, useRef } from 'react';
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
  MoonStar,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Laptop,
  Check,
  Smartphone,
  MessageSquare,
  UserCog,
  ArrowLeftRight,
  Search,
  Receipt,
  PieChart,
  TrendingUp,
  Building2,
  Target,
  Scale,
  FileBarChart2,
  Store,
  Image as ImageIcon,
  LayoutGrid,
  FolderTree,
  ShoppingBag,
  Images,
  Globe,
  Braces,
  FileCode2,
  Eye,
  MessageCircleQuestion
} from 'lucide-react';
import { getFestivalBadgeMeta } from '@/components/theme/festivalMeta';
const CommandPalette = lazy(() =>
  import('@/components/common/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const KeyboardShortcutsModal = lazy(() =>
  import('@/components/common/KeyboardShortcutsModal').then((m) => ({
    default: m.KeyboardShortcutsModal,
  }))
);
import { RoleTierBadge } from '@/components/common/RoleTierBadge';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { TooltipShortcut, getModifierKeyLabel } from '@/components/ui/tooltip';
const FestivalDecorations = lazy(() => import('@/components/theme/FestivalDecorations'));
const ChristmasSnowfall = lazy(() => import('@/components/theme/ChristmasSnowfall'));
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
import { BackgroundJobsTray } from '@/components/common/BackgroundJobsTray';
import { SkeletonRegion, SkeletonList } from '@/components/common/SkeletonShapes';
import { ErrorState } from '@/components/common/ErrorState';
import { useNavigationBadges, resolveBadgeCountForNavItem } from '@/hooks/useNavigationBadges';
import { useAppTheme } from '@/context/ThemeContext';
import { SidebarProvider, useDashboardSidebar } from '@/context/SidebarContext';
import {
  normalizeRole,
  isTechnicianRole as checkTechnicianRole,
  isSuperAdminRole,
  hasAnyRole,
  formatRoleLabel,
} from '@/lib/roles';
import {
  resolveDashboardRouteMeta,
  isDashboardNavItemActive,
  REVENUE_ROLES,
  SLIDESHOW_CMS_ROLES,
  REVENUE_SUB_ROUTES,
  RevenueSectionId,
  SHOP_MANAGEMENT_ROLES,
  SHOP_SUB_ROUTES,
  ShopSubRouteId,
} from '@/lib/dashboardRoutes';

export { useDashboardSidebar } from '@/context/SidebarContext';

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuthStore();
  const { 
    effectiveTheme, 
    isDarkMode,
    isNightMode,
    supportsAppearanceSwitch,
    userPreference, 
    setUserPreference, 
    isFestivalEnforced, 
    globalTheme, 
    previewFestival, 
    setPreviewFestival 
  } = useAppTheme();

  const { isSidebarOpen, setIsSidebarOpen, isCollapsed, toggleSidebarCollapse } = useDashboardSidebar();
  const modKey = useMemo(() => getModifierKeyLabel(), []);

  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const sidebarNavRef = useRef<HTMLElement | null>(null);
  const flyoutCloseTimerRef = useRef<number | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const normalizedRole = normalizeRole(user?.role);
  const isTechnicianRole = checkTechnicianRole(user?.role);
  const isSuperAdmin = isSuperAdminRole(user?.role);
  const isManagerRole = normalizedRole === 'MANAGER';

  const isRevenuePath =
    location.pathname === '/dashboard/revenue' ||
    location.pathname.startsWith('/dashboard/revenue/');
  const isShopPath =
    location.pathname === '/dashboard/shop' ||
    location.pathname.startsWith('/dashboard/shop/');

  const [isRevenueMenuOpen, setIsRevenueMenuOpen] = useState<boolean>(isRevenuePath);
  const [isShopMenuOpen, setIsShopMenuOpen] = useState<boolean>(isShopPath);
  const [openCollapsedFlyout, setOpenCollapsedFlyout] = useState<string | null>(null);

  useEffect(() => {
    if (isRevenuePath) {
      setIsRevenueMenuOpen(true);
    }
    if (isShopPath) {
      setIsShopMenuOpen(true);
    }
    setOpenCollapsedFlyout(null);
  }, [isRevenuePath, isShopPath, location.pathname]);

  const clearFlyoutTimer = () => {
    if (flyoutCloseTimerRef.current !== null) {
      window.clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
  };

  const openCollapsedFlyoutMenu = (key: string) => {
    clearFlyoutTimer();
    setOpenCollapsedFlyout(key);
  };

  const scheduleCloseCollapsedFlyout = (key: string) => {
    clearFlyoutTimer();
    flyoutCloseTimerRef.current = window.setTimeout(() => {
      setOpenCollapsedFlyout((current) => (current === key ? null : current));
    }, 140);
  };

  useEffect(() => {
    return () => clearFlyoutTimer();
  }, []);

  const activeRouteMeta = useMemo(
    () => resolveDashboardRouteMeta(location.pathname, user?.role),
    [location.pathname, user?.role]
  );

  // Centralized real-time badge counts (backed by /api/dashboard/nav-badges, /notifications, /repair-transfers/my-requests, /attendance/pending-requests, /access-requests)
  const {
    counts: badgeCounts,
    notifications,
    status: badgeStatus,
    unreadCount,
    pendingTransferCount,
    notificationsLoading,
    notificationsLoaded,
    notificationsError,
    refreshBadges,
    markAllNotificationsRead,
    markNotificationRead,
  } = useNavigationBadges(user);

  const isBellInitialLoading =
    (notificationsLoading ||
      (!notificationsLoaded && !notificationsError && badgeStatus === 'loading')) &&
    (!Array.isArray(notifications) || notifications.length === 0);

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

  // Authoritative 3-tier role styling & labels
  const getRoleDetails = (role?: string) => {
    const r = normalizeRole(role);
    switch (r) {
      case 'SUPER_ADMIN':
        return {
          label: 'Super Admin',
          workspace: 'Super Admin Workspace',
          badgeClass: 'bg-[var(--ink)] text-[var(--surface)] border-transparent',
          icon: ShieldAlert
        };
      case 'ADMIN':
        return {
          label: 'Admin',
          workspace: 'Administrative Command',
          badgeClass: 'bg-[var(--brand-soft)] text-[var(--brand)] border-transparent',
          icon: ShieldCheck
        };
      case 'MANAGER':
        return {
          label: 'Manager',
          workspace: 'Operations Control Hub',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
          icon: Briefcase
        };
      case 'HEAD_TECHNICIAN':
        return {
          label: 'Head Technician',
          workspace: 'Master Bench & QA',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
          icon: Wrench
        };
      case 'LEAD_TECHNICIAN':
        return {
          label: 'Lead Technician',
          workspace: 'Lead Technician Bench',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
          icon: Wrench
        };
      case 'TECHNICIAN':
      case 'TECHNICAL_ASSISTANT':
        return {
          label: 'Technician',
          workspace: 'Diagnostic & Repair Bench',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
          icon: Wrench
        };
      case 'RECEPTIONIST':
        return {
          label: 'Receptionist',
          workspace: 'Front-Desk & Intake Hub',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
          icon: UserCheck
        };
      case 'ACCOUNTANT':
        return {
          label: 'Accountant',
          workspace: 'Finance & Invoicing Hub',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
          icon: BarChart3
        };
      case 'INVENTORY_MANAGER':
        return {
          label: 'Inventory Manager',
          workspace: 'Parts Catalog & Stock Hub',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
          icon: Package
        };
      case 'CUSTOMER':
        return {
          label: 'Customer',
          workspace: 'Customer Repair Portal',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
          icon: UserCheck
        };
      case 'USER':
        return {
          label: 'User',
          workspace: 'User Workspace',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
          icon: UserCheck
        };
      default:
        return {
          label: formatRoleLabel(role),
          workspace: 'MTS Lab Workspace',
          badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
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
      case 'Shop Management':
        return 'Shop Management';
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
        {
          name: 'Settings',
          path: '/dashboard/settings',
          icon: Settings,
          roles: ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT'],
          group: 'ACCOUNT',
        },
      ];
    }

    const revenueIconMap: Record<RevenueSectionId, React.ComponentType<any>> = {
      repairs: Layers,
      journal: Receipt,
      intelligence: PieChart,
      profitability: TrendingUp,
      'unit-economics': Package,
      overhead: Building2,
      breakeven: Target,
      allocation: Scale,
      reports: FileBarChart2,
    };

    const shopIconMap: Record<ShopSubRouteId, React.ComponentType<any>> = {
      overview: LayoutDashboard,
      banners: ImageIcon,
      'homepage-sections': LayoutGrid,
      'homepage-showcase': Layers,
      categories: FolderTree,
      products: ShoppingBag,
      media: Images,
      seo: Globe,
      aeo: Braces,
      sitemap: FileCode2,
      redirects: ArrowLeftRight,
      enquiries: MessageCircleQuestion,
      whatsapp: Smartphone,
      settings: Settings,
      preview: Eye,
    };

    const visibleShopSubRoutes = SHOP_SUB_ROUTES.filter((sub) =>
      hasAnyRole(normalizedRole, sub.allowedRoles)
    );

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
      { name: 'Slideshow CMS', path: '/dashboard/slides', icon: Layers, roles: [...SLIDESHOW_CMS_ROLES], group: 'OPERATIONS' },
      { name: 'Inventory Hub', path: '/dashboard/inventory', icon: Package, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'INVENTORY_MANAGER'], group: 'OPERATIONS' },
      {
        name: 'Shop Management',
        path: '/dashboard/shop',
        submenuKey: 'shop',
        icon: Store,
        roles: ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'],
        group: 'OPERATIONS',
        children: visibleShopSubRoutes.map((sub) => ({
          id: sub.id,
          name: sub.label,
          path: sub.path,
          subGroup: sub.group,
          phase: sub.phase,
          isImplemented: sub.isImplemented,
          icon: shopIconMap[sub.id],
        })),
      },
      { name: 'Attendance', path: '/dashboard/attendance', icon: UserCheck, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'ACCOUNTANT'], group: 'OPERATIONS' },
      { name: 'Repair-Related Damage', path: '/dashboard/repair-damage', icon: FileWarning, roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'], group: 'WARRANTY & SUPPORT' },
      { name: 'Staff Management', path: '/dashboard/staff', icon: Users, roles: ['SUPER_ADMIN'], group: 'ADMINISTRATION' },
      { name: 'Security & Surveillance', path: '/dashboard/security-surveillance', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'ADMIN'], group: 'ADMINISTRATION' },
      {
        name: 'Revenue Hub',
        path: '/dashboard/revenue',
        submenuKey: 'revenue',
        icon: BarChart3,
        roles: ['SUPER_ADMIN', 'ADMIN'],
        group: 'OPERATIONS',
        children: REVENUE_SUB_ROUTES.map((sub) => ({
          id: sub.id,
          name: sub.label,
          path: sub.path,
          icon: revenueIconMap[sub.id],
        })),
      },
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
    <div className="flex h-dvh min-h-screen w-full max-w-full bg-[var(--app-background)] text-[var(--text-primary)] overflow-x-clip overflow-y-hidden font-sans transition-colors">
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-[var(--overlay-scrim)] md:hidden transition-opacity duration-200"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Authoritative Desktop Collapsible Sidebar & Mobile Drawer */}
      <aside
        id="dashboard-sidebar-nav"
        aria-label="Primary dashboard sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-50 bg-[var(--sidebar-background)] text-[var(--text-primary)] border-r border-[var(--border-default)] transform transition-[width,transform] duration-200 ease-out motion-reduce:transition-none md:relative md:translate-x-0 flex flex-col shrink-0 select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:pr-0",
          isSidebarOpen ? "translate-x-0" : "-translate-x-full",
          isCollapsed ? "w-[min(288px,85vw)] md:w-[72px]" : "w-[min(288px,85vw)] md:w-[248px] lg:w-[264px]"
        )}
      >
        <div className="flex flex-col h-full min-h-0 bg-[var(--sidebar-background)]">

          {/* Sidebar Header: Brand + Desktop Collapse Toggle + Mobile Close */}
          <div className={cn(
            "flex items-center h-16 sm:h-[70px] border-b border-[var(--border-default)] bg-[var(--sidebar-background)] shrink-0 transition-[padding] duration-200 ease-out",
            isCollapsed ? "px-4 md:px-0 md:justify-center" : "justify-between px-4"
          )}>
            {/* Expanded Desktop & Mobile view */}
            <div className={cn("flex items-center justify-between gap-2 w-full", isCollapsed && "md:hidden")}>
              <NavLink
                to={isTechnicianRole ? '/technician/overview' : '/dashboard'}
                className="flex items-center gap-2.5 min-w-0 group rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                aria-label="MTS Lab Dashboard"
                onClick={() => setIsSidebarOpen(false)}
              >
              <BrandLogo
                variant="icon"
                size="md"
                linkTo={null}
                imgClassName="w-8 h-8 drop-shadow-sm group-hover:scale-105 transition-transform duration-150"
              />
                <div className="min-w-0">
                  <span className="font-extrabold tracking-tight text-[var(--text-primary)] block truncate text-[15px] leading-tight">
                    MTS<span className="text-[var(--brand)] font-bold ml-1">LAB</span>
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--ink-2)] uppercase tracking-[0.1em] block mt-0.5 truncate">
                    Repair Systems
                  </span>
                </div>
              </NavLink>

              <div className="flex items-center gap-1 shrink-0">
                {/* Desktop Collapse Toggle */}
                <Tooltip
                  content={
                    <span className="inline-flex items-center">
                      <span>Collapse sidebar</span>
                      <TooltipShortcut keys={`${modKey}+[`} />
                    </span>
                  }
                  side="right"
                  sideOffset={10}
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    className="hidden md:flex h-8 w-8 rounded-lg bg-transparent hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    onClick={toggleSidebarCollapse}
                    aria-label="Collapse sidebar navigation"
                  >
                    <PanelLeftClose className="h-4 w-4 shrink-0" />
                  </Button>
                </Tooltip>

                {/* Mobile Close Button */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden h-11 w-11 min-h-[44px] min-w-[44px] rounded-xl bg-transparent hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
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
                        className="cursor-pointer group flex items-center justify-center w-11 h-11 rounded-xl bg-transparent hover:bg-[var(--surface-hover)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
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
                    className="font-semibold"
                  >
                    MTS Lab Repair Systems
                  </TooltipContent>
                </Tooltip>
              </div>
            )}
          </div>

          {/* Collapsed Desktop Rail Expand Trigger */}
          {isCollapsed && (
            <div className="hidden md:flex items-center justify-center pt-2 pb-1.5 border-b border-[var(--border-subtle)] bg-[var(--sidebar-background)] shrink-0">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-11 rounded-lg bg-transparent hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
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
                  className="font-semibold"
                >
                  <span>Expand sidebar</span>
                  <TooltipShortcut keys={`${modKey}+[`} />
                </TooltipContent>
              </Tooltip>
            </div>
          )}

          {/* Sidebar Navigation — Tokenized Surface with Subtle Hover & Active Rounded Highlight */}
          <nav
            ref={sidebarNavRef}
            aria-label="Dashboard navigation sections"
            className={cn(
              "flex-1 min-h-0 mts-sidebar-scroll bg-[var(--sidebar-background)] py-3",
              isCollapsed ? "px-2 space-y-2.5" : "px-2.5 space-y-4"
            )}
          >
            {groupedNavSections.map((section, sectionIdx) => (
              <div key={section.group} className="space-y-1">
                {/* Group Heading in Expanded & Mobile Modes */}
                <div className={cn("px-3 pb-1", isCollapsed && "md:hidden")}>
                  <p className="text-[11px] font-semibold text-[var(--ink-2)] uppercase tracking-[0.06em]">
                    {section.group}
                  </p>
                </div>

                {/* Subtle Centered Group Divider in Collapsed Desktop Mode */}
                {isCollapsed && sectionIdx > 0 && (
                  <div
                    aria-hidden="true"
                    className="hidden md:block h-px w-6 mx-auto my-2 bg-[var(--border-default)]"
                  />
                )}

                {section.items.map((item: any) => {
                  const alertCount = resolveBadgeCountForNavItem(item.name, badgeCounts, normalizedRole);
                  const badgeTone = item.name === 'Transfers' ? 'amber' : 'crimson';
                  const active = isLinkActive(item);
                  const tooltipLabel = getFeatureTooltip(item);
                  const hasChildren = Array.isArray(item.children) && item.children.length > 0;

                  const submenuKey = item.submenuKey || item.path;
                  const isSubmenuOpen = submenuKey === 'shop' ? isShopMenuOpen : isRevenueMenuOpen;
                  const toggleSubmenu = () => {
                    if (submenuKey === 'shop') {
                      setIsShopMenuOpen((prev) => !prev);
                    } else {
                      setIsRevenueMenuOpen((prev) => !prev);
                    }
                  };

                  const childSubGroups: Array<{ title: string | null; children: any[] }> = [];
                  if (hasChildren) {
                    item.children.forEach((child: any) => {
                      const groupTitle = child.subGroup || null;
                      const last = childSubGroups[childSubGroups.length - 1];
                      if (!last || last.title !== groupTitle) {
                        childSubGroups.push({ title: groupTitle, children: [child] });
                      } else {
                        last.children.push(child);
                      }
                    });
                  }

                  const renderExpandedSubmenu = () => {
                    if (!hasChildren) return null;
                    return (
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={toggleSubmenu}
                          aria-expanded={isSubmenuOpen}
                          aria-controls={submenuKey === 'shop' ? 'shop-management-sidebar-submenu' : 'revenue-hub-sidebar-submenu'}
                          className={cn(
                            "relative w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-[13px] transition-colors duration-150 ease-out group min-h-[44px] md:min-h-[40px] cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]",
                            active
                              ? "bg-[var(--brand-soft)] text-[var(--brand)] font-semibold"
                              : "bg-transparent text-[var(--ink-2)] font-medium hover:bg-[var(--raised)] hover:text-[var(--ink)]"
                          )}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <item.icon
                              strokeWidth={1.75}
                              className={cn(
                                "h-[18px] w-[18px] shrink-0 transition-colors",
                                active
                                  ? "text-[var(--brand)]"
                                  : "text-[var(--ink-2)] group-hover:text-[var(--ink)]"
                              )}
                            />
                            <span className="truncate">{item.name}</span>
                          </span>
                          <ChevronDown
                            className={cn(
                              "h-4 w-4 shrink-0 transition-transform duration-150",
                              isSubmenuOpen ? "rotate-0" : "-rotate-90",
                              active ? "text-[var(--brand)]" : "text-[var(--ink-2)]"
                            )}
                          />
                        </button>

                        {isSubmenuOpen && (
                          submenuKey === 'shop' ? (
                            <div
                              id="shop-management-sidebar-submenu"
                              role="region"
                              aria-label={`${item.name} sections`}
                              className="ml-3 pl-2.5 border-l border-[var(--border-default)] space-y-2 py-1"
                            >
                              {childSubGroups.map((subGroup, sgIdx) => (
                                <div key={subGroup.title || `sg-${sgIdx}`} className="space-y-0.5">
                                  {subGroup.title && (
                                    <p className="px-2 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-2)]">
                                      {subGroup.title}
                                    </p>
                                  )}
                                  {subGroup.children.map((child: any) => {
                                    const childActive = isDashboardNavItemActive(
                                      child.path,
                                      location.pathname,
                                      normalizedRole
                                    );
                                    const ChildIcon = child.icon;
                                    return (
                                      <NavLink
                                        key={child.path}
                                        to={child.path}
                                        aria-current={childActive ? 'page' : undefined}
                                        onClick={() => setIsSidebarOpen(false)}
                                        className={cn(
                                          "relative flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[12px] leading-snug transition-colors duration-150 ease-out group min-h-[40px] md:min-h-[34px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]",
                                          childActive
                                            ? "bg-[var(--brand-soft)] text-[var(--brand)] font-semibold"
                                            : "bg-transparent text-[var(--ink-2)] font-medium hover:bg-[var(--raised)] hover:text-[var(--ink)]"
                                        )}
                                      >
                                        <span className="flex items-center gap-2 min-w-0 flex-1">
                                          <ChildIcon
                                            strokeWidth={1.75}
                                            className={cn(
                                              "h-3.5 w-3.5 shrink-0 transition-colors",
                                              childActive
                                                ? "text-[var(--brand)]"
                                                : "text-[var(--ink-2)] group-hover:text-[var(--ink)]"
                                            )}
                                          />
                                          <span className="break-words min-w-0">{child.name}</span>
                                        </span>
                                        {child.phase && child.phase > 1 && !child.isImplemented && (
                                          <span className="text-[11px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-[var(--raised)] text-[var(--ink-2)] shrink-0">
                                            P{child.phase}
                                          </span>
                                        )}
                                      </NavLink>
                                    );
                                  })}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div
                              id="revenue-hub-sidebar-submenu"
                              role="region"
                              aria-label={`${item.name} sections`}
                              className="ml-3 pl-2.5 border-l border-[var(--border-default)] space-y-2 py-1"
                            >
                              {childSubGroups.map((subGroup, sgIdx) => (
                                <div key={subGroup.title || `sg-${sgIdx}`} className="space-y-0.5">
                                  {subGroup.title && (
                                    <p className="px-2 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-2)]">
                                      {subGroup.title}
                                    </p>
                                  )}
                                  {subGroup.children.map((child: any) => {
                                    const childActive = isDashboardNavItemActive(
                                      child.path,
                                      location.pathname,
                                      normalizedRole
                                    );
                                    const ChildIcon = child.icon;
                                    return (
                                      <NavLink
                                        key={child.path}
                                        to={child.path}
                                        aria-current={childActive ? 'page' : undefined}
                                        onClick={() => setIsSidebarOpen(false)}
                                        className={cn(
                                          "relative flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[12px] leading-snug transition-colors duration-150 ease-out group min-h-[40px] md:min-h-[34px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]",
                                          childActive
                                            ? "bg-[var(--brand-soft)] text-[var(--brand)] font-semibold"
                                            : "bg-transparent text-[var(--ink-2)] font-medium hover:bg-[var(--raised)] hover:text-[var(--ink)]"
                                        )}
                                      >
                                        <span className="flex items-center gap-2 min-w-0 flex-1">
                                          <ChildIcon
                                            strokeWidth={1.75}
                                            className={cn(
                                              "h-3.5 w-3.5 shrink-0 transition-colors",
                                              childActive
                                                ? "text-[var(--brand)]"
                                                : "text-[var(--ink-2)] group-hover:text-[var(--ink)]"
                                            )}
                                          />
                                          <span className="break-words min-w-0">{child.name}</span>
                                        </span>
                                      </NavLink>
                                    );
                                  })}
                                </div>
                              ))}
                            </div>
                          )
                        )}
                      </div>
                    );
                  };

                  // When collapsed on desktop: Display centered feature icons with portaled right tooltips / flyout
                  if (isCollapsed) {
                    const isFlyoutOpen = openCollapsedFlyout === submenuKey;
                    const flyoutMenuInner = (
                      <>
                        <DropdownMenuGroup>
                          <DropdownMenuLabel className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--ink-2)] flex items-center justify-between gap-2">
                            <span>{item.name}</span>
                            <span className="text-[11px] font-semibold normal-case tracking-normal opacity-80">
                              {item.children?.length ?? 0} sections
                            </span>
                          </DropdownMenuLabel>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator className="my-1 bg-[var(--border-default)]" />
                        <div className="space-y-1.5 max-h-[75dvh] overflow-y-auto pr-0.5">
                          {childSubGroups.map((subGroup, sgIdx) => (
                            <div key={subGroup.title || `fly-${sgIdx}`} className="space-y-0.5">
                              {subGroup.title && (
                                <p className="px-2.5 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-2)]">
                                  {subGroup.title}
                                </p>
                              )}
                              {subGroup.children.map((child: any) => {
                                const childActive = isDashboardNavItemActive(
                                  child.path,
                                  location.pathname,
                                  normalizedRole
                                );
                                const ChildIcon = child.icon;
                                return (
                                  <DropdownMenuItem
                                    key={child.path}
                                    onClick={() => {
                                      clearFlyoutTimer();
                                      setOpenCollapsedFlyout(null);
                                      navigate(child.path);
                                    }}
                                    className={cn(
                                      "relative flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] text-[12.5px] cursor-pointer transition-colors",
                                      childActive
                                        ? "bg-[var(--brand-soft)] text-[var(--brand)] font-semibold"
                                        : "text-[var(--ink-2)] font-medium hover:bg-[var(--raised)] hover:text-[var(--ink)]"
                                    )}
                                  >
                                    <ChildIcon
                                      className={cn(
                                        "h-4 w-4 shrink-0",
                                        childActive ? "text-[var(--brand)]" : "text-[var(--ink-2)]"
                                      )}
                                    />
                                    <span className="flex-1 leading-snug">{child.name}</span>
                                    {child.phase && child.phase > 1 && !child.isImplemented && (
                                      <span className="text-[11px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-[var(--raised)] text-[var(--ink-2)] shrink-0">
                                        P{child.phase}
                                      </span>
                                    )}
                                    {childActive && (
                                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />
                                    )}
                                  </DropdownMenuItem>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </>
                    );
                    return (
                      <div key={item.path} className="relative">
                        {/* Collapsed desktop item */}
                        <div className="hidden md:block">
                          {hasChildren ? (
                            <DropdownMenu
                              open={isFlyoutOpen}
                              onOpenChange={(open) => {
                                clearFlyoutTimer();
                                setOpenCollapsedFlyout(open ? submenuKey : null);
                              }}
                            >
                              <DropdownMenuTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-label={tooltipLabel}
                                    aria-expanded={isFlyoutOpen}
                                    aria-current={active ? 'page' : undefined}
                                    onMouseEnter={() => openCollapsedFlyoutMenu(submenuKey)}
                                    onMouseLeave={() => scheduleCloseCollapsedFlyout(submenuKey)}
                                    className={cn(
                                      "relative flex items-center justify-center w-11 h-10 mx-auto rounded-[10px] transition-colors duration-150 ease-out cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]",
                                      active
                                        ? "bg-[var(--brand-soft)] text-[var(--brand)] font-semibold"
                                        : "bg-transparent text-[var(--ink-2)] hover:bg-[var(--raised)] hover:text-[var(--ink)]"
                                    )}
                                  >
                                    <item.icon
                                      strokeWidth={1.75}
                                      className={cn(
                                        "h-[18px] w-[18px] shrink-0 transition-colors duration-150",
                                        active
                                          ? "text-[var(--brand)]"
                                          : "text-[var(--ink-2)] group-hover:text-[var(--ink)]"
                                      )}
                                    />
                                  </button>
                                }
                              />
                              {submenuKey === 'shop' ? (
                                <DropdownMenuContent
                                  side="right"
                                  sideOffset={14}
                                  align="start"
                                  data-testid="collapsed-shop-flyout"
                                  onMouseEnter={() => openCollapsedFlyoutMenu(submenuKey)}
                                  onMouseLeave={() => scheduleCloseCollapsedFlyout(submenuKey)}
                                  className="w-72 max-w-[calc(100vw-88px)] rounded-2xl p-1.5 border border-[var(--border-default)] bg-[var(--modal-surface)] text-[var(--text-primary)] mts-popover-shadow"
                                >
                                  {flyoutMenuInner}
                                </DropdownMenuContent>
                              ) : (
                                <DropdownMenuContent
                                  side="right"
                                  sideOffset={14}
                                  align="start"
                                  data-testid="collapsed-revenue-flyout"
                                  onMouseEnter={() => openCollapsedFlyoutMenu(submenuKey)}
                                  onMouseLeave={() => scheduleCloseCollapsedFlyout(submenuKey)}
                                  className="w-72 max-w-[calc(100vw-88px)] rounded-2xl p-1.5 border border-[var(--border-default)] bg-[var(--modal-surface)] text-[var(--text-primary)] mts-popover-shadow"
                                >
                                  {flyoutMenuInner}
                                </DropdownMenuContent>
                              )}
                            </DropdownMenu>
                          ) : (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <NavLink
                                    to={item.path}
                                    aria-current={active ? 'page' : undefined}
                                    className={cn(
                                      "relative flex items-center justify-center w-11 h-10 mx-auto rounded-[10px] transition-colors duration-150 ease-out cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]",
                                      active
                                        ? "bg-[var(--brand-soft)] text-[var(--brand)] font-semibold"
                                        : "bg-transparent text-[var(--ink-2)] hover:bg-[var(--raised)] hover:text-[var(--ink)]"
                                    )}
                                    aria-label={tooltipLabel}
                                  >
                                    <item.icon
                                      strokeWidth={1.75}
                                      className={cn(
                                        "h-[18px] w-[18px] shrink-0 transition-colors duration-150",
                                        active
                                          ? "text-[var(--brand)]"
                                          : "text-[var(--ink-2)] group-hover:text-[var(--ink)]"
                                      )}
                                    />
                                    <NavCountBadge count={alertCount} variant="collapsed" tone={badgeTone} />
                                  </NavLink>
                                }
                              />
                              <TooltipContent
                                side="right"
                                sideOffset={14}
                                className="font-semibold"
                              >
                                <div className="flex items-center gap-2">
                                  <span>{tooltipLabel}</span>
                                  <NavCountBadge count={alertCount} variant="tooltip" tone={badgeTone} />
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>

                        {/* Mobile drawer rendering (active 10px rounded rectangle with 44px touch target) */}
                        <div className="md:hidden">
                          {hasChildren ? (
                            renderExpandedSubmenu()
                          ) : (
                            <NavLink
                              to={item.path}
                              aria-current={active ? 'page' : undefined}
                              className={cn(
                                "relative flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-[13px] transition-colors duration-150 ease-out group min-h-[44px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]",
                                active
                                  ? "bg-[var(--brand-soft)] text-[var(--brand)] font-semibold"
                                  : "bg-transparent text-[var(--ink-2)] font-medium hover:bg-[var(--raised)] hover:text-[var(--ink)]"
                              )}
                              onClick={() => setIsSidebarOpen(false)}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <item.icon
                                  strokeWidth={1.75}
                                  className={cn(
                                    "h-[18px] w-[18px] shrink-0 transition-colors",
                                    active
                                      ? "text-[var(--brand)]"
                                      : "text-[var(--ink-2)] group-hover:text-[var(--ink)]"
                                  )}
                                />
                                <span className="truncate">{item.name}</span>
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <NavCountBadge count={alertCount} variant="default" tone={badgeTone} />
                                {item.path.includes('new') && (
                                  <Plus className={cn("h-3.5 w-3.5 shrink-0 transition-opacity", active ? "text-[var(--brand)] opacity-95" : "text-[var(--ink-2)] opacity-75 group-hover:opacity-100")} />
                                )}
                              </div>
                            </NavLink>
                          )}
                        </div>
                      </div>
                    );
                  }

                  // Normal expanded rendering (Desktop Expanded + Mobile Drawer)
                  if (hasChildren) {
                    return <div key={item.path}>{renderExpandedSubmenu()}</div>;
                  }

                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        "relative flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-[13px] transition-colors duration-150 ease-out group min-h-[44px] md:min-h-[40px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]",
                        active
                          ? "bg-[var(--brand-soft)] text-[var(--brand)] font-semibold"
                          : "bg-transparent text-[var(--ink-2)] font-medium hover:bg-[var(--raised)] hover:text-[var(--ink)]"
                      )}
                      onClick={() => setIsSidebarOpen(false)}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <item.icon
                          strokeWidth={1.75}
                          className={cn(
                            "h-[18px] w-[18px] shrink-0 transition-colors",
                            active
                              ? "text-[var(--brand)]"
                              : "text-[var(--ink-2)] group-hover:text-[var(--ink)]"
                          )}
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <NavCountBadge count={alertCount} variant="default" tone={badgeTone} />
                        {item.path.includes('new') && (
                          <Plus className={cn("h-3.5 w-3.5 shrink-0 transition-opacity", active ? "text-[var(--brand)] opacity-95" : "text-[var(--ink-2)] opacity-75 group-hover:opacity-100")} />
                        )}
                      </div>
                    </NavLink>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Anchored Bottom Profile & Logout Area */}
          <div className="shrink-0 border-t border-[var(--border-default)] bg-[var(--sidebar-background)]">
            {isCollapsed ? (
              <div className="hidden md:flex flex-col items-center gap-1.5 py-2.5 px-2">
                {/* User Avatar with Tooltip */}
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        onClick={() => navigate('/dashboard/settings')}
                        className="rounded-[10px] bg-transparent hover:bg-[var(--surface-hover)] p-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] cursor-pointer group transition-colors"
                        aria-label={`Account Settings: ${user?.name || 'Staff'}`}
                      >
                        <Avatar className="h-9 w-9 border border-[var(--border-default)] font-semibold overflow-hidden rounded-[10px] transition-transform duration-150 group-hover:scale-105">
                          {user?.profileImage ? (
                            <AvatarImage src={user.profileImage} className="object-cover" />
                          ) : null}
                          <AvatarFallback className="bg-[var(--brand-fill)] text-[var(--on-brand)] text-xs font-semibold">
                            {user?.name ? user.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() : 'U'}
                          </AvatarFallback>
                        </Avatar>
                      </button>
                    }
                  />
                  <TooltipContent
                    side="right"
                    sideOffset={14}
                    className="flex-col items-start gap-0.5 py-1.5"
                  >
                    <div className="font-semibold">{user?.name || 'Staff'}</div>
                    <div className="text-[11px] opacity-80">{roleInfo.label} · Settings</div>
                  </TooltipContent>
                </Tooltip>

                {/* Logout Button with Tooltip */}
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-10 w-11 rounded-[10px] bg-transparent hover:bg-[var(--status-danger-bg)] text-[var(--text-secondary)] hover:text-[var(--status-danger)] shrink-0 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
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
                    className="font-semibold"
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
                className="w-full flex items-center gap-2.5 px-2.5 py-2 min-h-[44px] rounded-[10px] bg-transparent hover:bg-[var(--surface-hover)] transition-colors text-left cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <Avatar className="h-8 w-8 border border-[var(--border-default)] font-semibold overflow-hidden rounded-[10px] shrink-0">
                  {user?.profileImage ? (
                    <AvatarImage src={user.profileImage} className="object-cover" />
                  ) : null}
                  <AvatarFallback className="bg-[var(--brand-fill)] text-[var(--on-brand)] text-[11px] font-semibold">
                    {user?.name ? user.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() : 'U'}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--text-primary)] truncate leading-tight">
                    {user?.name || 'Staff User'}
                  </p>
                  <p className="text-[11px] font-medium text-[var(--ink-2)] truncate mt-0.5 uppercase tracking-[0.06em]">
                    {roleInfo.label}
                  </p>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0 transition-colors" />
              </button>

              <Button
                variant="ghost"
                className="w-full justify-start h-10 min-h-[44px] md:min-h-[38px] rounded-[10px] bg-transparent hover:bg-[var(--status-danger-bg)] text-[var(--text-secondary)] hover:text-[var(--status-danger)] font-medium text-[13px] gap-2.5 px-2.5 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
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
      <main className="flex-1 flex flex-col min-w-0 max-w-full bg-[var(--workspace-background)] md:m-2 lg:m-2.5 xl:m-3 md:rounded-2xl md:mts-shell-card md:border border-[var(--border-default)] overflow-x-clip overflow-y-hidden relative transition-colors">
        {effectiveTheme === 'christmas' && (
          <Suspense fallback={null}>
            <ChristmasSnowfall variant="contained" />
          </Suspense>
        )}
        
        {/* Clean, Responsive Shared Dashboard Header */}
        <header className="pt-[env(safe-area-inset-top)] bg-[var(--surface-primary)] border-b border-[var(--border-default)] shrink-0 z-20 w-full min-w-0 max-w-full overflow-x-clip transition-colors">
          <div className="h-16 sm:h-[70px] flex items-center justify-between px-2.5 sm:px-4 md:px-5 xl:px-6 gap-1.5 sm:gap-2.5 lg:gap-3 w-full min-w-0">
          
          {/* Left: Mobile Drawer Trigger + Dynamic Active Module Title & Optional Breadcrumb */}
          <div className="flex items-center min-w-0 gap-1.5 sm:gap-3 flex-1">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden rounded-xl h-11 w-11 min-h-[44px] min-w-[44px] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={isSidebarOpen}
              aria-controls="dashboard-sidebar-nav"
            >
              <Menu className="h-5 w-5" />
            </Button>
            
            {/* Compact Mobile Logo Mark */}
            <NavLink to={isTechnicianRole ? '/technician/overview' : '/dashboard'} className="md:hidden flex items-center gap-1 font-black text-[var(--text-primary)] tracking-tight text-sm select-none shrink-0" aria-label="MTS Lab Dashboard">
              <BrandLogo
                variant="icon"
                size="xs"
                linkTo={null}
                imgClassName="w-6 h-6 sm:w-7 sm:h-7 drop-shadow-sm shrink-0"
              />
              <span className="hidden min-[360px]:inline text-[var(--border-default)] font-normal" aria-hidden="true">/</span>
            </NavLink>

            {/* Synchronized Page Title & Nested Route Breadcrumb */}
            <div className="min-w-0 flex flex-col justify-center flex-1">
              {activeRouteMeta.parentTitle && activeRouteMeta.parentPath && (
                <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)] leading-none mb-0.5 min-w-0">
                  <Link
                    to={activeRouteMeta.parentPath}
                    className="hover:text-[var(--text-primary)] transition-colors truncate"
                  >
                    {activeRouteMeta.parentTitle}
                  </Link>
                  <ChevronRight className="w-3 h-3 shrink-0 opacity-60" />
                  <span className="text-[var(--text-secondary)] truncate">
                    {activeRouteMeta.title}
                  </span>
                </nav>
              )}
              <h1
                data-testid="dashboard-header-title"
                className="font-extrabold tracking-tight text-[var(--text-primary)] text-[13px] min-[390px]:text-sm sm:text-base lg:text-lg leading-tight truncate"
              >
                {activeRouteMeta.title}
              </h1>
            </div>
          </div>

          {/* Right: Quick Search + Help + Festival Indicator + Theme Selector + Notifications + User Account */}
          <div className="flex items-center justify-end gap-1 sm:gap-1.5 lg:gap-2 min-w-0 shrink-0">
            {/* Quick Command Palette Trigger (Cmd+K) */}
            <Tooltip
              content={
                <span className="inline-flex items-center">
                  <span>Quick Search</span>
                  <span className="xl:hidden">
                    <TooltipShortcut keys={`${modKey}+K`} />
                  </span>
                </span>
              }
              side="bottom"
              sideOffset={8}
            >
              <button
                onClick={() => setIsCommandPaletteOpen(true)}
                className="hidden sm:flex items-center gap-2 h-9 lg:h-10 px-2.5 lg:px-3.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer shadow-[var(--shadow)] shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                aria-label="Open Command Palette"
              >
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                <span className={cn("hidden", isCollapsed ? "lg:inline" : "xl:inline")}>Quick Search...</span>
                <kbd className="hidden xl:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-md text-[var(--text-secondary)]">
                  ⌘K
                </kbd>
              </button>
            </Tooltip>

            {/* Mobile Command Palette Icon */}
            <Tooltip
              content={
                <span className="inline-flex items-center">
                  <span>Quick Search</span>
                  <TooltipShortcut keys={`${modKey}+K`} />
                </span>
              }
              side="bottom"
              sideOffset={8}
            >
              <button
                onClick={() => setIsCommandPaletteOpen(true)}
                className="sm:hidden flex items-center justify-center w-9 h-9 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-default)] cursor-pointer shadow-[var(--shadow)] shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                aria-label="Search"
              >
                <Search className="w-4 h-4 shrink-0" />
              </button>
            </Tooltip>

            {/* Help & Keyboard Shortcuts Trigger Button (moved inside Account Menu below sm to keep 375px-430px titles readable) */}
            <Tooltip
              content={
                <span className="inline-flex items-center">
                  <span>Help &amp; Shortcuts</span>
                  <TooltipShortcut keys={`${modKey}+/`} />
                </span>
              }
              side="bottom"
              sideOffset={8}
            >
              <button
                onClick={() => setIsShortcutsOpen(true)}
                className="hidden sm:flex items-center justify-center w-9 h-9 lg:w-10 lg:h-10 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shadow-[var(--shadow)] shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                aria-label="Workspace Help and Shortcuts"
              >
                <HelpCircle className="w-4 h-4 shrink-0" />
              </button>
            </Tooltip>
            
            {/* Global Festival Mode Indicator (Active) */}
            {isFestivalEnforced && (() => {
              const festivalMeta = getFestivalBadgeMeta(globalTheme.activeFestival);
              const FestivalIcon = festivalMeta.icon;
              return (
                <Tooltip
                  content={`${globalTheme.activeFestival.replace(/-/g, ' ').toUpperCase()} theme active globally`}
                  side="bottom"
                  sideOffset={8}
                  maxWidth={260}
                >
                  <div
                    data-testid="header-festival-badge"
                    className={cn(
                      "hidden xl:flex items-center gap-1.5 h-9 lg:h-10 px-3 rounded-xl text-xs font-bold border transition-colors select-none shrink-0",
                      festivalMeta.badgeClassName
                    )}
                  >
                    <FestivalIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="uppercase tracking-wider font-bold text-[11px]">
                      {festivalMeta.label}
                    </span>
                  </div>
                </Tooltip>
              );
            })()}

            {/* Local Preview Active Indicator (Super Admin) */}
            {previewFestival && (
              <div className="hidden lg:flex items-center gap-1.5 h-9 lg:h-10 px-2.5 bg-[var(--brand-soft)] border border-[var(--line)] rounded-xl text-xs font-bold text-[var(--brand)] shrink-0">
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span>Preview: {previewFestival.replace(/-/g, ' ').toUpperCase()}</span>
                <Tooltip content="Close preview" side="bottom" sideOffset={8}>
                  <button 
                    onClick={() => setPreviewFestival(null)} 
                    className="ml-1 text-[11px] uppercase font-bold underline hover:opacity-80 cursor-pointer"
                  >
                    Exit
                  </button>
                </Tooltip>
              </div>
            )}

            {/* Authoritative Global Theme Selector Dropdown */}
            <DropdownMenu>
              <Tooltip
                content={
                  isFestivalEnforced && !supportsAppearanceSwitch
                    ? "Festival theme active (Admin enforced)"
                    : isNightMode
                    ? "Appearance: Night (Click to switch)"
                    : isDarkMode
                    ? "Appearance: Dark (Click to switch)"
                    : "Appearance: Light (Click to switch)"
                }
                side="bottom"
                sideOffset={8}
              >
                <DropdownMenuTrigger
                  aria-label="Select Color Theme"
                  className="outline-none relative rounded-xl h-9 w-9 lg:h-10 lg:w-10 bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-default)] flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  {isFestivalEnforced && !supportsAppearanceSwitch ? (
                    <Palette className="h-4 w-4 text-[var(--warn)]" />
                  ) : isNightMode ? (
                    <MoonStar className="h-4 w-4 text-[var(--brand)]" />
                  ) : isDarkMode ? (
                    <Moon className="h-4 w-4 text-[var(--brand)]" />
                  ) : (
                    <Sun className="h-4 w-4 text-[var(--warn)]" />
                  )}
                </DropdownMenuTrigger>
              </Tooltip>

              <DropdownMenuContent
                className="w-56 max-w-[calc(100vw-24px)] rounded-2xl p-2 mts-popover-shadow border border-[var(--border-default)] bg-[var(--modal-surface)] text-[var(--text-primary)]"
                align="end"
                sideOffset={8}
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="px-2 py-1.5 text-xs font-bold text-[var(--ink-2)] uppercase tracking-wider">
                    Theme
                  </DropdownMenuLabel>
                </DropdownMenuGroup>

                {isFestivalEnforced && (
                  <div className="p-2 mb-1.5 rounded-xl bg-[var(--warn-soft)] text-[11px] text-[var(--warn)] font-medium leading-relaxed">
                    <strong>{globalTheme.activeFestival.replace(/-/g, ' ').toUpperCase()}</strong> is active globally.{' '}
                    {supportsAppearanceSwitch
                      ? 'Switch Light, Dark, Night, or System appearance below.'
                      : 'Active across all staff workstations.'}
                  </div>
                )}

                <DropdownMenuGroup className="space-y-0.5">
                  <DropdownMenuItem
                    onClick={() => setUserPreference('light')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-semibold text-xs gap-2.5 cursor-pointer hover:bg-[var(--surface-hover)]",
                      userPreference === 'light' && (!isFestivalEnforced || supportsAppearanceSwitch) && "bg-[var(--brand-soft)] text-[var(--brand)]"
                    )}
                  >
                    <Sun className="h-4 w-4 text-[var(--warn)]" />
                    <span className="flex-1">Light</span>
                    {userPreference === 'light' && (!isFestivalEnforced || supportsAppearanceSwitch) && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => setUserPreference('dark')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-semibold text-xs gap-2.5 cursor-pointer hover:bg-[var(--surface-hover)]",
                      userPreference === 'dark' && (!isFestivalEnforced || supportsAppearanceSwitch) && "bg-[var(--brand-soft)] text-[var(--brand)]"
                    )}
                  >
                    <Moon className="h-4 w-4 text-[var(--brand)]" />
                    <span className="flex-1">Dark</span>
                    {userPreference === 'dark' && (!isFestivalEnforced || supportsAppearanceSwitch) && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => setUserPreference('system')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-semibold text-xs gap-2.5 cursor-pointer hover:bg-[var(--surface-hover)]",
                      userPreference === 'system' && (!isFestivalEnforced || supportsAppearanceSwitch) && "bg-[var(--brand-soft)] text-[var(--brand)]"
                    )}
                  >
                    <Laptop className="h-4 w-4 text-[var(--ink-2)]" />
                    <span className="flex-1">System</span>
                    {userPreference === 'system' && (!isFestivalEnforced || supportsAppearanceSwitch) && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />

                  <DropdownMenuItem
                    onClick={() => setUserPreference('global')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-medium text-xs gap-2.5 cursor-pointer hover:bg-[var(--surface-hover)]",
                      userPreference === 'global' && "bg-[var(--brand-soft)] text-[var(--brand)]"
                    )}
                  >
                    <Palette className="h-4 w-4 text-[var(--ink-2)]" />
                    <span className="flex-1">Follow Global</span>
                    {userPreference === 'global' && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => setUserPreference('neutral-default')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-medium text-xs gap-2.5 cursor-pointer hover:bg-[var(--surface-hover)]",
                      userPreference === 'neutral-default' && !isFestivalEnforced && "bg-[var(--brand-soft)] text-[var(--brand)]"
                    )}
                  >
                    <Sun className="h-4 w-4 text-[var(--ink-2)]" />
                    <span className="flex-1">Neutral Default</span>
                    {userPreference === 'neutral-default' && !isFestivalEnforced && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => setUserPreference('night')}
                    className={cn(
                      "rounded-xl h-9 px-2.5 font-medium text-xs gap-2.5 cursor-pointer hover:bg-[var(--surface-hover)]",
                      userPreference === 'night' && (!isFestivalEnforced || supportsAppearanceSwitch) && "bg-[var(--brand-soft)] text-[var(--brand)]"
                    )}
                  >
                    <MoonStar className="h-4 w-4 text-[var(--brand)]" />
                    <span className="flex-1">Night Mode</span>
                    {userPreference === 'night' && (!isFestivalEnforced || supportsAppearanceSwitch) && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
                  </DropdownMenuItem>
                </DropdownMenuGroup>

                {isSuperAdmin && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => navigate('/dashboard/theme-controller')}
                      className="rounded-xl h-9 px-2.5 font-semibold text-xs gap-2 text-[var(--brand)] hover:bg-[var(--brand-soft)] cursor-pointer"
                    >
                      <Palette className="h-3.5 w-3.5" />
                      <span>Theme Controller Hub</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Background Export Jobs Tray (visible when exports are queued/ready) */}
            <BackgroundJobsTray />

            {/* Notification Bell Dropdown */}
            <DropdownMenu>
              <Tooltip
                content={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
                side="bottom"
                sideOffset={8}
              >
                <DropdownMenuTrigger
                  aria-label={`View notifications (${unreadCount} unread)`}
                  className="outline-none relative rounded-xl h-9 w-9 lg:h-10 lg:w-10 bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-default)] flex items-center justify-center transition-colors cursor-pointer shadow-[var(--shadow)] shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <Bell className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
                  <NavCountBadge count={unreadCount} variant="bell" maxDisplay={99} />
                </DropdownMenuTrigger>
              </Tooltip>
              
              <DropdownMenuContent 
                className="w-[calc(100vw-24px)] max-w-sm sm:w-96 rounded-2xl p-0 mts-popover-shadow border border-[var(--border-default)] bg-[var(--modal-surface)] text-[var(--text-primary)] overflow-hidden" 
                align="end"
                sideOffset={8}
              >
                <div className="flex items-center justify-between p-3.5 sm:p-4 bg-[var(--surface-secondary)] border-b border-[var(--border-default)]">
                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-1.5">
                      <span>Notifications</span>
                      {unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-[var(--status-danger-bg)] text-[var(--status-danger)]">
                          {unreadCount}
                        </span>
                      )}
                    </h4>
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      {isBellInitialLoading
                        ? 'Loading alerts...'
                        : notificationsError && (!Array.isArray(notifications) || notifications.length === 0)
                        ? "Couldn't load alerts"
                        : unreadCount === 0
                        ? 'No new unread alerts'
                        : `${unreadCount} unread update${unreadCount > 1 ? 's' : ''}`}
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={handleMarkAllRead}
                      className="h-7 px-2 text-xs font-bold text-[var(--accent-primary)] hover:bg-[var(--accent-subtle)] flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <CheckCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Mark read</span>
                    </Button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                  {isBellInitialLoading ? (
                    <SkeletonRegion label="Loading notifications..." ariaLabel="Loading notifications queue">
                      <SkeletonList rows={4} hasHeader={false} compact className="border-0 shadow-none bg-transparent" />
                    </SkeletonRegion>
                  ) : notificationsError && (!Array.isArray(notifications) || notifications.length === 0) ? (
                    <div className="p-3 sm:p-4">
                      <ErrorState
                        compact
                        title="Couldn't load notifications"
                        message={notificationsError.message}
                        onRetry={notificationsError.forbidden ? undefined : () => void refreshBadges({ force: true })}
                      />
                    </div>
                  ) : !Array.isArray(notifications) || notifications.length === 0 ? (
                    <div className="p-8 text-center text-[var(--text-muted)]">
                      <CircleCheck className="w-8 h-8 mx-auto text-[var(--status-success)] mb-2 opacity-80" />
                      <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">All caught up!</p>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">No notifications recorded in your queue.</p>
                    </div>
                  ) : (
                    <>
                      {notificationsError && (
                        <div className="p-2.5 border-b border-[var(--border-subtle)]">
                          <ErrorState
                            inline
                            title="Couldn't refresh notifications"
                            message={notificationsError.message}
                            onRetry={notificationsError.forbidden ? undefined : () => void refreshBadges({ force: true })}
                          />
                        </div>
                      )}
                      {notifications.map((n) => {
                      const isUnread = !n.isRead && !n.read;
                      return (
                        <div 
                          key={n.id}
                          onClick={() => handleNotificationClick(n)}
                          className={cn(
                            "p-3 sm:p-3.5 hover:bg-[var(--surface-hover)] cursor-pointer transition-colors flex items-start gap-2.5 sm:gap-3",
                            isUnread && "bg-[var(--accent-subtle)]"
                          )}
                        >
                          <div className={cn(
                            "w-2 h-2 rounded-full shrink-0 mt-1.5",
                            isUnread ? "bg-[var(--accent-primary)]" : "bg-transparent"
                          )} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">{n.title}</p>
                              {n.createdAt && (
                                <span className="text-[10px] text-[var(--text-muted)] font-medium shrink-0">
                                  {format(new Date(n.createdAt), 'dd MMM • HH:mm')}
                                </span>
                              )}
                            </div>
                            {n.priority && (
                              <span className={cn(
                                "inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide px-2 py-0.5 rounded-full mb-1",
                                n.priority === 'URGENT' && "bg-[var(--bad-soft)] text-[var(--bad)]",
                                n.priority === 'HIGH' && "bg-[var(--warn-soft)] text-[var(--warn)]",
                                n.priority === 'MEDIUM' && "bg-[var(--info-soft)] text-[var(--info)]",
                                n.priority === 'NORMAL' && "bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]"
                              )}>
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "w-1.5 h-1.5 rounded-full shrink-0",
                                    n.priority === 'URGENT' && "bg-[var(--bad)]",
                                    n.priority === 'HIGH' && "bg-[var(--warn)]",
                                    n.priority === 'MEDIUM' && "bg-[var(--info)]",
                                    n.priority === 'NORMAL' && "bg-[var(--ink-2)]"
                                  )}
                                />
                                {n.priority}
                              </span>
                            )}
                            <p className="text-xs text-[var(--text-secondary)] font-medium line-clamp-2">{n.message}</p>
                          </div>
                        </div>
                      );
                    })}
                    </>
                  )}
                </div>

                {isSuperAdmin && (
                  <div className="p-2 border-t border-[var(--border-default)] bg-[var(--surface-secondary)]">
                    <Button 
                      variant="ghost" 
                      onClick={() => navigate('/dashboard/super-admin')}
                      className="w-full h-8 text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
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
                className="outline-none flex items-center gap-2 h-9 lg:h-10 p-1 sm:px-2 lg:pr-2.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-default)] transition-all cursor-pointer group shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <div className="relative">
                  <Avatar className="h-7 w-7 lg:h-7.5 lg:w-7.5 border border-[var(--border-default)] font-bold overflow-hidden rounded-lg shrink-0">
                    {user?.profileImage ? (
                      <AvatarImage src={user.profileImage} className="object-cover" />
                    ) : null}
                    <AvatarFallback className="bg-[var(--brand-fill)] text-[var(--on-brand)] font-extrabold text-[11px] sm:text-xs">
                      {user?.name ? user.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'U'}
                    </AvatarFallback>
                  </Avatar>
                </div>
                
                {/* Name and Role on Desktop */}
                <div
                  className={cn(
                    "hidden sm:flex flex-col items-start text-left min-w-0",
                    isCollapsed
                      ? "max-w-[105px] lg:max-w-[140px] xl:max-w-[160px]"
                      : "md:hidden lg:flex lg:max-w-[120px] xl:max-w-[160px]"
                  )}
                >
                  <span className="text-xs font-extrabold text-[var(--text-primary)] truncate w-full leading-tight">
                    {user?.name || 'Staff User'}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--ink-2)] uppercase tracking-wider truncate w-full leading-none mt-0.5">
                    {roleInfo.label}
                  </span>
                </div>

                <ChevronDown className="hidden sm:inline h-3.5 w-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors shrink-0" />
              </DropdownMenuTrigger>

              <DropdownMenuContent 
                className="w-64 max-w-[calc(100vw-24px)] rounded-2xl p-2 mts-popover-shadow border border-[var(--border-default)] bg-[var(--modal-surface)] text-[var(--text-primary)]" 
                align="end"
                sideOffset={8}
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="p-2.5">
                    <div className="flex flex-col space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)] truncate">{user?.name || 'Staff User'}</p>
                        <Badge variant="outline" className={cn("text-[11px] font-semibold px-2 py-0 rounded-full shrink-0", roleInfo.badgeClass)}>
                          {roleInfo.label}
                        </Badge>
                      </div>
                      <Tooltip content={user?.email} side="left" sideOffset={8} maxWidth={260}>
                        <p className="text-xs font-medium text-[var(--text-muted)] truncate">
                          {user?.email || 'No email provided'}
                        </p>
                      </Tooltip>
                    </div>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>

                <DropdownMenuSeparator />

                <DropdownMenuGroup className="p-1 space-y-0.5">
                  <DropdownMenuItem 
                    onClick={() => navigate('/dashboard/settings')} 
                    className="rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <Settings className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                    <span>Account Settings</span>
                  </DropdownMenuItem>
                  
                  {hasAnyRole(normalizedRole, ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'TECHNICIAN', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT', 'RECEPTIONIST', 'ACCOUNTANT']) && (
                    <DropdownMenuItem 
                      onClick={() => navigate('/dashboard/attendance')} 
                      className="rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <UserCheck className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                      <span>Attendance Hub</span>
                    </DropdownMenuItem>
                  )}

                  <DropdownMenuItem 
                    onClick={() => setIsShortcutsOpen(true)} 
                    className="rounded-xl h-9 px-2.5 font-bold text-xs gap-2.5 cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                    <span>Help &amp; Shortcuts</span>
                  </DropdownMenuItem>
                </DropdownMenuGroup>

                <DropdownMenuSeparator />

                <DropdownMenuItem 
                  onClick={handleLogout} 
                  className="rounded-xl h-9 px-2.5 font-bold text-xs text-[var(--status-danger)] focus:bg-[var(--status-danger-bg)] focus:text-[var(--status-danger)] gap-2.5 cursor-pointer"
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
          "relative z-10 flex-1 overflow-y-auto overflow-x-clip p-3 sm:p-4 min-w-0 w-full max-w-full transition-all",
          isCollapsed ? "md:p-5 lg:p-6 xl:p-7" : "md:p-4 lg:p-5 xl:p-6"
        )}>
          <div className="max-w-7xl 2xl:max-w-[1600px] min-[1920px]:max-w-[1800px] mx-auto w-full min-w-0">
            {(isFestivalEnforced || Boolean(previewFestival)) && (
              <Suspense fallback={null}>
                <FestivalDecorations />
              </Suspense>
            )}
            {children}
          </div>
        </div>

        {/* Global Command Palette and Keyboard Shortcuts Modal (loaded on demand) */}
        {isCommandPaletteOpen && (
          <Suspense fallback={null}>
            <CommandPalette open={isCommandPaletteOpen} onOpenChange={setIsCommandPaletteOpen} />
          </Suspense>
        )}
        {isShortcutsOpen && (
          <Suspense fallback={null}>
            <KeyboardShortcutsModal open={isShortcutsOpen} onOpenChange={setIsShortcutsOpen} />
          </Suspense>
        )}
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

