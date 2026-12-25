import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, ShieldAlert, ArrowLeft, RefreshCw, Smartphone, Laptop, Tablet, Monitor, CheckCircle } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { motion } from 'motion/react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { getDeviceDetails, getDeviceIdentifier } from '@/lib/device';
import { toast } from 'sonner';
import { useRealtimeSync } from '@/services/realtime';

export default function PendingApproval() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [checking, setChecking] = useState(false);
  const [deviceInfo] = useState(() => getDeviceDetails());
  const [deviceIdentifier] = useState(() => getDeviceIdentifier());
  const [email] = useState(() => localStorage.getItem('pending_auth_email') || '');

  const checkStatus = useCallback(async (silent = false) => {
    if (!email) return;
    if (!silent) setChecking(true);

    try {
      const res = await api.get(`/auth/device-status?email=${encodeURIComponent(email)}&deviceIdentifier=${encodeURIComponent(deviceIdentifier)}`);
      
      if (res.approved && res.token && res.user) {
        setAuth(res.user, res.token, res.refreshToken);
        localStorage.removeItem('google_request_count');
        localStorage.removeItem('google_request_limit_reached');
        localStorage.removeItem('pending_auth_email');
        toast.success(`Access Approved! Welcome back, ${res.user.name}.`);
        navigate('/dashboard');
      } else if (res.rejected) {
        toast.error("Your device access request was rejected by the Super Administrator.");
        navigate('/rejected-access');
      } else if (!silent) {
        toast.info(res.message || "Still awaiting Super Administrator review...");
      }
    } catch (err: any) {
      if (!silent) {
        console.error("Status check failed:", err);
      }
    } finally {
      if (!silent) setChecking(false);
    }
  }, [email, deviceIdentifier, navigate, setAuth]);

  // Instant notification via Supabase Realtime when Super Admin reviews request
  useRealtimeSync(['accessrequest', 'approveddevice', 'user', 'session'], () => {
    checkStatus(true);
  });

  useEffect(() => {
    // Initial check
    checkStatus(true);

    // Gentle fallback interval running only when tab is visible
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        checkStatus(true);
      }
    }, 20000);

    return () => clearInterval(interval);
  }, [checkStatus]);

  const getDeviceIcon = (type: string) => {
    switch (type) {
      case 'SMARTPHONE':
        return <Smartphone className="h-5 w-5 text-[var(--brand)]" />;
      case 'TABLET':
        return <Tablet className="h-5 w-5 text-[var(--brand)]" />;
      case 'LAPTOP':
        return <Laptop className="h-5 w-5 text-[var(--brand)]" />;
      default:
        return <Monitor className="h-5 w-5 text-[var(--brand)]" />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--bg)] text-[var(--ink)] px-4 selection:bg-[var(--brand-fill)] selection:text-[var(--on-brand)] transition-colors">
      <motion.div 
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-[480px]"
      >
        <div className="flex flex-col items-center mb-6 text-center">
          <BrandLogo
            variant="icon"
            size="xl"
            linkTo="/"
            imgClassName="w-16 h-16 drop-shadow-lg mb-3"
          />
          <div className="relative mb-3">
            <div className="w-12 h-12 bg-[var(--warn-soft)] border border-[var(--warn)]/35 rounded-2xl flex items-center justify-center text-[var(--warn)] shadow-sm">
              <Clock className="h-6 w-6 animate-pulse" />
            </div>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[var(--ink)] mb-0.5">
            MTS<span className="text-[var(--brand)] font-bold ml-0.5">Lab</span>
          </h1>
          <p className="text-[var(--ink-2)] text-xs sm:text-sm font-medium">Repair Management OS v2.0</p>
        </div>

        <Card className="border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow)] rounded-[24px] text-center overflow-hidden">
          <CardHeader className="pt-8 pb-3">
            <CardTitle className="text-xl font-bold text-[var(--ink)]">Device Access Awaiting Approval</CardTitle>
            <CardDescription className="font-medium text-[var(--ink-2)]">
              New Device Security Verification
            </CardDescription>
          </CardHeader>
          <CardContent className="px-8 py-4 space-y-4">
            <p className="text-[var(--ink-2)] text-[14px] leading-relaxed">
              Your Google access request from this device has been sent to the MTS Super Administrator for authorization.
            </p>

            {/* Device Info Card */}
            <div className="p-4 bg-[var(--raised)] border border-[var(--line)] rounded-2xl text-left space-y-2">
              <div className="flex items-center gap-2.5 text-xs font-bold text-[var(--ink-2)] uppercase tracking-wider">
                {getDeviceIcon(deviceInfo.deviceType)}
                <span>Detected Device</span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-extrabold text-[var(--ink)] text-sm">{deviceInfo.deviceName}</span>
                <span className="text-[11px] font-bold text-[var(--brand)] bg-[var(--brand-soft)] px-2 py-0.5 rounded border border-[var(--brand)]/25 uppercase">{deviceInfo.deviceType}</span>
              </div>
              <div className="text-[11px] text-[var(--ink-2)] font-medium">
                {deviceInfo.browser} • {deviceInfo.os}
              </div>
            </div>

            {/* Request Attempts Display */}
            <div className="py-2.5 px-4 bg-[var(--raised)] border border-[var(--line)] rounded-2xl flex flex-col items-center justify-center">
              <span className="text-[11px] font-bold text-[var(--ink-3)] tracking-wider uppercase mb-1">Request Attempts</span>
              <span className="text-xl font-black text-[var(--ink)] tracking-tight">
                {parseInt(localStorage.getItem('google_request_count') || '1', 10)} / 3
              </span>
            </div>

            {/* Warning or Alert card on limit reached */}
            {(localStorage.getItem('google_request_limit_reached') === 'true' || parseInt(localStorage.getItem('google_request_count') || '0', 10) >= 3) ? (
              <div className="p-4 bg-[var(--bad-soft)] rounded-2xl border border-[var(--bad)]/35 flex flex-col items-center gap-2 text-center">
                <ShieldAlert className="h-6 w-6 text-[var(--bad)] shrink-0" />
                <span className="text-xs font-black text-[var(--bad)] uppercase tracking-wide">Maximum request limit reached.</span>
                <p className="text-[11px] text-[var(--ink)] font-bold leading-relaxed">
                  You have used all 3 access request attempts. Please wait for administrator action or contact MTS Lab.
                </p>
              </div>
            ) : (
              <div className="p-4 bg-[var(--warn-soft)] rounded-2xl border border-[var(--warn)]/35 flex items-start gap-3 text-left">
                <ShieldAlert className="h-5 w-5 text-[var(--warn)] shrink-0 mt-0.5" />
                <p className="text-xs text-[var(--ink)] font-semibold leading-relaxed">
                  New devices require explicit authorization. As soon as the Super Administrator approves your device, this screen will automatically refresh and log you into your workspace.
                </p>
              </div>
            )}
          </CardContent>
          <CardFooter className="px-8 pb-8 pt-2 flex flex-col gap-3">
            <Button 
              onClick={() => checkStatus(false)} 
              disabled={checking}
              className="w-full h-12 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-[14px] flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Checking Status...' : 'Check Approval Status'}
            </Button>
            <Link to="/login" className="w-full">
              <Button variant="outline" className="w-full h-12 rounded-xl border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] font-bold text-[14px] flex items-center justify-center gap-2 hover:bg-[var(--raised)] cursor-pointer">
                <ArrowLeft className="h-4 w-4" />
                Return to Login
              </Button>
            </Link>
          </CardFooter>
        </Card>
      </motion.div>
    </div>
  );
}
