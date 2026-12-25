import React, { useState } from 'react';
import { useNavigate, useLocation, Navigate, Link } from 'react-router-dom';
import {
  Lock,
  Loader2,
  ShieldCheck,
  Eye,
  EyeOff,
  ArrowLeft,
  KeyRound,
  CheckCircle2,
  AlertCircle,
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
import { motion } from 'motion/react';
import BrandLogo from '@/components/BrandLogo';
import { Tooltip } from '@/components/ui/tooltip';

export default function ResetPassword() {
  const { isDarkMode, isNightMode, setUserPreference } = useAppTheme();

  const nextTheme = isNightMode ? 'light' : isDarkMode ? 'night' : 'dark';
  const nextThemeLabel =
    nextTheme === 'light'
      ? 'Switch to Light Theme'
      : nextTheme === 'night'
        ? 'Switch to Night Theme'
        : 'Switch to Dark Theme';
  const currentThemeLabel = isNightMode ? 'Night' : isDarkMode ? 'Dark' : 'Light';

  const toggleTheme = () => {
    setUserPreference(nextTheme);
  };

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const resetToken = location.state?.resetToken;

  if (!resetToken) {
    return <Navigate to="/forgot-password" replace />;
  }

  // Password requirements calculation
  const hasMinLength = newPassword.length >= 8;
  const hasNumberOrSymbol = /[0-9!@#$%^&*(),.?":{}|<>]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!hasMinLength) {
      const msg = 'Password must be at least 8 characters long.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    if (newPassword !== confirmPassword) {
      const msg = 'Passwords do not match. Please verify both fields.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const res: any = await api.post('/auth/reset-password', { resetToken, newPassword });
      toast.success(res?.message || 'Password reset successfully. Please sign in with your new password.');
      navigate('/login', { replace: true });
    } catch (err: any) {
      const msg = err?.error || err?.message || 'Failed to reset password. The link or token may have expired.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[var(--bg)] text-[var(--ink)] transition-colors duration-200 selection:bg-[var(--brand-fill)] selection:text-[var(--on-brand)] font-sans antialiased">
      {/* Background Decorative Ambience */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[600px] h-[350px] bg-[var(--brand-soft)]/50 blur-3xl rounded-full opacity-75" />
        <div className="absolute -bottom-32 right-1/4 w-[450px] h-[300px] bg-[var(--ok-soft)]/45 blur-3xl rounded-full opacity-75" />
      </div>

      {/* Top Bar / Header */}
      <header className="relative z-10 w-full px-4 sm:px-8 py-4 sm:py-5 flex items-center justify-between border-b border-[var(--line)] bg-[var(--surface)]/85 backdrop-blur-md transition-colors">
        <div className="flex items-center gap-3">
          <BrandLogo
            variant="icon"
            size="md"
            linkTo="/"
            imgClassName="w-9 h-9 drop-shadow-md hover:scale-105 transition-transform"
          />
          <div className="hidden sm:block">
            <span className="text-sm font-black tracking-tight text-[var(--ink)]">
              MTS <span className="text-[var(--brand)]">LAB</span>
            </span>
            <span className="text-[11px] block text-[var(--ink-2)] font-medium">Enterprise Repair Portal</span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Global Theme Controller Toggle */}
          <Tooltip content={nextThemeLabel}>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] transition-colors px-2.5 py-1.5 rounded-lg bg-[var(--raised)] hover:bg-[var(--surface)] border border-[var(--line-strong)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              aria-label={nextThemeLabel}
              aria-pressed={isDarkMode}
            >
              {isNightMode ? (
                <MoonStar className="h-4 w-4 text-[var(--brand)]" />
              ) : isDarkMode ? (
                <Moon className="h-4 w-4 text-[var(--warn)]" />
              ) : (
                <Sun className="h-4 w-4 text-[var(--ink)]" />
              )}
              <span className="hidden sm:inline">{currentThemeLabel}</span>
            </button>
          </Tooltip>

          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] transition-colors px-3 py-1.5 rounded-lg hover:bg-[var(--raised)] border border-[var(--line-strong)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Cancel & Sign In</span>
          </Link>
        </div>
      </header>

      {/* Main Container */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="w-full max-w-[440px]"
        >
          {/* Main Card Container */}
          <Card className="border border-[var(--line)] shadow-[var(--shadow)] rounded-2xl sm:rounded-3xl bg-[var(--surface)] text-[var(--ink)] overflow-hidden transition-colors">
            <CardHeader className="pt-8 pb-3 text-center space-y-2">
              <div className="mx-auto w-12 h-12 bg-[var(--ok-soft)] text-[var(--ok)] rounded-2xl flex items-center justify-center mb-1 border border-[var(--ok)]/30 shadow-inner">
                <KeyRound className="h-6 w-6" />
              </div>
              <CardTitle className="text-2xl sm:text-3xl font-black text-[var(--ink)] tracking-tight">
                Create New Password
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm font-medium text-[var(--ink-2)] max-w-[340px] mx-auto leading-relaxed">
                Choose a strong, secure password with at least 8 characters.
              </CardDescription>
            </CardHeader>

            {/* Error Message Alert */}
            {errorMsg && (
              <div className="mx-6 sm:mx-8 mb-3 p-3.5 rounded-xl bg-[var(--bad-soft)] border border-[var(--bad)]/35 text-[var(--ink)] text-xs flex items-start gap-2.5" role="alert">
                <AlertCircle className="h-4 w-4 text-[var(--bad)] shrink-0 mt-0.5" />
                <p className="leading-relaxed text-[12px] font-medium">
                  {errorMsg}
                </p>
              </div>
            )}

            <form onSubmit={handleReset} noValidate>
              <CardContent className="space-y-4 px-6 sm:px-8 pt-2">
                {/* New Password Field */}
                <div className="space-y-1.5">
                  <label htmlFor="new-password" className="text-xs font-semibold text-[var(--ink)] ml-1">
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)] pointer-events-none" />
                    <Input
                      id="new-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Enter new password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      className="pl-10 pr-10 h-12 rounded-xl border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus-visible:bg-[var(--surface)] focus-visible:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/20 transition-all text-sm font-medium"
                      required
                      autoFocus
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-2)] hover:text-[var(--ink)] transition-colors p-1 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Confirm Password Field */}
                <div className="space-y-1.5">
                  <label htmlFor="confirm-password" className="text-xs font-semibold text-[var(--ink)] ml-1">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <ShieldCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)] pointer-events-none" />
                    <Input
                      id="confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Re-type new password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      className="pl-10 pr-10 h-12 rounded-xl border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus-visible:bg-[var(--surface)] focus-visible:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/20 transition-all text-sm font-medium"
                      required
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-2)] hover:text-[var(--ink)] transition-colors p-1 cursor-pointer"
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Password Criteria Checklist */}
                <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-1.5 text-xs text-[var(--ink-2)]">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className={`h-3.5 w-3.5 ${hasMinLength ? 'text-[var(--ok)]' : 'text-[var(--ink-3)]'}`} />
                    <span className={hasMinLength ? 'text-[var(--ink)] font-medium' : ''}>At least 8 characters</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className={`h-3.5 w-3.5 ${hasNumberOrSymbol ? 'text-[var(--ok)]' : 'text-[var(--ink-3)]'}`} />
                    <span className={hasNumberOrSymbol ? 'text-[var(--ink)] font-medium' : ''}>Includes a number or special symbol</span>
                  </div>
                  {confirmPassword.length > 0 && (
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className={`h-3.5 w-3.5 ${passwordsMatch ? 'text-[var(--ok)]' : 'text-[var(--bad)]'}`} />
                      <span className={passwordsMatch ? 'text-[var(--ink)] font-medium' : 'text-[var(--bad)] font-medium'}>
                        {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                      </span>
                    </div>
                  )}
                </div>
              </CardContent>

              <CardFooter className="px-6 sm:px-8 pb-8 pt-3 flex flex-col gap-3 bg-transparent">
                <Button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-sm transition-all active:scale-[0.98] disabled:opacity-50 shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                  disabled={loading || !hasMinLength || !passwordsMatch}
                >
                  {loading ? (
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Updating Password...</span>
                    </div>
                  ) : (
                    'Reset Password & Sign In'
                  )}
                </Button>

                <Link
                  to="/login"
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] transition-colors pt-1"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Cancel & Back to Sign In</span>
                </Link>
              </CardFooter>
            </form>
          </Card>
        </motion.div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full py-4 text-center text-xs text-[var(--ink-2)] border-t border-[var(--line)] bg-[var(--surface)]/80 backdrop-blur-sm transition-colors">
        &copy; {new Date().getFullYear()} MTS Lab. Authorized Personnel Only. Confidential & Encrypted.
      </footer>
    </div>
  );
}
