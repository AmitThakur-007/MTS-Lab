import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Lock,
  Mail,
  Loader2,
  Eye,
  EyeOff,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useAppTheme } from '@/context/ThemeContext';
import { toast } from 'sonner';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { getDeviceDetails } from '@/lib/device';
import BrandLogo from '@/components/BrandLogo';
import Navbar from '@/components/Navbar';

export default function Login() {
  const { effectiveTheme } = useAppTheme();
  const prefersReducedMotion = useReducedMotion();

  const [stage, setStage] = useState<'CREDENTIALS' | '2FA' | 'DEVICE_EMAIL' | 'DEVICE_PENDING'>('CREDENTIALS');
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Email verification state
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendVerifCooldown, setResendVerifCooldown] = useState(0);
  const [resendingVerif, setResendingVerif] = useState(false);
  const [checkingVerif, setCheckingVerif] = useState(false);
  const [emailVerificationSuccess, setEmailVerificationSuccess] = useState(false);
  const [emailVerificationError, setEmailVerificationError] = useState<string | null>(null);

  // 2FA state
  const [mfaTicket, setMfaTicket] = useState('');
  const [emailMasked, setEmailMasked] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(60);
  const [canResend, setCanResend] = useState(false);
  const [resending, setResending] = useState(false);
  const [otpExpirySeconds, setOtpExpirySeconds] = useState(300); // 5 minutes expiration

  // Device approval state
  const [deviceApprovalTicket, setDeviceApprovalTicket] = useState('');
  const [devicePendingMessage, setDevicePendingMessage] = useState('');

  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setAuth = useAuthStore((state) => state.setAuth);

  // Session expiration notice ('inactivity' or 'expired')
  const [sessionExpiredReason, setSessionExpiredReason] = useState<'inactivity' | 'expired' | null>(null);

  // Check for email verification query params or token on mount
  useEffect(() => {
    const token = searchParams.get('token') || searchParams.get('oobCode');
    const email = searchParams.get('email');

    if (token) {
      api.post('/auth/verify-email-status', { token, email: email || undefined })
        .then((syncRes: any) => {
          if (syncRes?.emailVerified) {
            setEmailVerificationSuccess(true);
            setEmailVerificationError(null);
            setUnverifiedEmail(null);
            toast.success('Email verified successfully in database. You can now log in.');
          } else {
            setEmailVerificationError('Database status could not be confirmed. Please log in to complete.');
          }
          navigate('/login', { replace: true });
        })
        .catch((err) => {
          console.warn('[AUTH] Email verification error:', err?.message || err);
          setEmailVerificationError('Verification link is invalid or has expired.');
          toast.error('Email verification link is invalid or has expired.');
          navigate('/login', { replace: true });
        });
      return;
    }

    const emailVerifiedParam = searchParams.get('emailVerified');
    if (emailVerifiedParam !== null) {
      const cleanVal = emailVerifiedParam.trim().toLowerCase();
      const isSuccess = ['true', 'tru', '1', 'yes', 'success', 'verified'].includes(cleanVal);
      const isFailed = ['false', '0', 'no', 'failed', 'error', 'expired'].includes(cleanVal);

      if (isSuccess) {
        setEmailVerificationSuccess(true);
        setEmailVerificationError(null);
        setUnverifiedEmail(null);
        toast.success('Email verified successfully. You can now log in.');
      } else if (isFailed) {
        setEmailVerificationError('Email verification was not completed. Please try again.');
        toast.error('Email verification was not completed. Please try again.');
      }
      navigate('/login', { replace: true });
    }

    const reason = searchParams.get('reason');
    if (reason === 'inactivity' || reason === 'expired') {
      setSessionExpiredReason(reason);
      navigate('/login', { replace: true });
    }
  }, [searchParams, navigate]);

  // 2FA & Device Approval countdown
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if ((stage === '2FA' || stage === 'DEVICE_EMAIL') && resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown((prev) => {
          if (prev <= 1) {
            setCanResend(true);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [stage, resendCooldown]);

  // Countdown for OTP Expiration
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if ((stage === '2FA' || stage === 'DEVICE_EMAIL') && otpExpirySeconds > 0) {
      timer = setInterval(() => {
        setOtpExpirySeconds((prev) => Math.max(0, prev - 1));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [stage, otpExpirySeconds]);

  // Countdown timer for Email Verification resend
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (resendVerifCooldown > 0) {
      timer = setInterval(() => {
        setResendVerifCooldown((prev) => Math.max(0, prev - 1));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resendVerifCooldown]);

  const formatExpiryTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Handle stage 1 credentials submission
  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setAuthError(null);

    const trimmedIdentity = identity.trim();
    if (!trimmedIdentity || !password) {
      const msg = 'Please enter both your email and password.';
      setAuthError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    setUnverifiedEmail(null);
    setEmailVerificationError(null);

    try {
      const trimmedEmail = trimmedIdentity.toLowerCase();
      const device = getDeviceDetails();

      const res: any = await api.post('/auth/login', {
        email: trimmedEmail,
        password,
        device,
      });

      if (res?.requires2FA && res?.mfaTicket) {
        setMfaTicket(res.mfaTicket);
        setEmailMasked(res.emailMasked || 'your registered email');
        setStage('2FA');
        setOtpDigits(['', '', '', '', '', '']);
        setOtpExpirySeconds(600);
        setResendCooldown(60);
        setCanResend(false);
        toast.info('Verification code sent to your email.');
        setTimeout(() => {
          otpInputRefs.current[0]?.focus();
        }, 150);
      } else if (res?.requiresDeviceApproval) {
        if (res.deviceApprovalMethod === 'EMAIL_CODE' && res.deviceApprovalTicket) {
          setDeviceApprovalTicket(res.deviceApprovalTicket);
          setEmailMasked(res.emailMasked || 'your registered email');
          setStage('DEVICE_EMAIL');
          setOtpDigits(['', '', '', '', '', '']);
          setOtpExpirySeconds(600);
          setResendCooldown(60);
          setCanResend(false);
          toast.info(res.message || 'Device approval code sent to your email.');
          setTimeout(() => {
            otpInputRefs.current[0]?.focus();
          }, 150);
        } else {
          setDevicePendingMessage(
            res.message || 'This device is pending administrator approval. A request has been added to the approval queue.'
          );
          setStage('DEVICE_PENDING');
          toast.info('Device awaiting administrator approval.');
        }
      } else if (res?.token && res?.user) {
        setAuth(res.user, res.token, res.refreshToken);
        toast.success(`Welcome back, ${res.user.name}!`);
        navigate('/dashboard');
      } else {
        throw new Error('Unable to authenticate. Please check your credentials.');
      }
    } catch (err: any) {
      if (err?.emailNotVerified || err?.message?.toLowerCase().includes('verify your email')) {
        setUnverifiedEmail(err.email || identity.trim());
        const msg = 'Please verify your email address before continuing.';
        setAuthError(msg);
        toast.error(msg);
      } else {
        const msg = err?.message || 'Invalid email or password. Please try again.';
        setAuthError(msg);
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  // Handle Resend Verification Email
  const handleResendVerificationEmail = async () => {
    if (!unverifiedEmail || resendingVerif || resendVerifCooldown > 0) return;
    setResendingVerif(true);
    try {
      const res: any = await api.post('/auth/resend-verification', { email: unverifiedEmail });
      toast.success(res?.message || 'Verification email sent. Please check your inbox and spam folder.');
      setResendVerifCooldown(60);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to resend verification email.');
    } finally {
      setResendingVerif(false);
    }
  };

  // Handle Check Verification Status in Real-Time
  const handleCheckVerificationStatus = async () => {
    if (!unverifiedEmail || checkingVerif) return;
    setCheckingVerif(true);
    try {
      const res: any = await api.post('/auth/verify-email-status', {
        email: unverifiedEmail,
        password: password || undefined
      });

      if (res?.emailVerified) {
        toast.success('Your email is verified! Please enter your password to continue.');
        setEmailVerificationSuccess(true);
        setUnverifiedEmail(null);
        setAuthError(null);
      } else {
        toast.info('Email is not yet verified. Please click the link sent to your email.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to check verification status.');
    } finally {
      setCheckingVerif(false);
    }
  };

  // OTP digit box input
  const handleOtpChange = (index: number, value: string) => {
    const cleanValue = value.replace(/\D/g, '');
    const newDigits = [...otpDigits];

    if (cleanValue.length > 1) {
      const pastedCodes = cleanValue.slice(0, 6).split('');
      for (let i = 0; i < 6; i++) {
        newDigits[i] = pastedCodes[i] || '';
      }
      setOtpDigits(newDigits);
      const nextIndex = Math.min(pastedCodes.length, 5);
      otpInputRefs.current[nextIndex]?.focus();
      return;
    }

    newDigits[index] = cleanValue;
    setOtpDigits(newDigits);

    if (cleanValue && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pastedData) {
      const newDigits = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        newDigits[i] = pastedData[i] || '';
      }
      setOtpDigits(newDigits);
      const targetFocus = Math.min(pastedData.length, 5);
      otpInputRefs.current[targetFocus]?.focus();
    }
  };

  // Handle Stage 2 OTP Verification
  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (otpExpirySeconds <= 0) {
      toast.error('Verification code expired. Please request a new code.');
      return;
    }

    const code = otpDigits.join('').trim();
    if (code.length !== 6) {
      toast.error('Please enter all 6 digits of the verification code');
      return;
    }

    setLoading(true);
    try {
      const device = getDeviceDetails();
      const isDeviceApproval = stage === 'DEVICE_EMAIL';
      const endpoint = isDeviceApproval ? '/auth/device-approval/verify' : '/auth/2fa/verify';
      const payload = isDeviceApproval
        ? { deviceApprovalTicket, code, device }
        : { mfaTicket, code, device };
      const res: any = await api.post(endpoint, payload);

      if (res?.requiresDeviceApproval) {
        if (res.deviceApprovalMethod === 'EMAIL_CODE' && res.deviceApprovalTicket) {
          setDeviceApprovalTicket(res.deviceApprovalTicket);
          setEmailMasked(res.emailMasked || emailMasked || 'your registered email');
          setStage('DEVICE_EMAIL');
          setOtpDigits(['', '', '', '', '', '']);
          setOtpExpirySeconds(600);
          setResendCooldown(60);
          setCanResend(false);
          toast.info(res.message || 'Device approval code sent to your email.');
          setTimeout(() => {
            otpInputRefs.current[0]?.focus();
          }, 150);
        } else {
          setDevicePendingMessage(
            res.message || 'This device is pending administrator approval. A request has been added to the approval queue.'
          );
          setStage('DEVICE_PENDING');
          toast.info('Device awaiting administrator approval.');
        }
      } else if (res?.success && res?.token && res?.user) {
        setAuth(res.user, res.token, res.refreshToken);
        toast.success(`Welcome back, ${res.user.name}!`);
        navigate('/dashboard');
      } else {
        throw new Error(res?.message || 'Verification failed');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Invalid or expired verification code');
    } finally {
      setLoading(false);
    }
  };

  // Handle Resend OTP Code
  const handleResendCode = async () => {
    if (!canResend || resending) return;
    setResending(true);
    try {
      const isDeviceApproval = stage === 'DEVICE_EMAIL';
      const res: any = isDeviceApproval
        ? await api.post('/auth/device-approval/resend', { deviceApprovalTicket })
        : await api.post('/auth/2fa/resend', { mfaTicket });
      toast.success(res?.message || 'A new verification code has been sent to your email.');
      setResendCooldown(60);
      setCanResend(false);
      setOtpExpirySeconds(600);
      setOtpDigits(['', '', '', '', '', '']);
      otpInputRefs.current[0]?.focus();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to resend verification code');
    } finally {
      setResending(false);
    }
  };

  const transitionDuration = prefersReducedMotion ? 0 : 0.18;

  return (
    <div
      data-theme-mode={effectiveTheme}
      className="relative min-h-dvh flex flex-col justify-between bg-background bg-slate-50 dark:bg-[#0B0F19] text-foreground transition-colors duration-200 selection:bg-cyan-600 selection:text-white dark:selection:bg-cyan-400 dark:selection:text-[#0B0F19] font-sans antialiased overflow-x-hidden"
    >
      {/* Subtle Architectural Dot-Matrix Grid & Soft Radial Ambient Glow */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0 mts-login-grid" />
        <div className="absolute inset-0 mts-login-radial" />
      </div>

      {/* Shared Unified Top Navigation Bar */}
      <Navbar />

      {/* Main Centered Single-Column Sign-In Area */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 pt-24 sm:pt-28 pb-20 sm:pb-12">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: transitionDuration, ease: 'easeOut' }}
          className="w-full max-w-[430px] mx-auto"
        >
          {/* Session Expiration Notice Banner */}
          {sessionExpiredReason && (
            <div
              role="status"
              className="mb-4 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100 text-xs flex items-start gap-2.5"
            >
              <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-semibold text-amber-900 dark:text-amber-200">Session Expired</p>
                <p className="text-amber-800 dark:text-amber-200/90 leading-relaxed text-[12px]">
                  {sessionExpiredReason === 'inactivity'
                    ? 'Your previous session timed out after inactivity. Please sign in to resume your workstation.'
                    : 'Your previous session has expired. Please sign in again to continue.'}
                </p>
              </div>
            </div>
          )}

          {/* Email Verification Alerts */}
          {emailVerificationSuccess && (
            <div
              role="status"
              className="mb-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-emerald-950 dark:text-emerald-100 text-xs flex items-start gap-2.5"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-[12px] font-medium leading-relaxed">
                Email verified successfully! Please enter your password to sign in.
              </p>
            </div>
          )}

          {emailVerificationError && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-950 dark:text-rose-100 text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-[12px] font-medium leading-relaxed">
                {emailVerificationError}
              </p>
            </div>
          )}

          {unverifiedEmail && (
            <div
              role="status"
              className="mb-4 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100 text-xs space-y-2.5"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">Email Verification Required</p>
                  <p className="text-amber-800 dark:text-amber-200/90 leading-relaxed text-[12px]">
                    Please confirm your email address <strong className="font-semibold text-slate-950 dark:text-white">{unverifiedEmail}</strong> by clicking the link sent to your inbox.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={handleResendVerificationEmail}
                  disabled={resendingVerif || resendVerifCooldown > 0}
                  className="text-xs font-semibold text-cyan-700 dark:text-cyan-400 hover:underline disabled:text-slate-400 dark:disabled:text-slate-500 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 dark:focus-visible:ring-cyan-400 rounded-sm"
                >
                  {resendingVerif ? 'Sending email...' : resendVerifCooldown > 0 ? `Resend link in ${resendVerifCooldown}s` : 'Resend verification email'}
                </button>
                <button
                  type="button"
                  onClick={handleCheckVerificationStatus}
                  disabled={checkingVerif}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline disabled:text-slate-400 dark:disabled:text-slate-500 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 dark:focus-visible:ring-cyan-400 rounded-sm"
                >
                  {checkingVerif ? 'Checking...' : 'Check Status Now'}
                </button>
              </div>
            </div>
          )}

          {/* Main Sign-In Card */}
          <Card className="border border-border dark:border-[#1F2937] bg-card dark:bg-[#111827] text-card-foreground shadow-[0_14px_34px_-12px_rgba(15,23,42,0.09),0_2px_6px_rgba(15,23,42,0.04)] dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.65)] rounded-2xl overflow-hidden py-0 gap-0 transition-colors">
            <AnimatePresence mode="wait">
              {stage === 'CREDENTIALS' ? (
                <motion.div
                  key="stage-credentials"
                  initial={prefersReducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: transitionDuration }}
                >
                  <CardHeader className="px-6 sm:px-8 pt-8 pb-4 text-center space-y-2.5">
                    <div className="mx-auto mb-1 flex items-center justify-center" aria-hidden="true">
                      <BrandLogo
                        variant="icon"
                        size="md"
                        linkTo={null}
                        alt="MTS Lab Logo"
                        className="rounded-xl"
                        imgClassName="w-11 h-11 object-contain"
                      />
                    </div>
                    <CardTitle className="text-2xl font-bold text-slate-950 dark:text-slate-50 tracking-tight">
                      Welcome Back
                    </CardTitle>
                    <CardDescription className="text-sm text-slate-600 dark:text-slate-400 max-w-[330px] mx-auto leading-relaxed">
                      Sign in to your MTS Lab account to access your repair workstation.
                    </CardDescription>
                  </CardHeader>

                  {/* Authentication Error Banner */}
                  {authError && (
                    <div
                      id="login-auth-error"
                      role="alert"
                      aria-live="polite"
                      className="mx-6 sm:mx-8 mb-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-xs flex items-start gap-2.5"
                    >
                      <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                      <p className="leading-relaxed text-[12.5px] font-medium">
                        {authError}
                      </p>
                    </div>
                  )}

                  <form onSubmit={handleCredentialsSubmit} noValidate aria-busy={loading}>
                    <CardContent className="space-y-4 px-6 sm:px-8 pt-1 pb-2">
                      {/* Username / Work Email Field */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="login-identity"
                          className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                        >
                          Work Email or Username
                        </label>
                        <div className="relative">
                          <Mail
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-400 pointer-events-none"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <Input
                            id="login-identity"
                            name="username"
                            type="text"
                            placeholder="Enter your work email or username"
                            value={identity}
                            onChange={(e) => {
                              setIdentity(e.target.value);
                              if (authError) setAuthError(null);
                            }}
                            className="pl-10 pr-3.5 h-11 rounded-lg border-slate-300 dark:border-[#374151] bg-white dark:bg-[#0B0F19] text-slate-950 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400 focus-visible:bg-white dark:focus-visible:bg-[#0B0F19] focus-visible:border-cyan-600 dark:focus-visible:border-cyan-400 focus-visible:ring-2 focus-visible:ring-cyan-600/20 dark:focus-visible:ring-cyan-400/25 transition-colors font-normal"
                            required
                            autoFocus
                            autoComplete="username"
                            aria-invalid={Boolean(authError)}
                            aria-describedby={authError ? 'login-auth-error' : undefined}
                            disabled={loading}
                          />
                        </div>
                      </div>

                      {/* Password Field */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="login-password"
                            className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                          >
                            Password
                          </label>
                          <Link
                            to="/forgot-password"
                            className="text-xs font-semibold text-cyan-700 dark:text-cyan-400 hover:text-cyan-800 dark:hover:text-cyan-300 hover:underline transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 dark:focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#111827]"
                          >
                            Forgot Password?
                          </Link>
                        </div>
                        <div className="relative">
                          <Lock
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-400 pointer-events-none"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <Input
                            id="login-password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            placeholder="Enter your password"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              if (authError) setAuthError(null);
                            }}
                            className="pl-10 pr-11 h-11 rounded-lg border-slate-300 dark:border-[#374151] bg-white dark:bg-[#0B0F19] text-slate-950 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400 focus-visible:bg-white dark:focus-visible:bg-[#0B0F19] focus-visible:border-cyan-600 dark:focus-visible:border-cyan-400 focus-visible:ring-2 focus-visible:ring-cyan-600/20 dark:focus-visible:ring-cyan-400/25 transition-colors font-normal"
                            required
                            autoComplete="current-password"
                            aria-invalid={Boolean(authError)}
                            aria-describedby={authError ? 'login-auth-error' : undefined}
                            disabled={loading}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            disabled={loading}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F2937] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 dark:focus-visible:ring-cyan-400"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            aria-pressed={showPassword}
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    </CardContent>

                    <CardFooter className="px-6 sm:px-8 pb-8 pt-3 flex flex-col gap-3 bg-transparent">
                      <Button
                        type="submit"
                        className="w-full h-11 rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-[#0B0F19] font-semibold text-sm transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 dark:focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#111827]"
                        disabled={loading}
                      >
                        {loading ? (
                          <span className="inline-flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                            <span>Signing In...</span>
                          </span>
                        ) : (
                          'Sign In to Dashboard'
                        )}
                      </Button>

                      <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 pt-2.5 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-[#1F2937] w-full">
                        <span>Tracking a repair?</span>
                        <Link
                          to="/track"
                          className="font-semibold text-cyan-700 dark:text-cyan-400 hover:text-cyan-800 dark:hover:text-cyan-300 hover:underline transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 dark:focus-visible:ring-cyan-400"
                        >
                          Customer Status Lookup
                        </Link>
                      </div>
                    </CardFooter>
                  </form>
                </motion.div>
              ) : stage === 'DEVICE_PENDING' ? (
                <motion.div
                  key="stage-device-pending"
                  initial={prefersReducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: transitionDuration }}
                >
                  <CardHeader className="px-6 sm:px-8 pt-8 pb-4 text-center space-y-2.5">
                    <div
                      className="mx-auto w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 flex items-center justify-center mb-1"
                      aria-hidden="true"
                    >
                      <Clock className="h-5 w-5" strokeWidth={1.75} />
                    </div>
                    <CardTitle className="text-2xl font-bold text-slate-950 dark:text-slate-50 tracking-tight">
                      Device Pending Approval
                    </CardTitle>
                    <CardDescription className="text-sm text-slate-600 dark:text-slate-400 max-w-[330px] mx-auto leading-relaxed">
                      {devicePendingMessage || 'This device is awaiting administrator approval before you can sign in.'}
                    </CardDescription>
                  </CardHeader>
                  <CardFooter className="px-6 sm:px-8 pb-8 pt-2 flex flex-col gap-3 bg-transparent">
                    <Button
                      type="button"
                      onClick={() => {
                        setStage('CREDENTIALS');
                        setAuthError(null);
                      }}
                      className="w-full h-11 rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-[#0B0F19] font-semibold text-sm transition-colors cursor-pointer"
                    >
                      Back to Sign In
                    </Button>
                  </CardFooter>
                </motion.div>
              ) : (
                <motion.div
                  key={stage === 'DEVICE_EMAIL' ? 'stage-device-email' : 'stage-2fa'}
                  initial={prefersReducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: transitionDuration }}
                >
                  <CardHeader className="px-6 sm:px-8 pt-8 pb-4 text-center space-y-2.5">
                    <div
                      className="mx-auto w-11 h-11 rounded-xl bg-slate-100/90 dark:bg-[#0B0F19] border border-slate-200 dark:border-[#1F2937] text-cyan-700 dark:text-cyan-400 flex items-center justify-center mb-1"
                      aria-hidden="true"
                    >
                      <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
                    </div>
                    <CardTitle className="text-2xl font-bold text-slate-950 dark:text-slate-50 tracking-tight">
                      {stage === 'DEVICE_EMAIL' ? 'Approve New Device' : 'Two-Factor Authentication'}
                    </CardTitle>
                    <CardDescription className="text-sm text-slate-600 dark:text-slate-400 max-w-[330px] mx-auto leading-relaxed">
                      {stage === 'DEVICE_EMAIL'
                        ? 'Enter the one-time device approval code sent to:'
                        : 'Enter the 6-digit verification code sent to:'}
                      <span className="block font-semibold text-slate-950 dark:text-white mt-1 font-mono text-[13px] break-all">
                        {emailMasked}
                      </span>
                    </CardDescription>
                  </CardHeader>

                  <form onSubmit={handleVerify2FA} aria-busy={loading}>
                    <CardContent className="space-y-4 px-6 sm:px-8 pt-1 pb-2">
                      {/* 6-box OTP input */}
                      <div className="flex justify-between gap-1.5 sm:gap-2">
                        {otpDigits.map((digit, index) => (
                          <input
                            key={index}
                            ref={(el) => {
                              otpInputRefs.current[index] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={1}
                            disabled={otpExpirySeconds <= 0 || loading}
                            value={digit}
                            onChange={(e) => handleOtpChange(index, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(index, e)}
                            onPaste={index === 0 ? handleOtpPaste : undefined}
                            aria-label={`Digit ${index + 1} of verification code`}
                            className="w-10 h-12 sm:w-12 sm:h-13 text-center text-lg sm:text-xl font-bold font-mono tabular-nums rounded-lg border border-slate-300 dark:border-[#374151] bg-white dark:bg-[#0B0F19] text-slate-950 dark:text-slate-100 focus:border-cyan-600 dark:focus:border-cyan-400 focus:ring-2 focus:ring-cyan-600/20 dark:focus:ring-cyan-400/25 transition-colors outline-none disabled:opacity-40 disabled:bg-slate-100 dark:disabled:bg-[#1F2937]"
                          />
                        ))}
                      </div>

                      {/* Expiration Countdown & Notice */}
                      <div className="flex items-center justify-center pt-1">
                        {otpExpirySeconds > 0 ? (
                          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                            <Clock className="h-3.5 w-3.5 text-cyan-700 dark:text-cyan-400" strokeWidth={1.75} aria-hidden="true" />
                            <span>
                              Code expires in{' '}
                              <span className="font-mono tabular-nums font-semibold text-slate-950 dark:text-white">
                                {formatExpiryTime(otpExpirySeconds)}
                              </span>
                            </span>
                          </div>
                        ) : (
                          <div
                            role="alert"
                            className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 w-full"
                          >
                            <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>Verification code expired. Please request a new code.</span>
                          </div>
                        )}
                      </div>

                      {/* Resend code controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                        <button
                          type="button"
                          onClick={handleResendCode}
                          disabled={!canResend || resending}
                          className="inline-flex items-center gap-1.5 font-semibold text-cyan-700 dark:text-cyan-400 hover:underline disabled:text-slate-400 dark:disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 dark:focus-visible:ring-cyan-400 rounded-sm"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} strokeWidth={1.75} aria-hidden="true" />
                          <span>{canResend ? 'Resend Code' : `Resend in ${resendCooldown}s`}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setStage('CREDENTIALS');
                            setAuthError(null);
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 dark:focus-visible:ring-cyan-400 rounded-sm"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Back to Credentials</span>
                        </button>
                      </div>
                    </CardContent>

                    <CardFooter className="px-6 sm:px-8 pb-8 pt-3 flex flex-col gap-3 bg-transparent">
                      <Button
                        type="submit"
                        className="w-full h-11 rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-[#0B0F19] font-semibold text-sm transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 dark:focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#111827]"
                        disabled={loading || otpDigits.join('').length !== 6 || otpExpirySeconds <= 0}
                      >
                        {loading ? (
                          <span className="inline-flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                            <span>Authenticating...</span>
                          </span>
                        ) : (
                          stage === 'DEVICE_EMAIL' ? 'Approve Device & Sign In' : 'Verify Code & Sign In'
                        )}
                      </Button>
                    </CardFooter>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        </motion.div>
      </main>

      {/* Footer — padded horizontally on mobile to remain clear of floating WhatsApp trigger */}
      <footer className="relative z-10 w-full py-4 px-20 sm:px-6 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-border dark:border-[#1F2937] bg-white/75 dark:bg-[#0B0F19]/85 backdrop-blur-sm transition-colors">
        &copy; {new Date().getFullYear()} MTS Lab. Mobile Technology Station.
      </footer>
    </div>
  );
}
