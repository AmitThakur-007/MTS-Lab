import React, { Suspense, lazy, useMemo } from 'react';
import { Routes, Route, Outlet, useNavigate, useLocation } from 'react-router-dom';
import DashboardLayout from '@/components/DashboardLayout';
import InactivityGuard from '@/components/InactivityGuard';
import { Skeleton } from '@/components/ui/skeleton';
import CustomerHub from './dashboard/CustomerHub';
import CustomerProfile from './dashboard/CustomerProfile';

const Overview = lazy(() => import('./dashboard/Overview'));
const Repairs = lazy(() => import('./dashboard/Repairs'));
const RepairDetails = lazy(() => import('./dashboard/RepairDetails'));
const NewRepair = lazy(() => import('./dashboard/NewRepair'));
const BatteryWarrantyManagement = lazy(() => import('./dashboard/BatteryWarrantyManagement'));
const Staff = lazy(() => import('./dashboard/Staff'));
const Inventory = lazy(() => import('./dashboard/Inventory'));
const RepairPrices = lazy(() => import('./dashboard/RepairPrices'));
const SlideshowManagement = lazy(() => import('./dashboard/SlideshowManagement'));
const Settings = lazy(() => import('./dashboard/Settings'));
const Revenue = lazy(() => import('./dashboard/Revenue'));
const SuperAdmin = lazy(() => import('./dashboard/SuperAdmin'));
const ThemeController = lazy(() => import('./dashboard/ThemeController'));
const SecuritySurveillance = lazy(() => import('./dashboard/SecuritySurveillance'));
const TechnicianOverview = lazy(() => import('@/pages/technician/TechnicianOverview'));
const TechnicianRepairs = lazy(() => import('@/pages/technician/TechnicianRepairs'));
const TechnicianTransfers = lazy(() => import('@/pages/technician/TechnicianTransfers'));
const ManagerDashboard = lazy(() => import('./dashboard/ManagerDashboard'));
const TechnicianManager = lazy(() => import('./dashboard/TechnicianManager'));
const Attendance = lazy(() => import('./dashboard/Attendance'));
const CourierManagement = lazy(() => import('./dashboard/CourierManagement'));
const RepairRelatedDamage = lazy(() => import('./dashboard/RepairRelatedDamage'));
const SmsCenter = lazy(() => import('./dashboard/SmsCenter'));
const SmsReports = lazy(() => import('./dashboard/SmsReports'));
const ShopOverviewPage = lazy(() => import('./dashboard/shop/ShopOverviewPage'));
const ShopProductsPage = lazy(() => import('./dashboard/shop/ShopProductsPage'));
const ShopCategoriesPage = lazy(() => import('./dashboard/shop/ShopCategoriesPage'));
const ShopMediaLibraryPage = lazy(() => import('./dashboard/shop/ShopMediaLibraryPage'));
const ShopBannersPage = lazy(() => import('./dashboard/shop/ShopBannersPage'));
const ShopHomepageSectionsPage = lazy(() => import('./dashboard/shop/ShopHomepageSectionsPage'));
const ShopHomepageShowcasePage = lazy(() => import('./dashboard/shop/ShopHomepageShowcasePage'));
const ShopEnquiriesPage = lazy(() => import('./dashboard/shop/ShopEnquiriesPage'));
const ShopSeoManagementPage = lazy(() => import('./dashboard/shop/ShopSeoManagementPage'));
const ShopAeoStructuredDataPage = lazy(() => import('./dashboard/shop/ShopAeoStructuredDataPage'));
const ShopSitemapRobotsPage = lazy(() => import('./dashboard/shop/ShopSitemapRobotsPage'));
const ShopRedirectsPage = lazy(() => import('./dashboard/shop/ShopRedirectsPage'));
const ShopWhatsappSettingsPage = lazy(() => import('./dashboard/shop/ShopWhatsappSettingsPage'));
const ShopSettingsPage = lazy(() => import('./dashboard/shop/ShopSettingsPage'));
const ShopStorefrontPreviewPage = lazy(() => import('./dashboard/shop/ShopStorefrontPreviewPage'));
const ShopPhasePlaceholderPage = lazy(() => import('./dashboard/shop/ShopPhasePlaceholderPage'));

function DashboardRouteFallback() {
  const location = useLocation();
  const userRole = normalizeRole(useAuthStore((s) => s.user?.role) || '');
  const isTechnicianPath = location.pathname.startsWith('/technician');
  const isOverviewPath = location.pathname === '/dashboard' || location.pathname === '/dashboard/';

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading dashboard module"
      className="max-w-7xl 2xl:max-w-[1600px] w-full mx-auto px-1 sm:px-4 py-4 sm:py-6 space-y-5"
    >
      <span className="sr-only">Loading dashboard module...</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56 max-w-full rounded-xl" />
          <Skeleton className="h-3.5 w-72 max-w-full rounded-lg" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
      </div>

      <div
        className={
          isTechnicianPath || isTechnicianRole(userRole)
            ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4'
            : 'grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4'
        }
      >
        {Array.from({ length: isTechnicianPath || isTechnicianRole(userRole) ? 6 : 4 }).map((_, i) => (
          <div
            key={i}
            className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4 space-y-2.5 shadow-[var(--shadow)]"
          >
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
            </div>
            <Skeleton className="h-7 w-14" />
            <Skeleton className="h-2.5 w-24" />
          </div>
        ))}
      </div>

      {isOverviewPath ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="mts-surface-card h-64 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5 space-y-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-44 w-full rounded-xl" />
          </div>
          <div className="mts-surface-card h-64 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5 space-y-3">
            <Skeleton className="h-4 w-36" />
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-9 w-full rounded-xl" />
            ))}
          </div>
        </div>
      ) : (
        <div className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5 space-y-3 shadow-[var(--shadow)]">
          <div className="flex items-center justify-between gap-3 pb-2 border-b border-[var(--border-subtle)]">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-8 w-40 rounded-xl" />
          </div>
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 py-2">
              <Skeleton className="h-4 w-40 max-w-full" />
              <Skeleton className="h-4 w-28 hidden sm:block" />
              <Skeleton className="h-5 w-20 rounded-md" />
              <Skeleton className="h-7 w-20 rounded-lg" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
import { useAuthStore } from '@/store/authStore';
import {
  isTechnicianRole,
  isSuperAdminRole,
  normalizeRole,
  hasAnyRole,
  formatRoleLabel,
} from '@/lib/roles';
import {
  OPS_REPAIR_ROLES,
  FRONT_DESK_OPS_ROLES,
  MANAGEMENT_ONLY_ROLES,
  ATTENDANCE_ROLES,
  REVENUE_ROLES,
  SLIDESHOW_CMS_ROLES,
  INVENTORY_ROLES,
  TECHNICIAN_WORKSPACE_ROLES,
  SHOP_MANAGEMENT_ROLES,
  SHOP_ADMIN_ROLES,
  SHOP_SUB_ROUTES,
} from '@/lib/dashboardRoutes';
import { ShieldAlert, Compass, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

function RoleAccessRestricted({ allowedRoles }: { allowedRoles: readonly string[] }) {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isTech = isTechnicianRole(user?.role);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-6 sm:p-8 text-center mts-shell-card space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-extrabold text-[var(--text-primary)] tracking-tight">
            Access Restricted
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Your current role (<span className="font-bold text-[var(--text-primary)]">{formatRoleLabel(user?.role)}</span>) does not have permission to open this module.
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Authorized roles: {allowedRoles.map((r) => formatRoleLabel(r)).join(', ')}
          </p>
        </div>
        <Button
          variant="accent"
          onClick={() => navigate(isTech ? '/technician/overview' : '/dashboard')}
          className="rounded-xl h-10 px-5 font-bold gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Overview
        </Button>
      </div>
    </div>
  );
}

function DashboardNotFound() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isTech = isTechnicianRole(user?.role);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-6 sm:p-8 text-center mts-shell-card space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)] text-[var(--text-secondary)] flex items-center justify-center mx-auto">
          <Compass className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--accent-primary)] dark:text-[var(--accent-light)]">
            404 · Module Not Found
          </p>
          <h2 className="text-lg font-extrabold text-[var(--text-primary)] tracking-tight">
            We couldn&apos;t find that dashboard page
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            The route may have moved or the URL may contain a typo. Use the sidebar or Quick Search (⌘K) to jump to an active module.
          </p>
        </div>
        <Button
          variant="accent"
          onClick={() => navigate(isTech ? '/technician/overview' : '/dashboard')}
          className="rounded-xl h-10 px-5 font-bold gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to Overview
        </Button>
      </div>
    </div>
  );
}

function RoleGuard({
  allowedRoles,
  children,
}: {
  allowedRoles: readonly string[];
  children: React.ReactNode;
}) {
  const userRole = useAuthStore((s) => s.user?.role);
  if (!hasAnyRole(userRole, allowedRoles)) {
    return <RoleAccessRestricted allowedRoles={allowedRoles} />;
  }
  return <>{children}</>;
}

function RoleGuardOutlet({ allowedRoles }: { allowedRoles: readonly string[] }) {
  const userRole = useAuthStore((s) => s.user?.role);
  if (!hasAnyRole(userRole, allowedRoles)) {
    return <RoleAccessRestricted allowedRoles={allowedRoles} />;
  }
  return <Outlet />;
}

export default function Dashboard() {
  const { user } = useAuthStore();

  const normalizedRole = useMemo(() => normalizeRole(user?.role), [user?.role]);
  const isTechnician = useMemo(() => isTechnicianRole(user?.role), [user?.role]);
  const isManager = normalizedRole === 'MANAGER';
  const isSuperAdmin = isSuperAdminRole(user?.role);

  // Compute default landing component based on authenticated role
  const defaultElement = useMemo(() => {
    if (isTechnician) return <TechnicianOverview />;
    if (isManager) return <ManagerDashboard />;
    return <Overview />;
  }, [isTechnician, isManager]);

  return (
    // InactivityGuard monitors user interaction and manages session expiration
    <InactivityGuard>
      <DashboardLayout>
        <Routes>
          <Route element={<Suspense fallback={<DashboardRouteFallback />}><Outlet /></Suspense>}>
          {/* Default Role-Based Index Landing */}
          <Route index element={defaultElement} />

          {/* Dedicated Technician Workspace Destinations */}
          <Route
            path="technician"
            element={
              <RoleGuard allowedRoles={TECHNICIAN_WORKSPACE_ROLES}>
                <TechnicianOverview />
              </RoleGuard>
            }
          />
          <Route
            path="technician/overview"
            element={
              <RoleGuard allowedRoles={TECHNICIAN_WORKSPACE_ROLES}>
                <TechnicianOverview />
              </RoleGuard>
            }
          />
          <Route
            path="technician/repairs"
            element={
              <RoleGuard allowedRoles={TECHNICIAN_WORKSPACE_ROLES}>
                <TechnicianRepairs />
              </RoleGuard>
            }
          />
          <Route
            path="technician/transfers"
            element={
              <RoleGuard allowedRoles={TECHNICIAN_WORKSPACE_ROLES}>
                <TechnicianTransfers />
              </RoleGuard>
            }
          />
          <Route
            path="transfers"
            element={
              <RoleGuard allowedRoles={[...TECHNICIAN_WORKSPACE_ROLES, 'MANAGER', 'RECEPTIONIST']}>
                {isTechnician ? <TechnicianTransfers /> : <Repairs />}
              </RoleGuard>
            }
          />

          {/* Core Analytics & Operational Dashboards */}
          <Route path="overview" element={isTechnician ? <TechnicianOverview /> : <Overview />} />
          <Route
            path="manager"
            element={
              <RoleGuard allowedRoles={MANAGEMENT_ONLY_ROLES}>
                <ManagerDashboard />
              </RoleGuard>
            }
          />
          <Route
            path="technician-manager/*"
            element={
              <RoleGuard allowedRoles={MANAGEMENT_ONLY_ROLES}>
                <TechnicianManager />
              </RoleGuard>
            }
          />
          <Route
            path="technician-manager"
            element={
              <RoleGuard allowedRoles={MANAGEMENT_ONLY_ROLES}>
                <TechnicianManager />
              </RoleGuard>
            }
          />
          <Route
            path="technicians-manager"
            element={
              <RoleGuard allowedRoles={MANAGEMENT_ONLY_ROLES}>
                <TechnicianManager />
              </RoleGuard>
            }
          />

          {/* Repair Workorders */}
          <Route
            path="repairs"
            element={
              <RoleGuard allowedRoles={OPS_REPAIR_ROLES}>
                {isTechnician ? <TechnicianRepairs /> : <Repairs />}
              </RoleGuard>
            }
          />
          <Route
            path="repairs/new"
            element={
              <RoleGuard allowedRoles={FRONT_DESK_OPS_ROLES}>
                <NewRepair />
              </RoleGuard>
            }
          />
          <Route
            path="repairs/:id"
            element={
              <RoleGuard allowedRoles={OPS_REPAIR_ROLES}>
                <RepairDetails />
              </RoleGuard>
            }
          />

          {/* Customer Hub & Customer Profiles */}
          <Route element={<RoleGuardOutlet allowedRoles={FRONT_DESK_OPS_ROLES} />}>
            <Route path="customers" element={<CustomerHub />} />
            <Route path="customers/:id" element={<CustomerProfile />} />
          </Route>

          {/* SMS Notification Center & Reports */}
          <Route
            path="sms-center"
            element={
              <RoleGuard allowedRoles={FRONT_DESK_OPS_ROLES}>
                <SmsCenter />
              </RoleGuard>
            }
          />
          <Route
            path="sms-reports"
            element={
              <RoleGuard allowedRoles={FRONT_DESK_OPS_ROLES}>
                <SmsReports />
              </RoleGuard>
            }
          />
          <Route
            path="sms"
            element={
              <RoleGuard allowedRoles={FRONT_DESK_OPS_ROLES}>
                <SmsCenter />
              </RoleGuard>
            }
          />

          {/* Courier & Logistics Tracking */}
          <Route
            path="courier"
            element={
              <RoleGuard allowedRoles={FRONT_DESK_OPS_ROLES}>
                <CourierManagement />
              </RoleGuard>
            }
          />
          <Route
            path="couriers"
            element={
              <RoleGuard allowedRoles={FRONT_DESK_OPS_ROLES}>
                <CourierManagement />
              </RoleGuard>
            }
          />

          {/* Battery Warranty Management */}
          <Route
            path="battery-warranty"
            element={
              <RoleGuard allowedRoles={FRONT_DESK_OPS_ROLES}>
                <BatteryWarrantyManagement />
              </RoleGuard>
            }
          />
          <Route
            path="battery-warranties"
            element={
              <RoleGuard allowedRoles={FRONT_DESK_OPS_ROLES}>
                <BatteryWarrantyManagement />
              </RoleGuard>
            }
          />
          <Route
            path="warranties"
            element={
              <RoleGuard allowedRoles={FRONT_DESK_OPS_ROLES}>
                <BatteryWarrantyManagement />
              </RoleGuard>
            }
          />

          {/* HR, Attendance & QC Damage Reports */}
          <Route
            path="attendance"
            element={
              <RoleGuard allowedRoles={ATTENDANCE_ROLES}>
                <Attendance />
              </RoleGuard>
            }
          />
          <Route
            path="staff"
            element={
              <RoleGuard allowedRoles={['SUPER_ADMIN']}>
                <Staff />
              </RoleGuard>
            }
          />
          <Route
            path="repair-damage"
            element={
              <RoleGuard allowedRoles={OPS_REPAIR_ROLES}>
                <RepairRelatedDamage />
              </RoleGuard>
            }
          />
          <Route
            path="repair-related-damage"
            element={
              <RoleGuard allowedRoles={OPS_REPAIR_ROLES}>
                <RepairRelatedDamage />
              </RoleGuard>
            }
          />
          <Route
            path="damage"
            element={
              <RoleGuard allowedRoles={OPS_REPAIR_ROLES}>
                <RepairRelatedDamage />
              </RoleGuard>
            }
          />

          {/* Pricing & Display CMS */}
          <Route
            path="repair-prices"
            element={
              <RoleGuard allowedRoles={['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']}>
                <RepairPrices />
              </RoleGuard>
            }
          />
          <Route
            path="slides"
            element={
              <RoleGuard allowedRoles={SLIDESHOW_CMS_ROLES}>
                <SlideshowManagement />
              </RoleGuard>
            }
          />

          {/* Inventory & Parts Stock */}
          <Route
            path="inventory"
            element={
              <RoleGuard allowedRoles={INVENTORY_ROLES}>
                <Inventory />
              </RoleGuard>
            }
          />
          <Route
            path="products"
            element={
              <RoleGuard allowedRoles={INVENTORY_ROLES}>
                <Inventory />
              </RoleGuard>
            }
          />

          {/* Shop Management (Phase 1 Dashboard + Phase 2/3 Scheduled Routes) */}
          <Route
            path="shop"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopOverviewPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/overview"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopOverviewPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/categories"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopCategoriesPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/products"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopProductsPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/media"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopMediaLibraryPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/banners"
            element={
              <RoleGuard allowedRoles={SHOP_ADMIN_ROLES}>
                <ShopBannersPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/homepage-sections"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopHomepageSectionsPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/homepage-showcase"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopHomepageShowcasePage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/seo"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopSeoManagementPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/aeo"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopAeoStructuredDataPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/sitemap"
            element={
              <RoleGuard allowedRoles={SHOP_ADMIN_ROLES}>
                <ShopSitemapRobotsPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/redirects"
            element={
              <RoleGuard allowedRoles={SHOP_ADMIN_ROLES}>
                <ShopRedirectsPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/enquiries"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopEnquiriesPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/whatsapp"
            element={
              <RoleGuard allowedRoles={SHOP_ADMIN_ROLES}>
                <ShopWhatsappSettingsPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/settings"
            element={
              <RoleGuard allowedRoles={SHOP_ADMIN_ROLES}>
                <ShopSettingsPage />
              </RoleGuard>
            }
          />
          <Route
            path="shop/preview"
            element={
              <RoleGuard allowedRoles={SHOP_MANAGEMENT_ROLES}>
                <ShopStorefrontPreviewPage />
              </RoleGuard>
            }
          />
          {SHOP_SUB_ROUTES.filter((sub) => !sub.isImplemented).map((sub) => (
            <Route
              key={sub.id}
              path={`shop/${sub.id}`}
              element={
                <RoleGuard allowedRoles={sub.allowedRoles}>
                  <ShopPhasePlaceholderPage route={sub} />
                </RoleGuard>
              }
            />
          ))}

          {/* Accounting, Finance & Config */}
          <Route
            path="revenue"
            element={
              <RoleGuard allowedRoles={REVENUE_ROLES}>
                <Revenue />
              </RoleGuard>
            }
          />
          <Route
            path="revenue/:section"
            element={
              <RoleGuard allowedRoles={REVENUE_ROLES}>
                <Revenue />
              </RoleGuard>
            }
          />
          <Route path="settings" element={<Settings />} />

          {/* Super Admin & Security Access */}
          <Route
            path="super-admin"
            element={
              <RoleGuard allowedRoles={['SUPER_ADMIN']}>
                <SuperAdmin />
              </RoleGuard>
            }
          />
          <Route
            path="access-requests"
            element={
              <RoleGuard allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
                <SecuritySurveillance />
              </RoleGuard>
            }
          />
          <Route
            path="security-surveillance"
            element={
              <RoleGuard allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
                <SecuritySurveillance />
              </RoleGuard>
            }
          />
          <Route
            path="security"
            element={
              <RoleGuard allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
                <SecuritySurveillance />
              </RoleGuard>
            }
          />
          {isSuperAdmin && (
            <Route path="theme-controller" element={<ThemeController />} />
          )}

          {/* Dedicated Dashboard 404 Fallback Route */}
          <Route path="*" element={<DashboardNotFound />} />
          </Route>
        </Routes>
      </DashboardLayout>
    </InactivityGuard>
  );
}