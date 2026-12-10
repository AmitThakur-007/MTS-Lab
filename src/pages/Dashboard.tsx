import React, { useMemo } from 'react';
import { Routes, Route, Outlet, useNavigate } from 'react-router-dom';
import DashboardLayout from '@/components/DashboardLayout';
import InactivityGuard from '@/components/InactivityGuard';
import Overview from './dashboard/Overview';
import Repairs from './dashboard/Repairs';
import RepairDetails from './dashboard/RepairDetails';
import NewRepair from './dashboard/NewRepair';
import BatteryWarrantyManagement from './dashboard/BatteryWarrantyManagement';
import Staff from './dashboard/Staff';
import Inventory from './dashboard/Inventory';
import RepairPrices from './dashboard/RepairPrices';
import SlideshowManagement from './dashboard/SlideshowManagement';
import Settings from './dashboard/Settings';
import Revenue from './dashboard/Revenue';
import SuperAdmin from './dashboard/SuperAdmin';
import ThemeController from './dashboard/ThemeController';
import SecuritySurveillance from './dashboard/SecuritySurveillance';
import TechnicianOverview from '@/pages/technician/TechnicianOverview';
import TechnicianRepairs from '@/pages/technician/TechnicianRepairs';
import TechnicianTransfers from '@/pages/technician/TechnicianTransfers';
import ManagerDashboard from './dashboard/ManagerDashboard';
import TechnicianManager from './dashboard/TechnicianManager';
import Attendance from './dashboard/Attendance';
import CourierManagement from './dashboard/CourierManagement';
import RepairRelatedDamage from './dashboard/RepairRelatedDamage';
import SmsCenter from './dashboard/SmsCenter';
import SmsReports from './dashboard/SmsReports';
import CustomerHub from './dashboard/CustomerHub';
import CustomerProfile from './dashboard/CustomerProfile';
import ShopOverviewPage from './dashboard/shop/ShopOverviewPage';
import ShopProductsPage from './dashboard/shop/ShopProductsPage';
import ShopCategoriesPage from './dashboard/shop/ShopCategoriesPage';
import ShopMediaLibraryPage from './dashboard/shop/ShopMediaLibraryPage';
import ShopBannersPage from './dashboard/shop/ShopBannersPage';
import ShopHomepageSectionsPage from './dashboard/shop/ShopHomepageSectionsPage';
import ShopEnquiriesPage from './dashboard/shop/ShopEnquiriesPage';
import ShopSeoManagementPage from './dashboard/shop/ShopSeoManagementPage';
import ShopAeoStructuredDataPage from './dashboard/shop/ShopAeoStructuredDataPage';
import ShopSitemapRobotsPage from './dashboard/shop/ShopSitemapRobotsPage';
import ShopRedirectsPage from './dashboard/shop/ShopRedirectsPage';
import ShopWhatsappSettingsPage from './dashboard/shop/ShopWhatsappSettingsPage';
import ShopSettingsPage from './dashboard/shop/ShopSettingsPage';
import ShopStorefrontPreviewPage from './dashboard/shop/ShopStorefrontPreviewPage';
import ShopPhasePlaceholderPage from './dashboard/shop/ShopPhasePlaceholderPage';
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
        </Routes>
      </DashboardLayout>
    </InactivityGuard>
  );
}