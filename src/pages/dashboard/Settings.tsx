import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Shield,
  Lock,
  Clock,
  Monitor,
  Smartphone,
  Laptop,
  Tablet,
  Globe,
  LogOut,
  CircleCheck as CheckCircle2,
  AlertCircle,
  Key,
  ShieldAlert,
  History,
  User as UserIcon,
  BadgeCheck,
  Mail,
  Edit2,
  Phone,
  Building2,
  MapPin,
  AtSign,
  Save,
  Loader2,
  ChevronRight,
  Trash2,
  Palette,
  Sun,
  Moon,
  Calendar,
  LaptopMinimal,
  SlidersHorizontal,
  Info,
  RefreshCw,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { api } from '@/services/api';
import { formatRoleLabel, isSuperAdminRole } from '@/lib/roles';
import { useAuthStore } from '@/store/authStore';
import { useAppTheme, ThemePreference } from '@/context/ThemeContext';
import { getFestivalBadgeMeta } from '@/components/theme/festivalMeta';
import { toast } from 'sonner';
import { ImageUpload } from '@/components/ImageUpload';
import { SafeImage } from '@/components/common/SafeImage';
import { Label } from '@/components/ui/label';
import { useRealtimeSync } from '@/services/realtime';
import { cn } from '@/lib/utils';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage, paginateArray } from '@/lib/pagination';
import {
  SettingsDashboardSkeleton,
  SettingsAppearanceSkeleton,
  SettingsSessionsSkeleton,
  SettingsActivityLogsSkeleton,
  type SettingsTabSkeletonKey,
} from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';

const SETTINGS_TABS: readonly SettingsTabSkeletonKey[] = [
  'profile',
  'appearance',
  'workspace',
  'security',
  'sessions',
  'activity',
] as const;

const THEME_OPTIONS: {
  id: ThemePreference;
  label: string;
  description: string;
  icon: typeof Sun;
  swatch: string;
}[] = [
  {
    id: 'global',
    label: 'Global System Default',
    description: 'Follow the central theme configured by MTS Lab leadership.',
    icon: Globe,
    swatch: 'bg-[var(--brand-fill)]',
  },
  {
    id: 'system',
    label: 'System (Auto)',
    description: 'Automatically match your operating system Light or Dark appearance.',
    icon: LaptopMinimal,
    swatch: 'bg-[var(--raised)]',
  },
  {
    id: 'light',
    label: 'Crisp Light',
    description: 'Bright high-clarity workspace surface for daytime lab lighting.',
    icon: Sun,
    swatch: 'bg-[#FFFFFF]',
  },
  {
    id: 'dark',
    label: 'Studio Dark',
    description: 'Low-glare dark workspace surface for bench diagnostics.',
    icon: Moon,
    swatch: 'bg-[#191920]',
  },
  {
    id: 'night',
    label: 'Midnight Night',
    description: 'Deep slate night theme tuned for extended evening shifts.',
    icon: Moon,
    swatch: 'bg-[#111116]',
  },
  {
    id: 'neutral-default',
    label: 'Neutral Default',
    description: 'Balanced neutral lab surface with minimal visual contrast.',
    icon: Palette,
    swatch: 'bg-[#F3F3F6]',
  },
];

export default function Settings() {
  const { user, logout, updateUser, hasHydrated } = useAuthStore();
  const {
    userPreference,
    effectiveTheme,
    globalTheme,
    isFestivalEnforced,
    supportsAppearanceSwitch,
    showIdleSanta,
    setShowIdleSanta,
    setUserPreference,
    isThemeLoading,
    themeError,
    refreshGlobalTheme,
  } = useAppTheme();

  const [activeTab, setActiveTab] = useState<SettingsTabSkeletonKey>(() => {
    if (typeof window === 'undefined') return 'profile';
    try {
      const requested = new URLSearchParams(window.location.search).get('tab') as SettingsTabSkeletonKey | null;
      if (requested && SETTINGS_TABS.includes(requested)) {
        return requested;
      }
    } catch {}
    return 'profile';
  });

  const [activities, setActivities] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [sessionsPage, setSessionsPage] = useState(1);
  const [activitiesPage, setActivitiesPage] = useState(1);

  // Independent per-section sequence guards and loading/refreshing/error states
  const profileSeqRef = useRef(0);
  const sessionsSeqRef = useRef(0);
  const activitiesSeqRef = useRef(0);

  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsRefreshing, setSessionsRefreshing] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);

  const [activitiesLoading, setActivitiesLoading] = useState(true);
  const [activitiesRefreshing, setActivitiesRefreshing] = useState(false);
  const [activitiesError, setActivitiesError] = useState<string | null>(null);

  const [profileRefreshing, setProfileRefreshing] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  const [submitting, setSubmitting] = useState(false);

  // Profile Form synced strictly with authStore user (excluding direct email mutation)
  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    username: user?.username || '',
    phoneNumber: user?.phoneNumber || '',
    department: user?.department || '',
    address: user?.address || '',
    profileImage: user?.profileImage || '',
  });

  useEffect(() => {
    setProfileForm({
      name: user?.name || '',
      username: user?.username || '',
      phoneNumber: user?.phoneNumber || '',
      department: user?.department || '',
      address: user?.address || '',
      profileImage: user?.profileImage || '',
    });
  }, [
    user?.name,
    user?.username,
    user?.phoneNumber,
    user?.department,
    user?.address,
    user?.profileImage,
  ]);

  // Password change state
  const [passForm, setPassForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
    code: '',
  });
  const [pwdStep, setPwdStep] = useState<'INPUT' | 'OTP'>('INPUT');
  const [pwdTicket, setPwdTicket] = useState('');
  const [pwdEmailMasked, setPwdEmailMasked] = useState('');
  const [pwdLoading, setPwdLoading] = useState(false);

  // Super Admin Email Change state
  const [emailChangeStep, setEmailChangeStep] = useState<
    'IDLE' | 'STEP1_OTP' | 'STEP2_NEW_EMAIL' | 'STEP3_CONFIRM_OTP'
  >('IDLE');
  const [emailChangeCurrentPass, setEmailChangeCurrentPass] = useState('');
  const [emailChangeCurrentOtp, setEmailChangeCurrentOtp] = useState('');
  const [emailChangeNewEmail, setEmailChangeNewEmail] = useState('');
  const [emailChangeNewOtp, setEmailChangeNewOtp] = useState('');
  const [emailChangeCurrentTicket, setEmailChangeCurrentTicket] = useState('');
  const [emailChangeNewTicket, setEmailChangeNewTicket] = useState('');
  const [emailChangeLoading, setEmailChangeLoading] = useState(false);

  const fetchProfile = useCallback(async ({ background = false }: { background?: boolean } = {}) => {
    const seq = ++profileSeqRef.current;
    if (background) {
      setProfileRefreshing(true);
    }
    try {
      const res: any = await api.get('/auth/me');
      if (seq !== profileSeqRef.current) return;
      if (res?.user && typeof res.user === 'object' && !isEditingRef.current) {
        updateUser(res.user);
      }
      setProfileError(null);
    } catch (err: any) {
      if (seq !== profileSeqRef.current) return;
      setProfileError(err?.message || 'Unable to verify your profile details.');
    } finally {
      if (seq === profileSeqRef.current) {
        setProfileRefreshing(false);
      }
    }
  }, [updateUser]);

  const fetchSessions = useCallback(async ({ background = false }: { background?: boolean } = {}) => {
    const seq = ++sessionsSeqRef.current;
    if (background) {
      setSessionsRefreshing(true);
    } else {
      setSessionsLoading(true);
    }
    try {
      const sessData = await api.get('/auth/sessions');
      if (seq !== sessionsSeqRef.current) return;
      setSessions(Array.isArray(sessData) ? sessData : []);
      setSessionsError(null);
    } catch (err: any) {
      if (seq !== sessionsSeqRef.current) return;
      setSessionsError(err?.message || 'Unable to load active device sessions.');
    } finally {
      if (seq === sessionsSeqRef.current) {
        setSessionsLoading(false);
        setSessionsRefreshing(false);
      }
    }
  }, []);

  const fetchActivities = useCallback(async ({ background = false }: { background?: boolean } = {}) => {
    const seq = ++activitiesSeqRef.current;
    if (background) {
      setActivitiesRefreshing(true);
    } else {
      setActivitiesLoading(true);
    }
    try {
      const actData = await api.get('/auth/activity');
      if (seq !== activitiesSeqRef.current) return;
      setActivities(Array.isArray(actData) ? actData : []);
      setActivitiesError(null);
    } catch (err: any) {
      if (seq !== activitiesSeqRef.current) return;
      setActivitiesError(err?.message || 'Unable to load authentication activity logs.');
    } finally {
      if (seq === activitiesSeqRef.current) {
        setActivitiesLoading(false);
        setActivitiesRefreshing(false);
      }
    }
  }, []);

  const fetchData = useCallback(async ({ background = false }: { background?: boolean } = {}) => {
    await Promise.allSettled([
      fetchProfile({ background: true }),
      fetchSessions({ background }),
      fetchActivities({ background }),
    ]);
  }, [fetchProfile, fetchSessions, fetchActivities]);

  useEffect(() => {
    if (!hasHydrated || !user) return;
    fetchData({ background: false });
  }, [hasHydrated, user?.id, fetchData]);

  useEffect(() => {
    setSessionsPage((prev) => clampPage(prev, sessions.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [sessions.length]);

  useEffect(() => {
    setActivitiesPage((prev) => clampPage(prev, activities.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [activities.length]);

  const paginatedSessions = useMemo(
    () => paginateArray(sessions, sessionsPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [sessions, sessionsPage]
  );

  const paginatedActivities = useMemo(
    () => paginateArray(activities, activitiesPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [activities, activitiesPage]
  );

  // Multi-device real-time sync keeps existing rows visible while refreshing quietly
  useRealtimeSync(['session', 'user'], () => {
    fetchData({ background: true });
  });

  const handleCancelEdit = () => {
    setProfileForm({
      name: user?.name || '',
      username: user?.username || '',
      phoneNumber: user?.phoneNumber || '',
      department: user?.department || '',
      address: user?.address || '',
      profileImage: user?.profileImage || '',
    });
    setIsEditing(false);
  };

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileForm.name.trim()) {
      return toast.error('Full name cannot be empty');
    }

    setSubmitting(true);
    try {
      const res: any = await api.patch('/auth/profile', {
        name: profileForm.name.trim(),
        username: profileForm.username.trim(),
        phoneNumber: profileForm.phoneNumber.trim(),
        department: profileForm.department.trim(),
        address: profileForm.address.trim(),
        profileImage: profileForm.profileImage,
      });
      const updatedUser = res?.user || res;
      if (updatedUser && typeof updatedUser === 'object') {
        updateUser(updatedUser);
      }
      toast.success(res?.message || 'Profile updated successfully');
      setIsEditing(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update profile');
    } finally {
      setSubmitting(false);
    }
  };

  // Step 1: Request Password Change OTP
  const handleRequestPasswordOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passForm.newPassword !== passForm.confirmPassword) {
      return toast.error('New passwords do not match');
    }
    if (passForm.newPassword.length < 8) {
      return toast.error('Password must be at least 8 characters long');
    }

    setPwdLoading(true);
    try {
      const res: any = await api.post('/auth/password-change/request', {
        currentPassword: passForm.currentPassword,
        newPassword: passForm.newPassword,
      });
      setPwdTicket(res.pwdTicket);
      setPwdEmailMasked(res.emailMasked || user?.email || '');
      setPwdStep('OTP');
      toast.success('Verification code dispatched to your registered email.');
    } catch (err: any) {
      toast.error(err.message || 'Failed to initiate password change');
    } finally {
      setPwdLoading(false);
    }
  };

  // Step 2: Confirm Password Change OTP
  const handleConfirmPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passForm.code || passForm.code.trim().length !== 6) {
      return toast.error('Please enter the 6-digit verification code');
    }

    setPwdLoading(true);
    try {
      await api.post('/auth/password-change/confirm', {
        pwdTicket,
        code: passForm.code.trim(),
      });
      toast.success('Password updated successfully! Logging out for security...');
      setTimeout(() => {
        logout();
      }, 1500);
    } catch (err: any) {
      toast.error(err.message || 'Invalid or expired verification code');
    } finally {
      setPwdLoading(false);
    }
  };

  // Super Admin Email Change: Step 1 Request
  const handleEmailChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailChangeCurrentPass) {
      return toast.error('Current password is required');
    }

    setEmailChangeLoading(true);
    try {
      const res: any = await api.post('/admin/change-email/request', {
        currentPassword: emailChangeCurrentPass,
      });
      setEmailChangeCurrentTicket(res.currentTicket);
      setEmailChangeStep('STEP1_OTP');
      toast.success(`Step 1: Verification code sent to ${res.emailMasked || user?.email}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to verify current password');
    } finally {
      setEmailChangeLoading(false);
    }
  };

  // Super Admin Email Change: Step 2 Verify Current OTP & Send Code to New Email
  const handleEmailChangeVerifyCurrent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailChangeCurrentOtp || emailChangeCurrentOtp.trim().length !== 6) {
      return toast.error('Please enter the 6-digit code sent to your current email');
    }
    if (!emailChangeNewEmail || !emailChangeNewEmail.includes('@')) {
      return toast.error('Please enter a valid new email address');
    }

    setEmailChangeLoading(true);
    try {
      const res: any = await api.post('/admin/change-email/verify-current', {
        currentTicket: emailChangeCurrentTicket,
        code: emailChangeCurrentOtp.trim(),
        newEmail: emailChangeNewEmail.trim(),
      });
      setEmailChangeNewTicket(res.newEmailTicket);
      setEmailChangeStep('STEP3_CONFIRM_OTP');
      toast.success(`Step 2: Verification code sent to ${res.newEmail}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to verify current email code');
    } finally {
      setEmailChangeLoading(false);
    }
  };

  // Super Admin Email Change: Step 3 Confirm New Email OTP & Finalize
  const handleEmailChangeConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailChangeNewOtp || emailChangeNewOtp.trim().length !== 6) {
      return toast.error('Please enter the 6-digit code sent to the new email');
    }

    setEmailChangeLoading(true);
    try {
      const res: any = await api.post('/admin/change-email/confirm', {
        newEmailTicket: emailChangeNewTicket,
        code: emailChangeNewOtp.trim(),
      });
      toast.success(res.message || 'Super Admin email changed successfully! Logging out...');
      setTimeout(() => {
        logout();
      }, 2000);
    } catch (err: any) {
      toast.error(err.message || 'Failed to confirm new email code');
    } finally {
      setEmailChangeLoading(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await api.delete(`/auth/sessions/${sessionId}`);
      toast.success('Session terminated successfully');
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } catch (err: any) {
      toast.error(err.message || 'Failed to terminate session');
    }
  };

  const handleRevokeOtherSessions = async () => {
    try {
      await api.delete('/auth/sessions-revoke-other');
      toast.success('All other sessions terminated successfully');
      fetchSessions({ background: true });
    } catch (err: any) {
      toast.error(err.message || 'Failed to terminate other sessions');
    }
  };

  const handleLogoutAll = async () => {
    try {
      await api.post('/auth/logout-all', {});
      toast.success('Successfully logged out from all devices');
      logout();
    } catch (err: any) {
      toast.error(err.message || 'Failed to logout from all devices');
    }
  };

  if (!hasHydrated) {
    return <SettingsDashboardSkeleton activeTab={activeTab} isSuperAdmin={false} />;
  }

  if (!user) {
    return (
      <div className="w-full max-w-4xl mx-auto py-8">
        <ErrorState
          title="Account profile unavailable"
          message={profileError || 'We could not load your active session profile. Retry or sign in again.'}
          onRetry={() => fetchProfile()}
          isRetrying={profileRefreshing}
        />
      </div>
    );
  }

  const isSuperAdmin = isSuperAdminRole(user?.role);

  return (
    <div className="w-full max-w-6xl 2xl:max-w-[1440px] min-[1920px]:max-w-[1520px] mx-auto space-y-6 pb-20 min-w-0 overflow-x-clip">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Account &amp; Workspace Settings
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
            Manage your profile identity, display appearance, security credentials, and active terminals.
          </p>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as SettingsTabSkeletonKey)}
        className="space-y-6 min-w-0"
      >
        <TabsList className="bg-slate-100/90 dark:bg-slate-800/80 p-1.5 rounded-xl h-auto flex flex-wrap gap-1 border border-slate-200/70 dark:border-slate-700/70 w-full sm:w-fit">
          <TabsTrigger
            value="profile"
            className="min-h-[44px] sm:min-h-[38px] rounded-lg py-2 px-3.5 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-slate-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs transition-all cursor-pointer"
          >
            <UserIcon className="h-4 w-4 mr-1.5 shrink-0" /> Identity
          </TabsTrigger>
          <TabsTrigger
            value="appearance"
            className="min-h-[44px] sm:min-h-[38px] rounded-lg py-2 px-3.5 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-slate-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs transition-all cursor-pointer"
          >
            <Palette className="h-4 w-4 mr-1.5 shrink-0" /> Display &amp; Theme
          </TabsTrigger>
          <TabsTrigger
            value="workspace"
            className="min-h-[44px] sm:min-h-[38px] rounded-lg py-2 px-3.5 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-slate-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs transition-all cursor-pointer"
          >
            <SlidersHorizontal className="h-4 w-4 mr-1.5 shrink-0" /> Shop &amp; Locale
          </TabsTrigger>
          <TabsTrigger
            value="security"
            className="min-h-[44px] sm:min-h-[38px] rounded-lg py-2 px-3.5 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-slate-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs transition-all cursor-pointer"
          >
            <Lock className="h-4 w-4 mr-1.5 shrink-0" /> Security
          </TabsTrigger>
          <TabsTrigger
            value="sessions"
            className="min-h-[44px] sm:min-h-[38px] rounded-lg py-2 px-3.5 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-slate-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs transition-all cursor-pointer"
          >
            <Monitor className="h-4 w-4 mr-1.5 shrink-0" /> Sessions
          </TabsTrigger>
          <TabsTrigger
            value="activity"
            className="min-h-[44px] sm:min-h-[38px] rounded-lg py-2 px-3.5 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-slate-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs transition-all cursor-pointer"
          >
            <History className="h-4 w-4 mr-1.5 shrink-0" /> Logs
          </TabsTrigger>
        </TabsList>

        {/* 1. Identity & Profile */}
        <TabsContent value="profile" className="space-y-6">
          <Card className="mts-surface-card rounded-2xl border border-[var(--line)] shadow-[var(--shadow)] overflow-hidden bg-[var(--surface)]">
            <div className="h-28 sm:h-32 bg-[var(--raised)] border-b border-[var(--line)] relative">
              <SafeImage
                src={user?.profileImage}
                optimize={{ width: 800 }}
                className="w-full h-full object-cover opacity-15"
                alt=""
                fallback={null}
              />
              <div className="absolute -bottom-10 left-5 sm:left-8">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-[var(--surface)] p-1 shadow-[var(--shadow)] border border-[var(--line)]">
                  <div className="w-full h-full rounded-xl bg-[var(--raised)] flex items-center justify-center text-[var(--ink-2)] overflow-hidden">
                    <SafeImage
                      src={user?.profileImage}
                      optimize={{ width: 240 }}
                      className="w-full h-full object-cover"
                      alt={user?.name || 'Profile'}
                      fallback={<UserIcon className="h-9 w-9" />}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-14 pb-5 px-5 sm:px-8">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="min-w-0">
                  <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight truncate">
                    {user?.name || 'Team Member'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    <Badge className="bg-indigo-600 text-white font-semibold px-3 py-0.5 rounded-full text-[11px] tracking-wide">
                      {formatRoleLabel(user?.role)}
                    </Badge>
                    <span className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1 text-xs">
                      <MapPin className="h-3.5 w-3.5 shrink-0" /> {user?.address || 'Location Not Set'}
                    </span>
                  </div>
                </div>

                {!isEditing ? (
                  <Button
                    onClick={() => setIsEditing(true)}
                    className="rounded-xl h-10 px-5 font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    <Edit2 className="h-4 w-4 mr-2" /> Update Profile
                  </Button>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleCancelEdit}
                      className="rounded-xl h-10 px-4 font-semibold border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      onClick={handleProfileUpdate}
                      disabled={submitting}
                      className="rounded-xl h-10 px-5 font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <Save className="h-4 w-4 mr-2" /> Save Changes
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </div>
            </div>

            <CardContent className="px-5 sm:px-8 pb-8 pt-2">
              {isEditing ? (
                <form onSubmit={handleProfileUpdate} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                          Full Name
                        </Label>
                        <Input
                          className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          value={profileForm.name}
                          onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                          System Username
                        </Label>
                        <Input
                          className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          value={profileForm.username}
                          onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                          Registered Email (Verified)
                        </Label>
                        <Input
                          type="email"
                          readOnly
                          disabled
                          className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed"
                          value={user?.email || ''}
                        />
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Email changes require verification under the Security tab or Super Admin approval.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                          Phone Number
                        </Label>
                        <Input
                          className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          placeholder="e.g. 98XXXXXXXX"
                          value={profileForm.phoneNumber}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, phoneNumber: e.target.value })
                          }
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                          Department
                        </Label>
                        <Input
                          className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          value={profileForm.department}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, department: e.target.value })
                          }
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                          Address
                        </Label>
                        <Input
                          className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          value={profileForm.address}
                          onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                      Profile Photo
                    </Label>
                    <ImageUpload
                      value={profileForm.profileImage}
                      onChange={(url) => setProfileForm({ ...profileForm, profileImage: url })}
                      onRemove={() => setProfileForm({ ...profileForm, profileImage: '' })}
                    />
                  </div>
                </form>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 flex items-start gap-3.5 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-white dark:bg-slate-700 border border-slate-200/60 dark:border-slate-600 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                      <Mail className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">
                        Electronic Mail
                      </p>
                      <p className="font-semibold text-sm text-slate-900 dark:text-white break-all">
                        {user?.email}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 flex items-start gap-3.5 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-white dark:bg-slate-700 border border-slate-200/60 dark:border-slate-600 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                      <Phone className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">
                        Phone Number
                      </p>
                      <p className="font-semibold text-sm text-slate-900 dark:text-white">
                        {user?.phoneNumber || 'Unlinked'}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 flex items-start gap-3.5 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-white dark:bg-slate-700 border border-slate-200/60 dark:border-slate-600 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                      <AtSign className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">
                        System Handle
                      </p>
                      <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        @{user?.username || user?.name?.toLowerCase().replace(/\s+/g, '') || 'staff'}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 flex items-start gap-3.5 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-white dark:bg-slate-700 border border-slate-200/60 dark:border-slate-600 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">
                        Department
                      </p>
                      <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {user?.department || 'Operations'}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 flex items-start gap-3.5 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-white dark:bg-slate-700 border border-slate-200/60 dark:border-slate-600 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                      <BadgeCheck className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">
                        Personnel ID
                      </p>
                      <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {user?.id}
                      </p>
                    </div>
                  </div>

                  <div className="bg-indigo-600 dark:bg-indigo-700 p-5 rounded-xl text-white flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <Shield className="h-6 w-6 opacity-85" />
                      <Badge className="bg-white/15 text-white border-none text-[10px]">
                        VERIFIED ROLE
                      </Badge>
                    </div>
                    <div className="mt-3">
                      <h4 className="text-base font-bold tracking-tight">Access Clearance</h4>
                      <p className="text-indigo-100/90 text-xs font-medium mt-0.5">
                        Authorized for {formatRoleLabel(user?.role)} operations
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. Display & Theme Preferences */}
        <TabsContent value="appearance" className="space-y-6">
          {isThemeLoading ? (
            <SettingsAppearanceSkeleton />
          ) : themeError ? (
            <ErrorState
              compact
              title="Unable to load theme configuration"
              message={themeError}
              onRetry={() => refreshGlobalTheme()}
            />
          ) : (
            <Card className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900">
              <CardHeader className="p-5 sm:p-6 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                      Display &amp; Color Theme
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      Personal preference applies immediately across all dashboard pages and persists across logins.
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="text-xs font-semibold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                    Active: {effectiveTheme.replace(/-/g, ' ').toUpperCase()}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-5 sm:p-6 pt-3 space-y-5">
                {isFestivalEnforced && (() => {
                  const festivalMeta = getFestivalBadgeMeta(globalTheme.activeFestival);
                  const FestivalIcon = festivalMeta.icon;
                  return (
                    <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs sm:text-sm flex items-start gap-3">
                      <FestivalIcon className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      <div>
                        <p className="font-semibold">
                          Global Festival Mode Active ({festivalMeta.label.toUpperCase()})
                        </p>
                        <p className="text-xs text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                          {globalTheme.festivalGreeting}.{' '}
                          {supportsAppearanceSwitch
                            ? 'You can switch between Light, Dark, and System appearance below while keeping the seasonal theme active.'
                            : 'Your saved personal theme preference will resume automatically once the scheduled festival theme ends.'}
                        </p>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {THEME_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const isSelected = userPreference === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setUserPreference(option.id)}
                        className={cn(
                          'text-left p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3 min-h-[116px]',
                          isSelected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-subtle)] ring-1 ring-[var(--accent-primary)]'
                            : 'border-[var(--border-default)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] hover:border-[var(--accent-border)]'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-2 rounded-lg bg-[var(--surface-primary)] border border-[var(--border-default)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] shrink-0">
                              <Icon className="h-4 w-4" />
                            </div>
                            <span className="font-semibold text-sm text-[var(--text-primary)] truncate">
                              {option.label}
                            </span>
                          </div>
                          <span
                            className={`w-6 h-6 rounded-full ${option.swatch} border border-[var(--line-strong)] shrink-0`}
                          />
                        </div>
                        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {effectiveTheme === 'christmas' && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Show idle Santa animation
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                        Personal preference only. Launches a full-screen Christmas flyby after 3 minutes of inactivity without changing the global theme.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] cursor-pointer select-none shrink-0">
                      <input
                        type="checkbox"
                        checked={showIdleSanta}
                        onChange={(e) => setShowIdleSanta(e.target.checked)}
                        aria-label="Show idle Santa animation"
                        className="w-4 h-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                      />
                      <span className="text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap">
                        {showIdleSanta ? 'Enabled' : 'Disabled'}
                      </span>
                    </label>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* 3. Shop & Locale Information (Honest Read-Only Lab Context) */}
        <TabsContent value="workspace" className="space-y-6">
          <Card className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900">
            <CardHeader className="p-5 sm:p-6 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                    Workshop &amp; Regional Defaults
                  </CardTitle>
                  <CardDescription className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                    System-wide operational standards enforced across all MTS Lab stations.
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="text-xs font-semibold">
                  Read-Only System Config
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="p-5 sm:p-6 pt-3 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Service Lab Identity
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                    Mobile Technology Station — Kathmandu Central Lab
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Billing Currency
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                    Nepalese Rupee — NPR (Rs.)
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Operational Timezone
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                    Nepal Standard Time — Asia/Kathmandu (UTC+05:45)
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Intake &amp; Logistics Channels
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                    Walk-In Desk &amp; Nationwide Courier Dispatch
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
                <Info className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <span>
                  Currency formatting, repair ticket prefixes, and NPT daily attendance cutoffs are centrally locked so reporting remains consistent across branches and shifts.
                </span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. Security & Password Change */}
        <TabsContent value="security" className="space-y-6">
          <Card className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden bg-white dark:bg-slate-900">
            <CardHeader className="p-5 sm:p-6 pb-3">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 bg-slate-900 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-center text-indigo-400 shrink-0">
                  <Key className="h-6 w-6" />
                </div>
                <div>
                  <CardTitle className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                    Password &amp; 2FA Verification
                  </CardTitle>
                  <CardDescription className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    Password updates require your current password and a 6-digit email verification code.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-5 sm:p-6 pt-3">
              {pwdStep === 'INPUT' ? (
                <form onSubmit={handleRequestPasswordOtp} className="max-w-md space-y-4">
                  <div className="space-y-1.5">
                    <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                      Current Password
                    </Label>
                    <Input
                      type="password"
                      placeholder="Enter existing password"
                      className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-900 dark:text-white"
                      value={passForm.currentPassword}
                      onChange={(e) =>
                        setPassForm({ ...passForm, currentPassword: e.target.value })
                      }
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                      New Password
                    </Label>
                    <Input
                      type="password"
                      placeholder="Minimum 8 characters"
                      className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-900 dark:text-white"
                      value={passForm.newPassword}
                      onChange={(e) => setPassForm({ ...passForm, newPassword: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                      Confirm New Password
                    </Label>
                    <Input
                      type="password"
                      placeholder="Re-enter new password"
                      className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-900 dark:text-white"
                      value={passForm.confirmPassword}
                      onChange={(e) =>
                        setPassForm({ ...passForm, confirmPassword: e.target.value })
                      }
                      required
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={pwdLoading}
                    className="h-11 w-full sm:w-auto px-6 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-sm cursor-pointer"
                  >
                    {pwdLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : (
                      <Shield className="h-4 w-4 mr-2" />
                    )}
                    Send Verification Code
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleConfirmPasswordChange} className="max-w-md space-y-4">
                  <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200 text-xs font-medium">
                    A 6-digit verification code was sent to <b>{pwdEmailMasked}</b>. Enter it below to finalize your password change.
                  </div>

                  <div className="space-y-1.5">
                    <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                      6-Digit Email Code
                    </Label>
                    <Input
                      type="text"
                      maxLength={6}
                      placeholder="000000"
                      className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-center text-xl tracking-widest text-slate-900 dark:text-white"
                      value={passForm.code}
                      onChange={(e) =>
                        setPassForm({ ...passForm, code: e.target.value.replace(/\D/g, '') })
                      }
                      required
                      autoFocus
                    />
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="submit"
                      disabled={pwdLoading || passForm.code.length !== 6}
                      className="h-11 flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 font-semibold text-sm text-white cursor-pointer"
                    >
                      {pwdLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 mr-2" />
                      )}
                      Confirm Password Change
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setPwdStep('INPUT')}
                      className="h-11 rounded-xl font-semibold px-4 border-slate-200 dark:border-slate-700"
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Super Admin Email Change Section (Exclusive to SUPER_ADMIN) */}
          {isSuperAdmin && (
            <Card className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden bg-white dark:bg-slate-900">
              <CardHeader className="p-5 sm:p-6 pb-3">
                <div className="flex items-center gap-4">
                  <div className="h-12 w-12 bg-slate-900 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-center text-amber-400 shrink-0">
                    <Mail className="h-6 w-6" />
                  </div>
                  <div>
                    <CardTitle className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                      Primary Super Admin Email
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Current Primary:{' '}
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {user?.email}
                      </span>
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-5 sm:p-6 pt-3">
                {emailChangeStep === 'IDLE' && (
                  <form onSubmit={handleEmailChangeRequest} className="max-w-md space-y-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                      Changing the primary Super Admin email requires two-step OTP verification on both your current and new email addresses.
                    </p>
                    <div className="space-y-1.5">
                      <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                        Verify Super Admin Password
                      </Label>
                      <Input
                        type="password"
                        placeholder="Current password"
                        className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-900 dark:text-white"
                        value={emailChangeCurrentPass}
                        onChange={(e) => setEmailChangeCurrentPass(e.target.value)}
                        required
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={emailChangeLoading || !emailChangeCurrentPass}
                      className="h-11 w-full sm:w-auto px-6 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-sm cursor-pointer"
                    >
                      {emailChangeLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : (
                        <Shield className="h-4 w-4 mr-2" />
                      )}
                      Begin Step 1 (Verify Current Email)
                    </Button>
                  </form>
                )}

                {emailChangeStep === 'STEP1_OTP' && (
                  <form onSubmit={handleEmailChangeVerifyCurrent} className="max-w-md space-y-4">
                    <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-medium">
                      Step 1 of 2: Enter the 6-digit code sent to <b>{user?.email}</b> and specify the new email address.
                    </div>

                    <div className="space-y-1.5">
                      <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                        Current Email Code
                      </Label>
                      <Input
                        type="text"
                        maxLength={6}
                        placeholder="000000"
                        className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-center text-xl tracking-widest text-slate-900 dark:text-white"
                        value={emailChangeCurrentOtp}
                        onChange={(e) =>
                          setEmailChangeCurrentOtp(e.target.value.replace(/\D/g, ''))
                        }
                        required
                        autoFocus
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                        New Super Admin Email Address
                      </Label>
                      <Input
                        type="email"
                        placeholder="e.g. newadmin@mtslab.com"
                        className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-sm text-slate-900 dark:text-white"
                        value={emailChangeNewEmail}
                        onChange={(e) => setEmailChangeNewEmail(e.target.value)}
                        required
                      />
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <Button
                        type="submit"
                        disabled={
                          emailChangeLoading ||
                          emailChangeCurrentOtp.length !== 6 ||
                          !emailChangeNewEmail
                        }
                        className="h-11 flex-1 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-sm cursor-pointer"
                      >
                        {emailChangeLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-2" />
                        ) : (
                          <ChevronRight className="h-4 w-4 mr-2" />
                        )}
                        Continue to Step 2
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setEmailChangeStep('IDLE')}
                        className="h-11 rounded-xl font-semibold px-4 border-slate-200 dark:border-slate-700"
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}

                {emailChangeStep === 'STEP3_CONFIRM_OTP' && (
                  <form onSubmit={handleEmailChangeConfirm} className="max-w-md space-y-4">
                    <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-medium">
                      Step 2 of 2: Enter the 6-digit confirmation code sent to <b>{emailChangeNewEmail}</b>.
                    </div>

                    <div className="space-y-1.5">
                      <Label className="font-bold text-xs text-slate-600 dark:text-slate-300">
                        New Email Confirmation Code
                      </Label>
                      <Input
                        type="text"
                        maxLength={6}
                        placeholder="000000"
                        className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-center text-xl tracking-widest text-slate-900 dark:text-white"
                        value={emailChangeNewOtp}
                        onChange={(e) => setEmailChangeNewOtp(e.target.value.replace(/\D/g, ''))}
                        required
                        autoFocus
                      />
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <Button
                        type="submit"
                        disabled={emailChangeLoading || emailChangeNewOtp.length !== 6}
                        className="h-11 flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm cursor-pointer"
                      >
                        {emailChangeLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-2" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 mr-2" />
                        )}
                        Finalize Email Change
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setEmailChangeStep('IDLE')}
                        className="h-11 rounded-xl font-semibold px-4 border-slate-200 dark:border-slate-700"
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>
          )}

          <Card className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 p-5 sm:p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 max-w-xl">
                <div className="p-2.5 bg-rose-600 rounded-xl text-white shrink-0">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    Terminate All Active Sessions
                  </h3>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                    Suspect unauthorized account usage? Sign out immediately across all terminals and browsers linked to your account.
                  </p>
                </div>
              </div>
              <Button
                variant="destructive"
                className="rounded-xl font-semibold h-11 px-5 text-sm cursor-pointer shrink-0"
                onClick={handleLogoutAll}
              >
                <LogOut className="h-4 w-4 mr-2" />
                Sign Out All Devices
              </Button>
            </div>
          </Card>
        </TabsContent>

        {/* 5. Active Sessions */}
        <TabsContent value="sessions" className="space-y-6">
          <Card className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden bg-white dark:bg-slate-900">
            <CardHeader className="p-5 sm:p-6 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  Active Device Sessions
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Terminals currently signed in with your MTS Lab account.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fetchSessions({ background: sessions.length > 0 })}
                  disabled={sessionsLoading || sessionsRefreshing}
                  className="min-h-[40px] sm:min-h-[34px] rounded-xl font-semibold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5 mr-1.5', sessionsRefreshing && 'animate-spin')} />
                  Refresh
                </Button>
                {sessions.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRevokeOtherSessions}
                    className="min-h-[40px] sm:min-h-[34px] rounded-xl font-semibold border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    Revoke Other Devices
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="px-5 sm:px-6 pb-6 space-y-3">
              {sessionsLoading && sessions.length === 0 ? (
                <SettingsSessionsSkeleton rows={4} />
              ) : sessionsError && sessions.length === 0 ? (
                <ErrorState
                  compact
                  title="Unable to load active sessions"
                  message={sessionsError}
                  onRetry={() => fetchSessions({ background: false })}
                  isRetrying={sessionsLoading}
                />
              ) : sessions.length === 0 ? (
                <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                  <Monitor className="h-8 w-8 mx-auto text-slate-400 mb-2" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    No active session records found
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Your current session will appear here after authentication sync completes.
                  </p>
                </div>
              ) : (
                <>
                  {sessionsError && (
                    <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
                      <span>Latest session refresh failed: {sessionsError}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fetchSessions({ background: true })}
                        className="h-7 rounded-lg text-xs border-amber-300 dark:border-amber-700"
                      >
                        Retry
                      </Button>
                    </div>
                  )}

                  {paginatedSessions.data.map((sess) => (
                    <div
                      key={sess.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 gap-3"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 bg-white dark:bg-slate-700 rounded-xl flex items-center justify-center border border-slate-200/70 dark:border-slate-600 shrink-0">
                          {sess.deviceType === 'SMARTPHONE' || sess.userAgent?.includes('Mobile') ? (
                            <Smartphone className="h-5 w-5 text-indigo-500" />
                          ) : sess.deviceType === 'TABLET' ? (
                            <Tablet className="h-5 w-5 text-indigo-500" />
                          ) : sess.deviceType === 'LAPTOP' ? (
                            <Laptop className="h-5 w-5 text-indigo-500" />
                          ) : (
                            <Monitor className="h-5 w-5 text-slate-500 dark:text-slate-300" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-slate-900 dark:text-white text-sm sm:text-base truncate">
                              {sess.deviceName ||
                                (sess.browser ? `${sess.browser} on ${sess.os}` : 'Work Terminal')}
                            </p>
                            {sess.isCurrent && (
                              <Badge className="bg-emerald-600 text-white border-none font-bold text-[10px] px-2.5 py-0.5 rounded-full">
                                THIS DEVICE
                              </Badge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {sess.deviceType && (
                              <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded uppercase">
                                {sess.deviceType}
                              </span>
                            )}
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" /> {sess.ipAddress || 'Internal Network'}
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />{' '}
                              {new Date(sess.lastActiveAt || sess.createdAt).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>

                      {!sess.isCurrent && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRevokeSession(sess.id)}
                          className="min-h-[40px] sm:min-h-[34px] rounded-lg text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 self-end sm:self-center font-semibold text-xs cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-4 w-4 mr-1.5" /> End Session
                        </Button>
                      )}
                    </div>
                  ))}
                  <Pagination
                    currentPage={sessionsPage}
                    totalItems={sessions.length}
                    pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                    onPageChange={setSessionsPage}
                    itemLabel="session"
                    itemsLabel="sessions"
                    hideNavigationOnSinglePage
                    className="pt-2"
                  />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 6. Authentication Logs */}
        <TabsContent value="activity">
          <Card className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden bg-white dark:bg-slate-900 min-w-0">
            <CardHeader className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  Authentication Activity Logs
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Chronological sign-in attempts and device verification records.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fetchActivities({ background: activities.length > 0 })}
                disabled={activitiesLoading || activitiesRefreshing}
                className="min-h-[40px] sm:min-h-[34px] rounded-xl font-semibold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto cursor-pointer"
              >
                <RefreshCw className={cn('h-3.5 w-3.5 mr-1.5', activitiesRefreshing && 'animate-spin')} />
                Refresh
              </Button>
            </CardHeader>

            {activitiesLoading && activities.length === 0 ? (
              <SettingsActivityLogsSkeleton rows={5} />
            ) : activitiesError && activities.length === 0 ? (
              <div className="px-5 sm:px-6 pb-6">
                <ErrorState
                  compact
                  title="Unable to load authentication logs"
                  message={activitiesError}
                  onRetry={() => fetchActivities({ background: false })}
                  isRetrying={activitiesLoading}
                />
              </div>
            ) : activities.length === 0 ? (
              <div className="px-5 sm:px-6 pb-8">
                <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                  <History className="h-8 w-8 mx-auto text-slate-400 mb-2" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    No login activity recorded yet
                  </p>
                </div>
              </div>
            ) : (
              <>
                {activitiesError && (
                  <div className="mx-5 sm:mx-6 mb-3 p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
                    <span>Latest activity sync failed: {activitiesError}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fetchActivities({ background: true })}
                      className="h-7 rounded-lg text-xs border-amber-300 dark:border-amber-700"
                    >
                      Retry
                    </Button>
                  </div>
                )}

                {/* Mobile Stacked Cards (< md) — eliminates horizontal scroll on 360px-430px screens */}
                <div className="md:hidden px-4 sm:px-6 pb-5 space-y-2.5">
                  {paginatedActivities.data.map((act) => (
                    <div
                      key={act.id}
                      className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white text-xs">
                            {new Date(act.createdAt).toLocaleDateString()}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {new Date(act.createdAt).toLocaleTimeString()}
                          </p>
                        </div>
                        {act.status === 'SUCCESS' ? (
                          <div className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-full font-semibold text-[11px] shrink-0">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-2 py-0.5 rounded-full font-semibold text-[11px] shrink-0">
                            <AlertCircle className="h-3.5 w-3.5" /> Denied
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {act.deviceName ||
                              (act.browser ? `${act.browser} on ${act.os}` : 'Device')}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {act.deviceType || 'DESKTOP'}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 shrink-0">
                          {act.ipAddress || 'LOCAL'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tablet & Desktop Table (>= md) */}
                <div className="hidden md:block">
                  <div className="mts-table-scroll">
                    <table className="w-full min-w-[600px] md:min-w-0 text-left">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-y border-slate-200/70 dark:border-slate-800">
                          <th className="px-4 sm:px-6 py-3.5 font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Timestamp
                          </th>
                          <th className="px-4 sm:px-6 py-3.5 font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Status
                          </th>
                          <th className="px-4 sm:px-6 py-3.5 font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Device / Terminal
                          </th>
                          <th className="px-4 sm:px-6 py-3.5 font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            IP Address
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paginatedActivities.data.map((act) => (
                          <tr
                            key={act.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="px-4 sm:px-6 py-3.5">
                              <div className="flex flex-col">
                                <span className="font-semibold text-slate-900 dark:text-white text-xs sm:text-sm">
                                  {new Date(act.createdAt).toLocaleDateString()}
                                </span>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {new Date(act.createdAt).toLocaleTimeString()}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 sm:px-6 py-3.5">
                              {act.status === 'SUCCESS' ? (
                                <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold text-xs">
                                  <CheckCircle2 className="h-4 w-4" /> Verified
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400 font-semibold text-xs">
                                  <AlertCircle className="h-4 w-4" /> Denied
                                </div>
                              )}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5">
                              <div className="flex flex-col">
                                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                  {act.deviceName ||
                                    (act.browser ? `${act.browser} on ${act.os}` : 'Device')}
                                </span>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {act.deviceType || 'DESKTOP'}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 sm:px-6 py-3.5">
                              <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700">
                                {act.ipAddress || 'LOCAL'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 dark:border-slate-800">
                  <Pagination
                    currentPage={activitiesPage}
                    totalItems={activities.length}
                    pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                    onPageChange={setActivitiesPage}
                    itemLabel="log entry"
                    itemsLabel="log entries"
                    hideNavigationOnSinglePage
                  />
                </div>
              </>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
