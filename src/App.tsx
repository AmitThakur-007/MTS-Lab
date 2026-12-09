import React, { useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useParams } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from './store/authStore';
import { isJwtExpired, refreshAuthSession } from './services/api';
import ScrollToTop from './components/common/ScrollToTop';
import { ErrorBoundary } from './components/ErrorBoundary';
import { normalizeRole, hasAnyRole } from '@/lib/roles';

// Pages
import Home from './pages/Home';
import About from './pages/About';
import Tracking from './pages/Tracking';
import Shop from './pages/Shop';
import ShopProductDetailPage from './pages/ShopProductDetailPage';
import Services from './pages/Services';
import ServiceDetail from './pages/ServiceDetail';
import Contact from './pages/Contact';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import PendingApproval from './pages/PendingApproval';
import RejectedAccess from './pages/RejectedAccess';
import Terms from './pages/Terms';
import Privacy from './pages/Privacy';
import Dashboard from './pages/Dashboard';
import NotFound from './pages/NotFound';
import { RouteSeo } from '@/components/Seo';
import { ThemeProvider } from '@/context/ThemeContext';

import BrandLogo from '@/components/BrandLogo';
import WhatsAppChatWidget from '@/components/common/WhatsAppChatWidget';

function SessionRestoringLoader() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-slate-100">
      <div className="flex flex-col items-center gap-4">
        <BrandLogo variant="icon" size="xl" imgClassName="w-16 h-16 animate-pulse" />
        <div className="flex items-center gap-2.5 text-slate-400 text-sm font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping" />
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
    if (!hasHydrated || !token || !user) return;
    if (!isJwtExpired(token)) {
      attemptedTokenRef.current = null;
      return;
    }
    if (attemptedTokenRef.current === token) return;
    attemptedTokenRef.current = token;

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
  
  if (!hasHydrated) {
    return <SessionRestoringLoader />;
  }

  if (!token || !user) {
    return <Navigate to={expiredReason ? `/login?reason=${expiredReason}` : "/login"} replace />;
  }

  if (isJwtExpired(token) && (isRefreshingSession || attemptedTokenRef.current !== token)) {
    return <SessionRestoringLoader />;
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
  return (
    <>
      <Outlet />
      <WhatsAppChatWidget />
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
              <Routes>
                {/* Public Routes — WhatsApp widget mounted strictly within public layout */}
                <Route element={<PublicSiteLayout />}>
                  <Route path="/" element={<Home />} />
                  <Route path="/services" element={<Services />} />
                  <Route path="/services/:slug" element={<ServiceDetail />} />
                  <Route path="/about" element={<About />} />
                  <Route path="/track" element={<Tracking />} />
                  <Route path="/shop" element={<Shop />} />
                  <Route path="/shop/:slug" element={<ShopProductDetailPage />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/terms" element={<Terms />} />
                  <Route path="/privacy" element={<Privacy />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="*" element={<NotFound />} />
                </Route>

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
            </ErrorBoundary>
            <Toaster position="top-right" richColors />
          </div>
        </Router>
      </TooltipProvider>
    </ThemeProvider>
  );
}

