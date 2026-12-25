import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useParams } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from './store/authStore';
import { isJwtExpired, refreshAuthSession } from './services/api';
import ScrollToTop from './components/common/ScrollToTop';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Skeleton } from './components/ui/skeleton';
import { normalizeRole, hasAnyRole } from '@/lib/roles';

// Critical landing route kept eager for fast LCP
import Home from './pages/Home';
import { RouteSeo } from '@/components/Seo';
import { ThemeProvider } from '@/context/ThemeContext';
import BrandLogo from '@/components/BrandLogo';
import Navbar from '@/components/Navbar';
import MobileBottomNav from '@/components/common/MobileBottomNav';
import { ChristmasAnimationErrorBoundary } from '@/components/theme/ChristmasAnimationErrorBoundary';
import { ChristmasSantaViewportOverlay } from '@/components/theme/ChristmasSantaViewportOverlay';

// Lazy-loaded secondary public & auth routes
const About = lazy(() => import('./pages/About'));
const Tracking = lazy(() => import('./pages/Tracking'));
const Shop = lazy(() => import('./pages/Shop'));
const ShopProductDetailPage = lazy(() => import('./pages/ShopProductDetailPage'));
const Services = lazy(() => import('./pages/Services'));
const ServiceDetail = lazy(() => import('./pages/ServiceDetail'));
const Contact = lazy(() => import('./pages/Contact'));
const Login = lazy(() => import('./pages/Login'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const PendingApproval = lazy(() => import('./pages/PendingApproval'));
const RejectedAccess = lazy(() => import('./pages/RejectedAccess'));
const Terms = lazy(() => import('./pages/Terms'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const NotFound = lazy(() => import('./pages/NotFound'));
const WhatsAppChatWidget = lazy(() => import('@/components/common/WhatsAppChatWidget'));

function RouteSkeletonFallback() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading page"
      className="min-h-screen bg-[var(--workspace-background)] text-[var(--text-primary)] flex flex-col pt-20 sm:pt-24"
    >
      <span className="sr-only">Loading page...</span>
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-10 space-y-6 flex-1">
        <Skeleton className="h-8 w-64 max-w-full rounded-xl" />
        <Skeleton className="h-4 w-96 max-w-full rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
          <div className="mts-surface-card h-44 rounded-2xl bg-[var(--surface-primary)] border border-[var(--border-default)] p-5 space-y-3">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-20 w-full rounded-xl" />
          </div>
          <div className="mts-surface-card h-44 rounded-2xl bg-[var(--surface-primary)] border border-[var(--border-default)] p-5 space-y-3">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-20 w-full rounded-xl" />
          </div>
          <div className="mts-surface-card h-44 rounded-2xl bg-[var(--surface-primary)] border border-[var(--border-default)] p-5 space-y-3 hidden md:block">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-20 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

function SessionRestoringLoader() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Restoring secure session"
      className="min-h-screen flex flex-col items-center justify-center bg-[var(--workspace-background)] text-[var(--text-primary)]"
    >
      <div className="flex flex-col items-center gap-4">
        <BrandLogo variant="icon" size="xl" imgClassName="w-16 h-16 motion-safe:animate-pulse motion-reduce:animate-none" />
        <div className="flex items-center gap-2.5 text-[var(--text-secondary)] text-sm font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-primary)] motion-safe:animate-ping motion-reduce:animate-none" />
          <span>Restoring secure session...</span>
        </div>
      </div>
    </div>
  );
}

function ProtectedRoute({ children, roles }: { children: React.ReactNode, roles?: string[] }) {
  const { user, token, hasHydrated } = useAuthStore();
  const [isRefreshingSession, setIsRefreshingSession] = useState(false);
  const [expiredReason, setExpiredReason] = useState<'expired' | 'inactivity' | null>(null);
  const attemptedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!hasHydrated || !user) return;
    const needsRestore = !token || isJwtExpired(token);
    if (!needsRestore) {
      attemptedTokenRef.current = null;
      return;
    }
    const attemptKey = token || '__memory_restore__';
    if (attemptedTokenRef.current === attemptKey) return;
    attemptedTokenRef.current = attemptKey;

    let active = true;
    setIsRefreshingSession(true);
    refreshAuthSession().then((result) => {
      if (!active) return;
      if (result.reason === 'expired' || result.reason === 'inactivity') {
        setExpiredReason(result.reason);
      }
      setIsRefreshingSession(false);
    });

    return () => {
      active = false;
    };
  }, [hasHydrated, token, user]);

  useEffect(() => {
    if (!hasHydrated || !token || !user) return;
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return;
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const payload = JSON.parse(atob(padded));
      if (typeof payload?.exp !== 'number') return;
      const refreshAtMs = payload.exp * 1000 - 60_000;
      const delayMs = Math.max(1000, refreshAtMs - Date.now());
      const timer = window.setTimeout(() => {
        refreshAuthSession().catch(() => {});
      }, delayMs);
      return () => window.clearTimeout(timer);
    } catch {
      return undefined;
    }
  }, [hasHydrated, token, user]);
  
  if (!hasHydrated) {
    return <SessionRestoringLoader />;
  }

  if (user && (!token || isJwtExpired(token))) {
    const attemptKey = token || '__memory_restore__';
    if (isRefreshingSession || attemptedTokenRef.current !== attemptKey) {
      return <SessionRestoringLoader />;
    }
  }

  if (!token || !user) {
    return <Navigate to={expiredReason ? `/login?reason=${expiredReason}` : "/login"} replace />;
  }

  if (normalizeRole(user.role) === 'CUSTOMER') {
    return <Navigate to="/track" replace />;
  }

  if (roles && !hasAnyRole(user.role, roles)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

function DirectRepairRedirect() {
  const { id } = useParams();
  return <Navigate to={`/dashboard/repairs/${id || ''}`} replace />;
}

function PublicSiteLayout() {
  const [mountChat, setMountChat] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(() => setMountChat(true), { timeout: 2200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => setMountChat(true), 1200);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      <Navbar />
      <Suspense fallback={<RouteSkeletonFallback />}>
        <Outlet />
      </Suspense>
      <MobileBottomNav />
      {mountChat && (
        <Suspense fallback={null}>
          <WhatsAppChatWidget />
        </Suspense>
      )}
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <Router>
          <RouteSeo />
          <ScrollToTop />
          <div className="min-h-screen bg-background text-foreground font-sans antialiased transition-colors">
            <ErrorBoundary>
              <Suspense fallback={<RouteSkeletonFallback />}>
                <Routes>
                  {/* Public Routes — WhatsApp widget mounted strictly within public layout */}
                  <Route element={<PublicSiteLayout />}>
                    <Route path="/" element={<Home />} />
                    <Route path="/services" element={<Services />} />
                    <Route path="/services/:slug" element={<ServiceDetail />} />
                    <Route path="/about" element={<About />} />
                    <Route path="/track" element={<Tracking />} />
                    <Route path="/track-repair" element={<Tracking />} />
                    <Route path="/shop" element={<Shop />} />
                    <Route path="/shop/:slug" element={<ShopProductDetailPage />} />
                    <Route path="/contact" element={<Contact />} />
                    <Route path="/terms" element={<Terms />} />
                    <Route path="/privacy" element={<Privacy />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>

                  {/* Authentication Routes — clean auth workspace without floating chat widget */}
                  <Route path="/login" element={<Login />} />
                  <Route path="/signin" element={<Login />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/reset-password" element={<ResetPassword />} />

                  <Route path="/price-finder" element={<Navigate to="/services" replace />} />
                  <Route path="/pending-approval" element={<PendingApproval />} />
                  <Route path="/rejected-access" element={<RejectedAccess />} />

                  {/* Direct Repair Route (Deep Linking) */}
                  <Route
                    path="/repairs/:id"
                    element={
                      <ProtectedRoute>
                        <DirectRepairRedirect />
                      </ProtectedRoute>
                    }
                  />

                  {/* Protected Dashboard Routes */}
                  <Route 
                    path="/dashboard/*" 
                    element={
                      <ProtectedRoute>
                        <Dashboard />
                      </ProtectedRoute>
                    } 
                  />

                  {/* Protected Dedicated Technician Workspace Routes */}
                  <Route 
                    path="/technician/*" 
                    element={
                      <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN', 'TECHNICIAN', 'TECHNICAL_ASSISTANT']}>
                        <Dashboard />
                      </ProtectedRoute>
                    } 
                  />
                </Routes>
              </Suspense>
            </ErrorBoundary>
            <Toaster position="top-right" />
          </div>
          <ChristmasAnimationErrorBoundary>
            <ChristmasSantaViewportOverlay />
          </ChristmasAnimationErrorBoundary>
        </Router>
      </TooltipProvider>
    </ThemeProvider>
  );
}

