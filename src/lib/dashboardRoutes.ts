import { hasAnyRole, isTechnicianRole, normalizeRole } from './roles';

export interface DashboardRouteMeta {
  id: string;
  title: string;
  parentTitle?: string;
  parentPath?: string;
  navPath: string;
  allowedRoles: readonly string[];
  exactPaths?: readonly string[];
  prefixPaths?: readonly string[];
  patterns?: readonly RegExp[];
  isKnownRoute: boolean;
}

export interface ResolvedDashboardRoute {
  id: string;
  title: string;
  documentTitle: string;
  parentTitle?: string;
  parentPath?: string;
  navPath: string;
  allowedRoles: readonly string[];
  isKnownRoute: boolean;
  isAuthorized: boolean;
}

export const ALL_STAFF_AND_USER_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'HEAD_TECHNICIAN',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
  'ACCOUNTANT',
  'INVENTORY_MANAGER',
  'USER',
] as const;

export const OPS_REPAIR_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'HEAD_TECHNICIAN',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
] as const;

export const FRONT_DESK_OPS_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
] as const;

export const MANAGEMENT_ONLY_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
] as const;

export const ATTENDANCE_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'HEAD_TECHNICIAN',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
  'ACCOUNTANT',
] as const;

export const REVENUE_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
] as const;

export const SLIDESHOW_CMS_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
] as const;

export type RevenueSectionId =
  | 'repairs'
  | 'journal'
  | 'intelligence'
  | 'profitability'
  | 'unit-economics'
  | 'overhead'
  | 'breakeven'
  | 'allocation'
  | 'reports';

export interface RevenueSubRouteItem {
  id: RevenueSectionId;
  label: string;
  path: `/dashboard/revenue/${RevenueSectionId}`;
}

export const REVENUE_SUB_ROUTES: readonly RevenueSubRouteItem[] = [
  { id: 'repairs', label: 'Repair Profitability Ledger', path: '/dashboard/revenue/repairs' },
  { id: 'journal', label: 'Transaction Journal', path: '/dashboard/revenue/journal' },
  { id: 'intelligence', label: 'Loss & Margin Intelligence', path: '/dashboard/revenue/intelligence' },
  { id: 'profitability', label: 'Product Profitability', path: '/dashboard/revenue/profitability' },
  { id: 'unit-economics', label: 'Unit Economics', path: '/dashboard/revenue/unit-economics' },
  { id: 'overhead', label: 'Fixed Overhead', path: '/dashboard/revenue/overhead' },
  { id: 'breakeven', label: 'Break-Even & Pricing', path: '/dashboard/revenue/breakeven' },
  { id: 'allocation', label: 'Allocation & P&L', path: '/dashboard/revenue/allocation' },
  { id: 'reports', label: 'Financial Reports', path: '/dashboard/revenue/reports' },
] as const;

export const INVENTORY_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'INVENTORY_MANAGER',
] as const;

export const SHOP_MANAGEMENT_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'RECEPTIONIST',
] as const;

export const SHOP_ADMIN_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
] as const;

export type ShopSectionGroup =
  | 'Overview'
  | 'Storefront Management'
  | 'Search & Discovery'
  | 'Customer Enquiries'
  | 'Store Configuration';

export type ShopSubRouteId =
  | 'overview'
  | 'banners'
  | 'homepage-sections'
  | 'homepage-showcase'
  | 'categories'
  | 'products'
  | 'media'
  | 'seo'
  | 'aeo'
  | 'sitemap'
  | 'redirects'
  | 'enquiries'
  | 'whatsapp'
  | 'settings'
  | 'preview';

export interface ShopSubRouteItem {
  id: ShopSubRouteId;
  label: string;
  group: ShopSectionGroup;
  path: `/dashboard/shop/${ShopSubRouteId}`;
  phase: 1 | 2 | 3;
  isImplemented?: boolean;
  allowedRoles: readonly string[];
}

export const SHOP_SUB_ROUTES: readonly ShopSubRouteItem[] = [
  // Overview
  { id: 'overview', label: 'Shop Overview', group: 'Overview', path: '/dashboard/shop/overview', phase: 1, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
  // Storefront Management
  { id: 'banners', label: 'Banner Management', group: 'Storefront Management', path: '/dashboard/shop/banners', phase: 2, isImplemented: true, allowedRoles: SHOP_ADMIN_ROLES },
  { id: 'homepage-sections', label: 'Homepage Sections', group: 'Storefront Management', path: '/dashboard/shop/homepage-sections', phase: 2, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
  { id: 'homepage-showcase', label: 'Homepage Product Showcase', group: 'Storefront Management', path: '/dashboard/shop/homepage-showcase', phase: 3, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
  { id: 'categories', label: 'Product Categories', group: 'Storefront Management', path: '/dashboard/shop/categories', phase: 1, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
  { id: 'products', label: 'Product Management', group: 'Storefront Management', path: '/dashboard/shop/products', phase: 1, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
  { id: 'media', label: 'Product Images / Media Library', group: 'Storefront Management', path: '/dashboard/shop/media', phase: 1, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
  // Search & Discovery
  { id: 'seo', label: 'SEO Management', group: 'Search & Discovery', path: '/dashboard/shop/seo', phase: 2, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
  { id: 'aeo', label: 'AEO & Structured Data', group: 'Search & Discovery', path: '/dashboard/shop/aeo', phase: 2, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
  { id: 'sitemap', label: 'Sitemap & Robots.txt', group: 'Search & Discovery', path: '/dashboard/shop/sitemap', phase: 2, isImplemented: true, allowedRoles: SHOP_ADMIN_ROLES },
  { id: 'redirects', label: 'URL & Redirect Management', group: 'Search & Discovery', path: '/dashboard/shop/redirects', phase: 2, isImplemented: true, allowedRoles: SHOP_ADMIN_ROLES },
  // Customer Enquiries
  { id: 'enquiries', label: 'Product Enquiries', group: 'Customer Enquiries', path: '/dashboard/shop/enquiries', phase: 3, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
  { id: 'whatsapp', label: 'WhatsApp Enquiry Settings', group: 'Customer Enquiries', path: '/dashboard/shop/whatsapp', phase: 3, isImplemented: true, allowedRoles: SHOP_ADMIN_ROLES },
  // Store Configuration
  { id: 'settings', label: 'Shop Settings', group: 'Store Configuration', path: '/dashboard/shop/settings', phase: 3, isImplemented: true, allowedRoles: SHOP_ADMIN_ROLES },
  { id: 'preview', label: 'Storefront Preview', group: 'Store Configuration', path: '/dashboard/shop/preview', phase: 3, isImplemented: true, allowedRoles: SHOP_MANAGEMENT_ROLES },
] as const;

export const TECHNICIAN_WORKSPACE_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'HEAD_TECHNICIAN',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
] as const;

export const DASHBOARD_ROUTE_TABLE: readonly DashboardRouteMeta[] = [
  {
    id: 'overview',
    title: 'Overview',
    navPath: '/dashboard',
    allowedRoles: ALL_STAFF_AND_USER_ROLES,
    exactPaths: ['/dashboard', '/dashboard/overview', '/technician', '/technician/overview'],
    isKnownRoute: true,
  },
  {
    id: 'manager',
    title: 'Manager Hub',
    navPath: '/dashboard',
    allowedRoles: MANAGEMENT_ONLY_ROLES,
    exactPaths: ['/dashboard/manager'],
    isKnownRoute: true,
  },
  {
    id: 'technician-manager',
    title: 'Technician Manager',
    navPath: '/dashboard/technician-manager',
    allowedRoles: MANAGEMENT_ONLY_ROLES,
    exactPaths: ['/dashboard/technician-manager', '/dashboard/technicians-manager'],
    prefixPaths: ['/dashboard/technician-manager/'],
    isKnownRoute: true,
  },
  {
    id: 'repairs-new',
    title: 'New Repair',
    parentTitle: 'Repairs',
    parentPath: '/dashboard/repairs',
    navPath: '/dashboard/repairs/new',
    allowedRoles: FRONT_DESK_OPS_ROLES,
    exactPaths: ['/dashboard/repairs/new'],
    isKnownRoute: true,
  },
  {
    id: 'repairs-detail',
    title: 'Repair Details',
    parentTitle: 'Repairs',
    parentPath: '/dashboard/repairs',
    navPath: '/dashboard/repairs',
    allowedRoles: OPS_REPAIR_ROLES,
    patterns: [/^\/dashboard\/repairs\/[^/]+$/],
    isKnownRoute: true,
  },
  {
    id: 'repairs',
    title: 'Repairs',
    navPath: '/dashboard/repairs',
    allowedRoles: OPS_REPAIR_ROLES,
    exactPaths: ['/dashboard/repairs', '/technician/repairs'],
    isKnownRoute: true,
  },
  {
    id: 'transfers',
    title: 'Transfers',
    navPath: '/technician/transfers',
    allowedRoles: [...TECHNICIAN_WORKSPACE_ROLES, 'MANAGER', 'RECEPTIONIST'],
    exactPaths: ['/technician/transfers', '/dashboard/transfers'],
    isKnownRoute: true,
  },
  {
    id: 'customers-detail',
    title: 'Customer Profile',
    parentTitle: 'Customer Hub',
    parentPath: '/dashboard/customers',
    navPath: '/dashboard/customers',
    allowedRoles: FRONT_DESK_OPS_ROLES,
    patterns: [/^\/dashboard\/customers\/[^/]+$/],
    isKnownRoute: true,
  },
  {
    id: 'customers',
    title: 'Customer Hub',
    navPath: '/dashboard/customers',
    allowedRoles: FRONT_DESK_OPS_ROLES,
    exactPaths: ['/dashboard/customers'],
    isKnownRoute: true,
  },
  {
    id: 'sms-center',
    title: 'SMS Center',
    navPath: '/dashboard/sms-center',
    allowedRoles: FRONT_DESK_OPS_ROLES,
    exactPaths: ['/dashboard/sms-center', '/dashboard/sms'],
    isKnownRoute: true,
  },
  {
    id: 'sms-reports',
    title: 'SMS Reports',
    navPath: '/dashboard/sms-reports',
    allowedRoles: FRONT_DESK_OPS_ROLES,
    exactPaths: ['/dashboard/sms-reports'],
    isKnownRoute: true,
  },
  {
    id: 'courier',
    title: 'Courier Hub',
    navPath: '/dashboard/courier',
    allowedRoles: FRONT_DESK_OPS_ROLES,
    exactPaths: ['/dashboard/courier', '/dashboard/couriers'],
    isKnownRoute: true,
  },
  {
    id: 'battery-warranty',
    title: 'Battery Warranty Hub',
    navPath: '/dashboard/battery-warranty',
    allowedRoles: FRONT_DESK_OPS_ROLES,
    exactPaths: ['/dashboard/battery-warranty', '/dashboard/battery-warranties', '/dashboard/warranties'],
    isKnownRoute: true,
  },
  {
    id: 'repair-prices',
    title: 'Services & Repair Prices',
    navPath: '/dashboard/repair-prices',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'],
    exactPaths: ['/dashboard/repair-prices'],
    isKnownRoute: true,
  },
  {
    id: 'slides',
    title: 'Slideshow CMS',
    navPath: '/dashboard/slides',
    allowedRoles: SLIDESHOW_CMS_ROLES,
    exactPaths: ['/dashboard/slides'],
    isKnownRoute: true,
  },
  {
    id: 'inventory',
    title: 'Inventory Hub',
    navPath: '/dashboard/inventory',
    allowedRoles: INVENTORY_ROLES,
    exactPaths: ['/dashboard/inventory', '/dashboard/products'],
    isKnownRoute: true,
  },
  {
    id: 'attendance',
    title: 'Attendance',
    navPath: '/dashboard/attendance',
    allowedRoles: ATTENDANCE_ROLES,
    exactPaths: ['/dashboard/attendance'],
    isKnownRoute: true,
  },
  {
    id: 'repair-damage',
    title: 'Repair-Related Damage',
    navPath: '/dashboard/repair-damage',
    allowedRoles: OPS_REPAIR_ROLES,
    exactPaths: ['/dashboard/repair-damage', '/dashboard/repair-related-damage', '/dashboard/damage'],
    isKnownRoute: true,
  },
  {
    id: 'staff',
    title: 'Staff Management',
    navPath: '/dashboard/staff',
    allowedRoles: ['SUPER_ADMIN'],
    exactPaths: ['/dashboard/staff'],
    isKnownRoute: true,
  },
  {
    id: 'security',
    title: 'Security & Surveillance',
    navPath: '/dashboard/security-surveillance',
    allowedRoles: ['SUPER_ADMIN', 'ADMIN'],
    exactPaths: ['/dashboard/security-surveillance', '/dashboard/security', '/dashboard/access-requests'],
    isKnownRoute: true,
  },
  ...REVENUE_SUB_ROUTES.map(
    (sub): DashboardRouteMeta => ({
      id: `revenue-${sub.id}`,
      title: sub.label,
      parentTitle: 'Revenue Hub',
      parentPath: '/dashboard/revenue/repairs',
      navPath: sub.path,
      allowedRoles: REVENUE_ROLES,
      exactPaths: [sub.path],
      isKnownRoute: true,
    })
  ),
  {
    id: 'revenue',
    title: 'Revenue Hub',
    navPath: '/dashboard/revenue/repairs',
    allowedRoles: REVENUE_ROLES,
    exactPaths: ['/dashboard/revenue'],
    isKnownRoute: true,
  },
  ...SHOP_SUB_ROUTES.map(
    (sub): DashboardRouteMeta => ({
      id: `shop-${sub.id}`,
      title: sub.label,
      parentTitle: 'Shop Management',
      parentPath: '/dashboard/shop/overview',
      navPath: sub.path,
      allowedRoles: sub.allowedRoles,
      exactPaths: [sub.path],
      isKnownRoute: true,
    })
  ),
  {
    id: 'shop',
    title: 'Shop Overview',
    parentTitle: 'Shop Management',
    parentPath: '/dashboard/shop/overview',
    navPath: '/dashboard/shop/overview',
    allowedRoles: SHOP_MANAGEMENT_ROLES,
    exactPaths: ['/dashboard/shop'],
    isKnownRoute: true,
  },
  {
    id: 'super-admin',
    title: 'Super Admin',
    navPath: '/dashboard/super-admin',
    allowedRoles: ['SUPER_ADMIN'],
    exactPaths: ['/dashboard/super-admin'],
    isKnownRoute: true,
  },
  {
    id: 'theme-controller',
    title: 'Theme Controller',
    navPath: '/dashboard/theme-controller',
    allowedRoles: ['SUPER_ADMIN'],
    exactPaths: ['/dashboard/theme-controller'],
    isKnownRoute: true,
  },
  {
    id: 'settings',
    title: 'Settings',
    navPath: '/dashboard/settings',
    allowedRoles: ALL_STAFF_AND_USER_ROLES,
    exactPaths: ['/dashboard/settings'],
    isKnownRoute: true,
  },
];

export function stripPathnameTrailingSlash(pathname: string): string {
  if (!pathname) return '/dashboard';
  const pathOnly = pathname.split('?')[0].split('#')[0];
  if (pathOnly.length > 1 && pathOnly.endsWith('/')) {
    return pathOnly.slice(0, -1);
  }
  return pathOnly || '/dashboard';
}

export function resolveDashboardRouteMeta(pathname: string, userRole?: string | null): ResolvedDashboardRoute {
  const cleanPath = stripPathnameTrailingSlash(pathname);
  const normalizedRole = normalizeRole(userRole);
  const isTech = isTechnicianRole(normalizedRole);

  for (const route of DASHBOARD_ROUTE_TABLE) {
    const exactMatch = route.exactPaths?.includes(cleanPath) ?? false;
    const prefixMatch = route.prefixPaths?.some((prefix) => cleanPath.startsWith(prefix)) ?? false;
    const patternMatch = route.patterns?.some((regex) => regex.test(cleanPath)) ?? false;

    if (exactMatch || prefixMatch || patternMatch) {
      let title = route.title;
      let parentTitle = route.parentTitle;
      let parentPath = route.parentPath;
      let navPath = route.navPath;

      if (route.id === 'overview' && normalizedRole === 'MANAGER') {
        title = 'Manager Hub';
      }

      if ((route.id === 'repairs-detail' || route.id === 'repairs') && isTech) {
        navPath = '/technician/repairs';
        if (route.id === 'repairs-detail') {
          parentPath = '/technician/repairs';
        }
      }

      if (route.id === 'overview' && isTech) {
        navPath = '/technician/overview';
      }

      const isAuthorized = normalizedRole ? hasAnyRole(normalizedRole, route.allowedRoles) : true;
      const resolvedTitle = isAuthorized ? title : 'Access Restricted';

      return {
        id: route.id,
        title: resolvedTitle,
        documentTitle: `${resolvedTitle} | MTS Lab`,
        parentTitle: isAuthorized ? parentTitle : undefined,
        parentPath: isAuthorized ? parentPath : undefined,
        navPath,
        allowedRoles: route.allowedRoles,
        isKnownRoute: true,
        isAuthorized,
      };
    }
  }

  return {
    id: 'not-found',
    title: 'Page Not Found',
    documentTitle: 'Page Not Found | MTS Lab',
    navPath: '/dashboard',
    allowedRoles: ALL_STAFF_AND_USER_ROLES,
    isKnownRoute: false,
    isAuthorized: true,
  };
}

export function isDashboardNavItemActive(itemPath: string, pathname: string, userRole?: string | null): boolean {
  const cleanCurrent = stripPathnameTrailingSlash(pathname);
  const cleanItem = stripPathnameTrailingSlash(itemPath);
  const resolved = resolveDashboardRouteMeta(cleanCurrent, userRole);

  if (!resolved.isKnownRoute) {
    return false;
  }

  if (cleanItem === '/technician/overview') {
    return resolved.id === 'overview';
  }
  if (cleanItem === '/technician/repairs') {
    return resolved.id === 'repairs' || resolved.id === 'repairs-detail';
  }
  if (cleanItem === '/technician/transfers') {
    return resolved.id === 'transfers';
  }
  if (cleanItem === '/dashboard') {
    return resolved.id === 'overview' || resolved.id === 'manager';
  }
  if (cleanItem === '/dashboard/revenue') {
    return resolved.id === 'revenue' || resolved.id.startsWith('revenue-');
  }
  if (cleanItem === '/dashboard/shop') {
    return resolved.id === 'shop' || resolved.id.startsWith('shop-');
  }

  // Strictly match the resolved semantic navPath so sibling/child routes like /dashboard/repairs/new
  // never highlight /dashboard/repairs, while /dashboard/repairs/:id does highlight /dashboard/repairs.
  return resolved.navPath === cleanItem;
}
