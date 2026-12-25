import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Mail,
  Loader2,
  ArrowLeft,
  KeyRound,
  RefreshCw,
  Clock,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
  Sun,
  Moon,
  MoonStar
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { api } from '@/services/api';
import { useAppTheme } from '@/context/ThemeContext';
import { toast } from 'sonner';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import BrandLogo from '@/components/BrandLogo';
import { Tooltip } from '@/components/ui/tooltip';

const RECOVERY_CODE_SENT_MESSAGE =
  'A 6-digit recovery code has been sent to your email.';

export default function ForgotPassword() {
  const { isDarkMode, isNightMode, setUserPreference } = useAppTheme();
  const prefersReducedMotion = useReducedMotion();

  const nextTheme = isNightMode ? 'light' : isDarkMode ? 'night' : 'dark';
  const nextThemeLabel =
    nextTheme === 'light'
      ? 'Switch to Light Mode'
      : nextTheme === 'night'
        ? 'Switch to Night Mode'
        : 'Switch to Dark Mode';
  const currentThemeLabel = isNightMode ? 'Night' : isDarkMode ? 'Dark' : 'Light';

  const toggleTheme = () => {
    setUserPreference(nextTheme);
  };

  const [email, setEmail] = useState('');
  const [resetTicket, setResetTicket] = useState('');
  const [emailMasked, setEmailMasked] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [step, setStep] = useState<'EMAIL' | 'OTP'>('EMAIL');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  // Timers
  const [resendCooldown, setResendCooldown] = useState(60);
  const [canResend, setCanResend] = useState(false);
  const [resending, setResending] = useState(false);
  const [otpExpirySeconds, setOtpExpirySeconds] = useState(900); // 15 minutes expiration

  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const navigate = useNavigate();

  // Countdown timer for resend cooldown
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (step === 'OTP' && resendCooldown > 0) {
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
  }, [step, resendCooldown]);

  // 15-minute countdown timer for OTP Expiration
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (step === 'OTP' && otpExpirySeconds > 0) {
      timer = setInterval(() => {
        setOtpExpirySeconds((prev) => Math.max(0, prev - 1));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [step, otpExpirySeconds]);

  const formatExpiryTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSendResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      setErrorMessage('Please enter a valid email address.');
      toast.error('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const res: any = await api.post('/auth/forgot-password', { email: cleanEmail });

      if (res?.success) {
        const ticket = res?.resetTicket || 'recovery-session';
        const masked = res?.emailMasked || cleanEmail;

        setResetTicket(ticket);
        setEmailMasked(masked);
        setSubmittedNotice(res?.message || RECOVERY_CODE_SENT_MESSAGE);
        setStep('OTP');
        setOtpDigits(['', '', '', '', '', '']);
        setOtpExpirySeconds(900); // 15 minutes
        setResendCooldown(60);
        setCanResend(false);
        toast.success(res?.message || RECOVERY_CODE_SENT_MESSAGE);

        setTimeout(() => {
          otpInputRefs.current[0]?.focus();
        }, 150);
      } else {
        const errorText = res?.error || res?.message || 'Unable to process your request right now. Please try again.';
        setErrorMessage(errorText);
        toast.error(errorText);
      }
    } catch (err: any) {
      const errorText = err?.message || err?.error || 'Unable to process your request right now. Please try again.';
      setErrorMessage(errorText);
      toast.error(errorText);
    } finally {
      setLoading(false);
    }
  };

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

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    if (otpExpirySeconds <= 0) {
      toast.error('Recovery code expired. Please request a new code.');
      return;
    }

    const code = otpDigits.join('').trim();
    if (code.length !== 6) {
      toast.error('Please enter all 6 digits of the recovery code');
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const res: any = await api.post('/auth/verify-otp', {
        resetTicket,
        email: email.trim().toLowerCase(),
        code
      });

      if (res?.success && res?.resetToken) {
        toast.success('Code verified successfully.');
        navigate('/reset-password', { state: { resetToken: res.resetToken } });
      } else {
        throw new Error(res?.error || res?.message || 'Invalid or expired recovery code.');
      }
    } catch (err: any) {
      const msg = err?.error || err?.message || 'Invalid or expired recovery code. Please check your email or request a new code.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (!canResend || resending) return;
    setResending(true);
    setErrorMessage(null);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const res: any = await api.post('/auth/forgot-password', { email: cleanEmail });
      if (res?.success) {
        if (res?.resetTicket) {
          setResetTicket(res.resetTicket);
        }
        toast.success(res?.message || RECOVERY_CODE_SENT_MESSAGE);
        setResendCooldown(60);
        setCanResend(false);
        setOtpExpirySeconds(900);
        setOtpDigits(['', '', '', '', '', '']);
        otpInputRefs.current[0]?.focus();
      } else {
        toast.error(res?.error || 'Failed to resend recovery code.');
      }
    } catch (err: any) {
      toast.error(err?.message || err?.error || 'Failed to resend recovery code. Please try again.');
    } finally {
      setResending(false);
    }
  };

  const transitionDuration = prefersReducedMotion ? 0 : 0.18;

  return (
    <div className="relative min-h-dvh flex flex-col justify-between bg-[var(--bg)] mts-auth-canvas text-[var(--ink)] transition-colors duration-200 selection:bg-[var(--brand-fill)] selection:text-[var(--on-brand)] font-sans antialiased overflow-x-hidden">
      {/* Subtle Low-Contrast Architectural Dot Grid & Radial Ambient Tint */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0 mts-login-radial" />
        <div className="absolute inset-0 mts-login-grid" />
      </div>

      {/* Top Navigation Bar */}
      <header className="relative z-10 w-full border-b border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-md transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          {/* Left: Official MTS Lab Logo + MTS LAB Brand Text */}
          <Link
            to="/"
            aria-label="MTS Lab Home"
            className="inline-flex items-center gap-2.5 sm:gap-3 shrink-0 rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
          >
            <BrandLogo
              variant="icon"
              size="md"
              linkTo={null}
              alt="MTS Lab Logo"
              className="rounded-lg"
              imgClassName="w-9 h-9 sm:w-10 sm:h-10 object-contain"
            />
            <span className="text-sm sm:text-[15px] font-bold tracking-tight leading-none text-[var(--ink)] whitespace-nowrap">
              MTS <span className="text-[var(--brand)]">LAB</span>
            </span>
          </Link>

          {/* Right: Theme Toggle + Back to Sign In */}
          <nav aria-label="Account recovery navigation" className="flex items-center gap-2 shrink-0">
            <Tooltip content={nextThemeLabel} side="bottom" sideOffset={8}>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={nextThemeLabel}
                aria-pressed={isDarkMode}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] bg-[var(--raised)] hover:bg-[var(--surface)] border border-[var(--line-strong)] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
              >
                {isNightMode ? (
                  <MoonStar className="h-4 w-4 text-[var(--brand)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                ) : isDarkMode ? (
                  <Moon className="h-4 w-4 text-[var(--warn)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Sun className="h-4 w-4 text-[var(--ink)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{currentThemeLabel}</span>
              </button>
            </Tooltip>

            <Link
              to="/login"
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3 sm:px-3.5 rounded-lg text-xs font-semibold text-[var(--ink)] bg-[var(--surface)] hover:bg-[var(--raised)] border border-[var(--line-strong)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden min-[375px]:inline">Back to Sign In</span>
              <span className="min-[375px]:hidden">Sign In</span>
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Centered Recovery Workspace */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-6 sm:py-10">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: transitionDuration, ease: 'easeOut' }}
          className="w-full max-w-[440px] mx-auto"
        >
          {/* Main Card */}
          <Card className="border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow)] rounded-2xl overflow-hidden py-0 gap-0 transition-colors">
            <AnimatePresence mode="wait">
              {step === 'EMAIL' ? (
                <motion.div
                  key="step-email"
                  initial={prefersReducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: transitionDuration }}
                >
                  <CardHeader className="px-5 sm:px-8 pt-7 sm:pt-8 pb-5 text-center space-y-2.5">
                    <div
                      className="mx-auto w-11 h-11 rounded-xl bg-[var(--raised)] border border-[var(--line)] text-[var(--brand)] flex items-center justify-center mb-1"
                      aria-hidden="true"
                    >
                      <KeyRound className="h-5 w-5" strokeWidth={1.75} />
                    </div>
                    <CardTitle className="text-2xl font-bold text-[var(--ink)] tracking-tight text-balance">
                      Forgot Password?
                    </CardTitle>
                    <CardDescription className="text-sm text-[var(--ink-2)] max-w-[360px] mx-auto leading-relaxed">
                      Enter the email address linked to your account and we&apos;ll send a verification code to reset your password.
                    </CardDescription>
                  </CardHeader>

                  <form onSubmit={handleSendResetRequest} noValidate aria-busy={loading}>
                    <CardContent className="space-y-4 px-5 sm:px-8 pt-0 pb-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="recovery-email"
                          className="block text-xs font-semibold text-[var(--ink)]"
                        >
                          Email Address
                        </label>
                        <div className="relative">
                          <Mail
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)] pointer-events-none"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <Input
                            id="recovery-email"
                            type="email"
                            placeholder="name@example.com"
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              if (errorMessage) setErrorMessage(null);
                            }}
                            className={`pl-10 pr-3.5 h-11 rounded-lg border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus-visible:bg-[var(--surface)] focus-visible:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/20 transition-colors font-normal ${
                              errorMessage
                                ? 'border-[var(--bad)] focus-visible:border-[var(--bad)] focus-visible:ring-[var(--bad)]/20'
                                : ''
                            }`}
                            required
                            autoFocus
                            autoComplete="email"
                            disabled={loading}
                            aria-invalid={!!errorMessage}
                            aria-describedby={errorMessage ? 'recovery-email-error' : undefined}
                          />
                        </div>

                        {/* Associated Email Input Validation Error */}
                        {errorMessage && (
                          <div
                            id="recovery-email-error"
                            className="p-3 rounded-lg bg-[var(--bad-soft)] border border-[var(--bad)]/35 text-[var(--ink)] text-xs flex items-start gap-2.5 mt-2"
                            role="alert"
                            aria-live="polite"
                          >
                            <AlertCircle className="h-4 w-4 text-[var(--bad)] shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                            <span className="leading-relaxed font-medium text-[12px]">{errorMessage}</span>
                          </div>
                        )}
                      </div>
                    </CardContent>

                    <CardFooter className="px-5 sm:px-8 pt-3 pb-7 sm:pb-8 flex flex-col gap-3 bg-transparent">
                      <Button
                        type="submit"
                        className="w-full h-11 rounded-lg bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-semibold text-sm whitespace-nowrap transition-colors disabled:bg-[var(--raised)] disabled:text-[var(--ink-3)] disabled:border disabled:border-[var(--line)] disabled:opacity-100 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                        disabled={loading || !email.trim()}
                      >
                        {loading ? (
                          <span className="inline-flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                            <span>Sending Recovery Code...</span>
                          </span>
                        ) : (
                          'Send Recovery Code'
                        )}
                      </Button>

                      <Link
                        to="/login"
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] transition-colors rounded-lg whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>Return to Sign In</span>
                      </Link>
                    </CardFooter>
                  </form>
                </motion.div>
              ) : (
                <motion.div
                  key="step-otp"
                  initial={prefersReducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: transitionDuration }}
                >
                  <CardHeader className="px-5 sm:px-8 pt-7 sm:pt-8 pb-4 text-center space-y-2.5">
                    <div
                      className="mx-auto w-11 h-11 rounded-xl bg-[var(--raised)] border border-[var(--line)] text-[var(--brand)] flex items-center justify-center mb-1"
                      aria-hidden="true"
                    >
                      <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
                    </div>
                    <CardTitle className="text-2xl font-bold text-[var(--ink)] tracking-tight text-balance">
                      Verify Recovery Code
                    </CardTitle>
                    <CardDescription className="text-sm text-[var(--ink-2)] max-w-[360px] mx-auto leading-relaxed">
                      Enter the 6-digit recovery code.
                      {emailMasked && (
                        <span className="mt-1.5 inline-flex items-center justify-center gap-1.5 font-semibold text-[var(--ink)] font-mono text-[13px] break-all max-w-full">
                          <Mail className="h-3.5 w-3.5 text-[var(--brand)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span>{emailMasked}</span>
                        </span>
                      )}
                    </CardDescription>
                  </CardHeader>

                  {/* Recovery Code Sent Confirmation */}
                  <div className="mx-5 sm:mx-8 mt-1 mb-3 p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] text-[var(--ink-2)] text-xs flex items-start gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-[var(--ok)] shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                    <p className="leading-relaxed text-[12px] font-medium">
                      {submittedNotice || RECOVERY_CODE_SENT_MESSAGE}
                    </p>
                  </div>

                  {/* Error Notice */}
                  {errorMessage && (
                    <div
                      className="mx-5 sm:mx-8 mb-3 p-3 rounded-lg bg-[var(--bad-soft)] border border-[var(--bad)]/35 text-[var(--ink)] text-xs flex items-start gap-2.5"
                      role="alert"
                      aria-live="polite"
                    >
                      <AlertCircle className="h-4 w-4 text-[var(--bad)] shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                      <p className="leading-relaxed text-[12px] font-medium">
                        {errorMessage}
                      </p>
                    </div>
                  )}

                  <form onSubmit={handleVerifyOTP} noValidate aria-busy={loading}>
                    <CardContent className="space-y-4 px-5 sm:px-8 pt-1 pb-2">
                      {/* 6-box OTP input */}
                      <div className="grid grid-cols-6 gap-1.5 sm:gap-2.5" role="group" aria-label="6-digit verification code">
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
                            autoComplete={index === 0 ? 'one-time-code' : 'off'}
                            disabled={otpExpirySeconds <= 0 || loading}
                            value={digit}
                            onChange={(e) => handleOtpChange(index, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(index, e)}
                            onPaste={index === 0 ? handleOtpPaste : undefined}
                            aria-label={`Digit ${index + 1} of verification code`}
                            className="w-full min-w-0 h-12 sm:h-13 text-center text-lg sm:text-xl font-bold font-mono tabular-nums rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] focus-visible:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/20 transition-colors outline-none disabled:opacity-50 disabled:bg-[var(--raised)] disabled:cursor-not-allowed"
                          />
                        ))}
                      </div>

                      {/* Expiration Countdown & Notice */}
                      <div className="flex items-center justify-center pt-1">
                        {otpExpirySeconds > 0 ? (
                          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-2)]">
                            <Clock className="h-3.5 w-3.5 text-[var(--brand)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>
                              Code expires in{' '}
                              <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                                {formatExpiryTime(otpExpirySeconds)}
                              </span>
                            </span>
                          </div>
                        ) : (
                          <div
                            role="alert"
                            className="p-2.5 rounded-lg bg-[var(--bad-soft)] border border-[var(--bad)]/35 text-[var(--ink)] text-xs font-semibold flex items-center justify-center gap-1.5 w-full"
                          >
                            <AlertCircle className="h-4 w-4 text-[var(--bad)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>Verification code expired. Please request a new code.</span>
                          </div>
                        )}
                      </div>

                      {/* Resend code controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-[var(--line)]">
                        <button
                          type="button"
                          onClick={handleResendCode}
                          disabled={!canResend || resending}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-1.5 font-semibold text-[var(--brand)] hover:underline disabled:text-[var(--ink-3)] disabled:no-underline disabled:cursor-not-allowed transition-colors cursor-pointer rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${resending ? 'animate-spin' : ''}`} strokeWidth={1.75} aria-hidden="true" />
                          <span className="tabular-nums">{canResend ? 'Resend Code' : `Resend in ${resendCooldown}s`}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setStep('EMAIL');
                            setErrorMessage(null);
                          }}
                          className="inline-flex items-center gap-1 min-h-[40px] px-1.5 font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] transition-colors cursor-pointer rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                        >
                          <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span>Change Email</span>
                        </button>
                      </div>
                    </CardContent>

                    <CardFooter className="px-5 sm:px-8 pt-3 pb-7 sm:pb-8 flex flex-col gap-3 bg-transparent">
                      <Button
                        type="submit"
                        className="w-full h-11 rounded-lg bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-semibold text-sm whitespace-nowrap transition-colors disabled:bg-[var(--raised)] disabled:text-[var(--ink-3)] disabled:border disabled:border-[var(--line)] disabled:opacity-100 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                        disabled={loading || otpDigits.join('').length !== 6 || otpExpirySeconds <= 0}
                      >
                        {loading ? (
                          <span className="inline-flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                            <span>Verifying Code...</span>
                          </span>
                        ) : (
                          'Verify Code & Set New Password'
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

      {/* Footer */}
      <footer className="relative z-10 w-full py-4 px-4 sm:px-6 text-center text-xs text-[var(--ink-2)] border-t border-[var(--line)] bg-[var(--surface)]/85 backdrop-blur-sm transition-colors">
        &copy; {new Date().getFullYear()} MTS Lab. Confidential &amp; Encrypted Account Recovery.
      </footer>
    </div>
  );
}
