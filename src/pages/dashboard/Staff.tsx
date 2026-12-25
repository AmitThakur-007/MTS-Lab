import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Users, 
  UserPlus, 
  MoreVertical, 
  Shield, 
  Mail, 
  Calendar,
  Loader2, 
  Trash2, 
  Edit3, 
  UserCheck, 
  UserX, 
  Search, 
  Phone, 
  MapPin, 
  Building2, 
  KeyRound, 
  Filter, 
  AtSign,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  ShieldAlert,
  LayoutGrid,
  List,
  RefreshCw,
  X,
  Lock,
  UserCheck2,
  Wrench,
  Fingerprint,
  Power,
  AlertCircle,
  ArrowLeft,
  Briefcase
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { SafeImage } from '@/components/common/SafeImage';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from '@/components/ui/label';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { ImageUpload } from '@/components/ImageUpload';
import { useRealtimeSync } from '@/services/realtime';
import { syncEntityToSupabase as syncEntityToRtdb, deleteEntityFromSupabase as deleteEntityFromRtdb, syncEntityToSupabase, deleteEntityFromSupabase } from '@/lib/supabase';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { format } from 'date-fns';
import { useAuthStore } from '@/store/authStore';
import ErrorBoundary from '@/components/ErrorBoundary';
import { StatCardSkeleton, FilterBarSkeleton, StaffManagementTableSkeleton } from '@/components/common/SkeletonLoaders';
import { SkeletonRegion } from '@/components/common/SkeletonShapes';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage, paginateArray } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { Tooltip } from '@/components/ui/tooltip';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, LoadErrorState, toLoadErrorState } from '@/lib/loadError';

// Safe date formatter that will never throw RangeError on invalid or missing date
const formatSafeDate = (dateVal: any, formatStr: string = 'MMM dd, yyyy', fallback: string = 'N/A'): string => {
  if (!dateVal) return fallback;
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return fallback;
    return format(d, formatStr);
  } catch {
    return fallback;
  }
};

// Safe name initials extractor
const getSafeInitials = (name: any): string => {
  if (!name || typeof name !== 'string') return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

// Authoritative Helper to determine if 2FA is active
const is2FAActive = (u: any): boolean => {
  if (!u) return false;
  const val = u.twoFactorEnabled;
  if (val === false || val === 'false' || val === 0 || val === '0') return false;
  if (val === true || val === 'true' || val === 1 || val === '1') return true;
  return u.twoFactorEnabled !== false;
};

const ROLES = [
  { value: 'SUPER_ADMIN', label: 'Super Admin', description: 'Full system ownership, security logs & administrative controls', color: 'purple' },
  { value: 'ADMIN', label: 'Administrator', description: 'Store operations, staff supervision, and customer tracking', color: 'indigo' },
  { value: 'MANAGER', label: 'Repair Manager', description: 'Repair orchestration, technician workload & assignment management', color: 'blue' },
  { value: 'LEAD_TECHNICIAN', label: 'Lead Technician', description: 'Master hardware diagnostics, repair approvals & assignment', color: 'cyan' },
  { value: 'TECHNICIAN', label: 'Technician', description: 'Device repairs, ticket updates, parts usage & testing', color: 'emerald' },
  { value: 'TECHNICAL_ASSISTANT', label: 'Technical Assistant', description: 'Intake triage, parts preparation & device cleanup', color: 'teal' },
  { value: 'RECEPTIONIST', label: 'Receptionist', description: 'Front desk ticketing, customer intake, and billing', color: 'amber' },
  { value: 'CUSTOMER', label: 'Customer', description: 'Self-service status portal and repair history tracker', color: 'slate' },
];

const getRoleConfig = (role: string | null | undefined) => {
  const cleanRole = (role || '').toUpperCase().trim();
  switch (cleanRole) {
    case 'SUPER_ADMIN':
      return {
        label: 'Super Admin',
        badge: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30',
        dot: 'bg-[var(--brand)]',
        icon: ShieldAlert
      };
    case 'ADMIN':
      return {
        label: 'Admin',
        badge: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30',
        dot: 'bg-[var(--brand)]',
        icon: Shield
      };
    case 'MANAGER':
      return {
        label: 'Manager',
        badge: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30',
        dot: 'bg-[var(--info)]',
        icon: Briefcase
      };
    case 'LEAD_TECHNICIAN':
      return {
        label: 'Lead Tech',
        badge: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30',
        dot: 'bg-[var(--info)]',
        icon: Wrench
      };
    case 'TECHNICIAN':
      return {
        label: 'Technician',
        badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30',
        dot: 'bg-[var(--ok)]',
        icon: Wrench
      };
    case 'TECHNICAL_ASSISTANT':
      return {
        label: 'Tech Assistant',
        badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30',
        dot: 'bg-[var(--ok)]',
        icon: Wrench
      };
    case 'RECEPTIONIST':
      return {
        label: 'Receptionist',
        badge: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30',
        dot: 'bg-[var(--warn)]',
        icon: Users
      };
    case 'CUSTOMER':
      return {
        label: 'Customer',
        badge: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
        dot: 'bg-[var(--ink-3)]',
        icon: Users
      };
    default:
      return {
        label: role ? String(role).replace(/_/g, ' ') : 'Staff',
        badge: 'bg-[var(--raised)] text-[var(--ink)] border-[var(--line)]',
        dot: 'bg-[var(--ink-3)]',
        icon: Users
      };
  }
};

export function StaffManagementContent() {
  const { user: currentUser } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const hasLoadedRef = React.useRef(false);
  const fetchSeqRef = React.useRef(0);
  const lastUserIdRef = React.useRef<string | undefined>(currentUser?.id);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<LoadErrorState | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL');
  const [viewMode, setViewMode] = useState<'auto' | 'grid' | 'table'>('auto');
  const [currentPage, setCurrentPage] = useState(1);

  // Dialog states
  const [isOperationsModalOpen, setIsOperationsModalOpen] = useState(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isResetPasswordOpen, setIsResetPasswordOpen] = useState(false);
  const [isChangeRoleOpen, setIsChangeRoleOpen] = useState(false);
  const [isToggleStatusOpen, setIsToggleStatusOpen] = useState(false);
  const [isToggle2FAOpen, setIsToggle2FAOpen] = useState(false);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);

  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [target2FAUser, setTarget2FAUser] = useState<any>(null);
  const [newSelectedRole, setNewSelectedRole] = useState('TECHNICIAN');
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    username: '',
    password: '',
    role: 'TECHNICIAN',
    phoneNumber: '',
    department: '',
    address: '',
    profileImage: '',
    isActive: true
  });

  const [resetPasswordData, setResetPasswordData] = useState({
    password: '',
    confirmPassword: ''
  });

  const fetchUsers = useCallback(async () => {
    if (!useAuthStore.getState().token) return;
    const seq = ++fetchSeqRef.current;
    if (!hasLoadedRef.current) {
      setLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setFetchError(null);
    try {
      const data = await api.get('/users');
      if (seq !== fetchSeqRef.current) return;
      setUsers(Array.isArray(data) ? data : []);
      hasLoadedRef.current = true;
      setHasLoaded(true);
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      console.error('[FETCH STAFF DIRECTORY ERROR]', err);
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
      setFetchError(toLoadErrorState(err));
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (lastUserIdRef.current !== currentUser?.id) {
      lastUserIdRef.current = currentUser?.id;
      fetchSeqRef.current += 1;
      hasLoadedRef.current = false;
      setUsers([]);
      setHasLoaded(false);
      setFetchError(null);
      setIsRefreshing(false);
      setCurrentPage(1);
    }
    fetchUsers();
  }, [fetchUsers, currentUser?.id]);

  // Multi-device real-time sync
  useRealtimeSync(['user', 'session', 'auditLog', 'sync'], () => {
    fetchUsers();
  });

  // Calculate high-level summary counts
  const counts = useMemo(() => {
    const total = users.length;
    const active = users.filter(u => u && u.isActive && (u.accountStatus || 'ACTIVE') === 'ACTIVE').length;
    const disabled = total - active;
    const admins = users.filter(u => u && (u.role === 'SUPER_ADMIN' || u.role === 'ADMIN')).length;
    const technicians = users.filter(u => u && u.role && String(u.role).includes('TECH')).length;
    return { total, active, disabled, admins, technicians };
  }, [users]);

  // Filtered & Searched staff
  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      if (!u) return false;
      const term = searchTerm.toLowerCase().trim();
      const name = String(u.name || '').toLowerCase();
      const email = String(u.email || '').toLowerCase();
      const username = String(u.username || '').toLowerCase();
      const phone = String(u.phoneNumber || '');
      const department = String(u.department || '').toLowerCase();

      const matchesSearch = !term || 
        name.includes(term) ||
        email.includes(term) ||
        username.includes(term) ||
        phone.includes(term) ||
        department.includes(term);

      const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;

      const isUserActive = Boolean(u.isActive && (u.accountStatus || 'ACTIVE') === 'ACTIVE');
      const matchesStatus = 
        statusFilter === 'ALL' ? true :
        statusFilter === 'ACTIVE' ? isUserActive :
        !isUserActive;

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, searchTerm, roleFilter, statusFilter]);

  const { data: paginatedUsers, meta: usersMeta } = useMemo(
    () => paginateArray(filteredUsers, currentPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [filteredUsers, currentPage]
  );

  useEffect(() => {
    const clamped = clampPage(currentPage, filteredUsers.length, DEFAULT_DASHBOARD_PAGE_SIZE);
    if (clamped !== currentPage) setCurrentPage(clamped);
  }, [filteredUsers.length, currentPage]);

  // Role Protection Guard
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  if (currentUser && !isSuperAdmin) {
    return (
      <div className="p-6 max-w-2xl mx-auto my-8">
        <Card className="p-8 rounded-3xl border border-[var(--warn)]/30 bg-[var(--surface)] shadow-xl text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[var(--warn-soft)] border border-[var(--warn)]/30 flex items-center justify-center mx-auto text-[var(--warn)] shadow-sm">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-2xl font-black text-[var(--ink)]">Access Restricted</h2>
            <p className="text-xs sm:text-sm text-[var(--ink-2)] font-medium max-w-md mx-auto">
              Staff Management and role clearance administration are restricted to Super Administrators. Your current role is <b>{currentUser?.role?.replace(/_/g, ' ')}</b>.
            </p>
          </div>
          <div className="pt-2">
            <Button
              type="button"
              onClick={() => { window.location.href = '/dashboard'; }}
              className="h-11 px-6 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-xs sm:text-sm gap-2 shadow-md shadow-slate-900/10 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Return to Overview
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // Handler helpers
  const handleOpenOperations = (user: any) => {
    if (!user) return;
    setSelectedUser(user);
    setNewSelectedRole(user.role || 'TECHNICIAN');
    setIsOperationsModalOpen(true);
  };

  const handleOpenAdd = () => {
    setFormData({
      name: '',
      email: '',
      username: '',
      password: '',
      role: 'TECHNICIAN',
      phoneNumber: '',
      department: '',
      address: '',
      profileImage: '',
      isActive: true
    });
    setIsAddDialogOpen(true);
  };

  const handleOpenView = (user: any) => {
    if (!user) return;
    setSelectedUser(user);
    setIsViewDialogOpen(true);
  };

  const handleOpenEdit = (user: any) => {
    if (!user) return;
    setSelectedUser(user);
    setFormData({
      name: user.name || '',
      email: user.email || '',
      username: user.username || '',
      password: '',
      role: user.role || 'TECHNICIAN',
      phoneNumber: user.phoneNumber || '',
      department: user.department || '',
      address: user.address || '',
      profileImage: user.profileImage || user.profilePhoto || '',
      isActive: user.isActive ?? true
    });
    setIsEditDialogOpen(true);
  };

  const handleOpenChangeRole = (user: any) => {
    if (!user) return;
    setSelectedUser(user);
    setNewSelectedRole(user.role || 'TECHNICIAN');
    setIsChangeRoleOpen(true);
  };

  const handleOpenResetPassword = (user: any) => {
    if (!user) return;
    setSelectedUser(user);
    setResetPasswordData({ password: '', confirmPassword: '' });
    setIsResetPasswordOpen(true);
  };

  const handleOpenToggleStatus = (user: any) => {
    if (!user) return;
    setSelectedUser(user);
    setIsToggleStatusOpen(true);
  };

  const handleOpenDelete = (user: any) => {
    if (!user) return;
    setSelectedUser(user);
    setIsDeleteDialogOpen(true);
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim() || !formData.password) {
      return toast.error('Please fill in all required fields (Name, Email, Password)');
    }
    setSubmitting(true);
    try {
      const created = await api.post('/users', formData);
      if (created && created.id) {
        await syncEntityToRtdb('users', created.id, created).catch(() => {});
      }
      toast.success(`Staff member '${formData.name}' created successfully`);
      setIsAddDialogOpen(false);
      fetchUsers();
    } catch (err: any) {
      console.error('[ADD STAFF ERROR]', err);
      toast.error(err.message || 'Failed to add staff member. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      const { password, ...updateData } = formData;
      const updated = await api.patch(`/users/${selectedUser.id}`, updateData);
      if (updated && updated.id) {
        await syncEntityToRtdb('users', updated.id, updated).catch(() => {});
      }
      toast.success(`Staff profile for '${formData.name}' updated`);
      setIsEditDialogOpen(false);
      setSelectedUser((prev: any) => prev ? { ...prev, ...updateData } : null);
      fetchUsers();
    } catch (err: any) {
      console.error('[UPDATE STAFF ERROR]', err);
      toast.error(err.message || 'Failed to update staff member. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeRole = async () => {
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      const updated = await api.patch(`/users/${selectedUser.id}`, { role: newSelectedRole });
      if (updated && updated.id) {
        await syncEntityToRtdb('users', updated.id, updated).catch(() => {});
      }
      toast.success(`Role for ${selectedUser.name || 'Staff Member'} updated to ${newSelectedRole.replace(/_/g, ' ')}`);
      setIsChangeRoleOpen(false);
      setIsOperationsModalOpen(false);
      setSelectedUser((prev: any) => prev ? { ...prev, role: newSelectedRole } : null);
      fetchUsers();
    } catch (err: any) {
      console.error('[CHANGE ROLE ERROR]', err);
      toast.error(err.message || 'Failed to change role. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatusConfirm = async () => {
    if (!selectedUser) return;
    setSubmitting(true);
    const newStatus = !selectedUser.isActive;
    try {
      const updated = await api.patch(`/users/${selectedUser.id}`, { 
        isActive: newStatus,
        accountStatus: newStatus ? 'ACTIVE' : 'DISABLED'
      });
      if (updated && updated.id) {
        await syncEntityToRtdb('users', updated.id, updated).catch(() => {});
      }
      toast.success(`Account for ${selectedUser.name || 'Staff Member'} ${newStatus ? 'activated' : 'deactivated'}`);
      setIsToggleStatusOpen(false);
      setIsOperationsModalOpen(false);
      setSelectedUser((prev: any) => prev ? { ...prev, isActive: newStatus, accountStatus: newStatus ? 'ACTIVE' : 'DISABLED' } : null);
      fetchUsers();
    } catch (err: any) {
      console.error('[TOGGLE STATUS ERROR]', err);
      toast.error(err.message || 'Failed to change account status. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenToggle2FA = (user: any) => {
    if (!user) return;
    setTarget2FAUser(user);
    setIsToggle2FAOpen(true);
  };

  const handleToggle2FAConfirm = async () => {
    if (!target2FAUser) return;
    setSubmitting(true);
    const currentlyOn = is2FAActive(target2FAUser);
    const new2FAState = !currentlyOn;
    try {
      const res: any = await api.patch(`/users/${target2FAUser.id}/2fa`, {
        twoFactorEnabled: new2FAState,
        enabled: new2FAState
      });
      if (res?.user || res?.success) {
        const updatedUserData = res.user || { ...target2FAUser, twoFactorEnabled: new2FAState };
        await syncEntityToRtdb('users', target2FAUser.id, updatedUserData).catch(() => {});
        setUsers(prev => prev.map(u => u.id === target2FAUser.id ? { ...u, twoFactorEnabled: new2FAState } : u));
        if (selectedUser?.id === target2FAUser.id) {
          setSelectedUser({ ...selectedUser, twoFactorEnabled: new2FAState });
        }
      }
      const roleLabel = target2FAUser.role ? target2FAUser.role.replace(/_/g, ' ') : 'User';
      toast.success(res?.message || `2FA ${new2FAState ? 'enabled' : 'disabled'} successfully for ${target2FAUser.name || 'User'} (${roleLabel}).`);
      setIsToggle2FAOpen(false);
      setIsOperationsModalOpen(false);
      fetchUsers();
    } catch (err: any) {
      console.error('[TOGGLE 2FA ERROR]', err);
      toast.error(err.message || 'Unable to update 2FA settings. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      const res: any = await api.delete(`/users/${selectedUser.id}`);
      await deleteEntityFromRtdb('users', selectedUser.id).catch(() => {});
      toast.success(res?.message || 'Staff member deleted successfully');
      setIsDeleteDialogOpen(false);
      setIsOperationsModalOpen(false);
      setSelectedUser(null);
      fetchUsers();
    } catch (err: any) {
      console.error('[DELETE USER ERROR]', err);
      toast.error(err.message || 'Failed to delete staff member. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (!resetPasswordData.password) {
      return toast.error('Please enter a new password');
    }
    if (resetPasswordData.password !== resetPasswordData.confirmPassword) {
      return toast.error('Passwords do not match');
    }
    if (resetPasswordData.password.length < 6) {
      return toast.error('Password must be at least 6 characters long');
    }
    setSubmitting(true);
    try {
      await api.patch(`/users/${selectedUser.id}`, { password: resetPasswordData.password });
      toast.success(`Password reset successfully for ${selectedUser.name || 'Staff Member'}`);
      setIsResetPasswordOpen(false);
      setIsOperationsModalOpen(false);
      setResetPasswordData({ password: '', confirmPassword: '' });
    } catch (err: any) {
      console.error('[RESET PASSWORD ERROR]', err);
      toast.error(err.message || 'Failed to reset password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [userToDirectVerify, setUserToDirectVerify] = useState<any>(null);
  const [directVerifying, setDirectVerifying] = useState(false);

  const handleCheckUserVerification = async (user: any) => {
    if (!user || checkingVerification) return;
    setCheckingVerification(true);
    try {
      const res: any = await api.post('/auth/verify-email-status', {
        email: user.email,
        authUid: user.supabaseUid || user.id
      });
      if (res?.emailVerified) {
        toast.success(`Email status confirmed: ${user.name || 'User'} is verified in database!`);
        if (selectedUser?.id === user.id) {
          setSelectedUser((prev: any) => prev ? { ...prev, emailVerified: true } : null);
        }
      } else {
        toast.info(`Email for ${user.name || 'User'} is not yet verified.`);
      }
      fetchUsers();
    } catch (err: any) {
      console.error('[CHECK VERIFICATION ERROR]', err);
      toast.error(err.message || 'Unable to check verification status.');
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendUserVerification = async (user: any) => {
    if (!user || resendingVerification) return;
    setResendingVerification(true);
    try {
      const res: any = await api.post('/auth/resend-verification', {
        email: user.email
      });
      toast.success(res?.message || `Verification email dispatched to ${user.email}`);
    } catch (err: any) {
      console.error('[RESEND VERIFICATION ERROR]', err);
      toast.error(err.message || 'Unable to send verification email.');
    } finally {
      setResendingVerification(false);
    }
  };

  const handleDirectVerifyEmail = async () => {
    if (!userToDirectVerify || directVerifying) return;
    setDirectVerifying(true);
    try {
      const res: any = await api.post(`/users/${userToDirectVerify.id}/verify-email`, {});
      if (res.success) {
        toast.success(res.message || 'Email verified successfully.');
        setUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userToDirectVerify.id ? { ...u, emailVerified: true } : u
          )
        );
        if (selectedUser?.id === userToDirectVerify.id) {
          setSelectedUser((prev: any) => (prev ? { ...prev, emailVerified: true } : null));
        }
        fetchUsers();
      } else {
        toast.error(res.error || res.message || 'Unable to verify this email.');
      }
    } catch (err: any) {
      console.error('[DIRECT EMAIL VERIFICATION ERROR]', err);
      toast.error(err.message || 'Unable to verify this email. Please try again or check the system logs.');
    } finally {
      setDirectVerifying(false);
      setUserToDirectVerify(null);
    }
  };

  const desktopEdgePad = isCollapsed
    ? 'px-3 lg:px-3.5 xl:px-4 2xl:px-5'
    : 'px-3 xl:px-4 2xl:px-5';
  const desktopCellPad = isCollapsed
    ? 'px-2 lg:px-2.5 xl:px-3 2xl:px-4'
    : 'px-2 xl:px-3 2xl:px-4';

  const cardGridVisibility =
    viewMode === 'grid'
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
      : isCollapsed
        ? 'grid-cols-1 md:grid-cols-2 lg:hidden'
        : 'grid-cols-1 md:grid-cols-2 xl:hidden';

  const desktopTableVisibility =
    viewMode === 'grid'
      ? 'hidden'
      : isCollapsed
        ? 'hidden lg:block'
        : 'hidden xl:block';

  if (loading && !hasLoaded) {
    return (
      <SkeletonRegion
        label="Loading staff management directory..."
        ariaLabel="Loading staff management directory"
        className="flex-1 min-w-0 w-full max-w-full space-y-6 pb-20 motion-reduce:animate-none"
      >
        {/* Header Skeleton */}
        <div
          aria-hidden="true"
          className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[var(--surface)] p-4 sm:p-6 rounded-3xl border border-[var(--line)] shadow-sm min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
            <div className="space-y-2 min-w-0 flex-1">
              <Skeleton className="h-7 w-48 max-w-full" />
              <Skeleton className="h-3.5 w-72 max-w-full" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Skeleton className="h-10 w-36 rounded-xl" />
            <Skeleton className="h-11 w-40 rounded-xl" />
          </div>
        </div>

        {/* Metric Counters Skeleton */}
        <div
          aria-hidden="true"
          className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 min-w-0"
        >
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>

        {/* Filter Bar Skeleton */}
        <FilterBarSkeleton decorativeOnly />

        {/* Responsive Staff Cards / 6-Column Fixed Table Skeleton */}
        <StaffManagementTableSkeleton
          rows={6}
          isCollapsed={isCollapsed}
          viewMode={viewMode}
          decorativeOnly
        />
      </SkeletonRegion>
    );
  }

  return (
    <div
      aria-busy={isRefreshing || undefined}
      className={cn(
        'flex-1 min-w-0 w-full max-w-full space-y-6 pb-20 transition-opacity duration-200',
        isRefreshing ? 'opacity-85' : 'opacity-100'
      )}
    >
      {/* Network / Error Notice Banner */}
      {fetchError && hasLoaded && (
        <ErrorState
          inline
          title="Couldn't refresh staff directory"
          message={fetchError.message}
          onRetry={fetchError.forbidden ? undefined : fetchUsers}
          isRetrying={isRefreshing}
          className="bg-[var(--bad-soft)] border border-[var(--bad)]/30"
        />
      )}

      {/* Top Header & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[var(--surface)] p-4 sm:p-6 rounded-3xl border border-[var(--line)] shadow-sm min-w-0">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-fill)] text-[var(--on-brand)] flex items-center justify-center shadow-md shadow-slate-900/10 shrink-0">
              <Users className="h-5 w-5 text-indigo-400" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink)] break-words">
                Staff Management
              </h1>
              <p className="text-xs sm:text-sm font-medium text-[var(--ink-2)] break-words">
                Manage accounts, assign operational roles, and enforce security policies
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1 md:pt-0 shrink-0">
          <DashboardRefreshButton
            onRefresh={fetchUsers}
            size="default"
            label="Refresh Directory"
          />
          <Button 
            type="button"
            onClick={handleOpenAdd}
            className="h-11 px-5 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-sm shadow-md shadow-slate-900/10 transition-all active:scale-95 cursor-pointer"
          >
            <UserPlus className="mr-2 h-4 w-4 text-indigo-400 shrink-0" />
            Add Staff Member
          </Button>
        </div>
      </div>

      {/* Metric Counters Banner */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        <div className="bg-[var(--surface)] p-4 sm:p-5 rounded-2xl border border-[var(--line)] shadow-sm flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--raised)] text-[var(--ink-2)] flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xl sm:text-2xl font-extrabold text-[var(--ink)]">{!hasLoaded && fetchError ? '—' : counts.total}</div>
            <div className="text-[11px] font-semibold text-[var(--ink-2)] uppercase tracking-wider break-words">Total Staff</div>
          </div>
        </div>

        <div className="bg-[var(--surface)] p-4 sm:p-5 rounded-2xl border border-[var(--line)] shadow-sm flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] flex items-center justify-center shrink-0 border border-[var(--ok)]/30">
            <UserCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xl sm:text-2xl font-extrabold text-[var(--ink)]">{!hasLoaded && fetchError ? '—' : counts.active}</div>
            <div className="text-[11px] font-semibold text-[var(--ok)] uppercase tracking-wider break-words">Active Staff</div>
          </div>
        </div>

        <div className="bg-[var(--surface)] p-4 sm:p-5 rounded-2xl border border-[var(--line)] shadow-sm flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center shrink-0 border border-[var(--bad)]/30">
            <UserX className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xl sm:text-2xl font-extrabold text-[var(--ink)]">{!hasLoaded && fetchError ? '—' : counts.disabled}</div>
            <div className="text-[11px] font-semibold text-[var(--bad)] uppercase tracking-wider break-words">Deactivated</div>
          </div>
        </div>

        <div className="bg-[var(--surface)] p-4 sm:p-5 rounded-2xl border border-[var(--line)] shadow-sm flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0 border border-[var(--brand)]/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xl sm:text-2xl font-extrabold text-[var(--ink)]">{!hasLoaded && fetchError ? '—' : counts.admins}</div>
            <div className="text-[11px] font-semibold text-[var(--brand)] uppercase tracking-wider break-words">Administrators</div>
          </div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="bg-[var(--surface)] p-3.5 sm:p-4 rounded-2xl border border-[var(--line)] shadow-sm space-y-3 min-w-0">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between min-w-0">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0 w-full">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)]" />
            <Input 
              placeholder="Search by name, email, username, phone, or department..." 
              className="h-11 pl-10 pr-9 w-full rounded-xl border-[var(--line)] bg-[var(--raised)] text-sm font-medium focus:bg-[var(--surface)] transition-all placeholder:text-[var(--ink-3)]"
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            />
            {searchTerm && (
              <button 
                type="button"
                onClick={() => { setSearchTerm(''); setCurrentPage(1); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-2)] p-1 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            {/* Status Tabs */}
            <div className="grid grid-cols-3 sm:flex items-center p-1 bg-[var(--raised)] rounded-xl text-[11px] sm:text-xs font-bold w-full sm:w-auto min-w-0">
              <button
                type="button"
                onClick={() => { setStatusFilter('ALL'); setCurrentPage(1); }}
                className={cn(
                  "px-2 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer text-center whitespace-nowrap",
                  statusFilter === 'ALL' ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs" : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                )}
              >
                All ({!hasLoaded && fetchError ? '—' : counts.total})
              </button>
              <button
                type="button"
                onClick={() => { setStatusFilter('ACTIVE'); setCurrentPage(1); }}
                className={cn(
                  "px-2 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer text-center whitespace-nowrap",
                  statusFilter === 'ACTIVE' ? "bg-[var(--surface)] text-[var(--ok)] shadow-xs" : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                )}
              >
                Active ({!hasLoaded && fetchError ? '—' : counts.active})
              </button>
              <button
                type="button"
                onClick={() => { setStatusFilter('DISABLED'); setCurrentPage(1); }}
                className={cn(
                  "px-2 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer text-center whitespace-nowrap",
                  statusFilter === 'DISABLED' ? "bg-[var(--surface)] text-[var(--bad)] shadow-xs" : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                )}
              >
                Deactivated ({!hasLoaded && fetchError ? '—' : counts.disabled})
              </button>
            </div>

            {/* Role Filter */}
            <div className="w-full sm:w-44 min-w-0">
              <Select value={roleFilter} onValueChange={(v) => { setRoleFilter(v); setCurrentPage(1); }}>
                <SelectTrigger className="h-11 w-full rounded-xl border-[var(--line)] bg-[var(--raised)] text-xs font-bold text-[var(--ink)]">
                  <SelectValue placeholder="All Roles" />
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-xl">
                  <SelectItem value="ALL">All Roles</SelectItem>
                  {ROLES.map(r => (
                    <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Desktop View Switcher */}
            <div className={cn(
              "items-center p-1 bg-[var(--raised)] rounded-xl text-xs font-bold shrink-0",
              isCollapsed ? "hidden lg:flex" : "hidden xl:flex"
            )}>
              <Tooltip content="Table View" side="top">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={cn(
                    "p-2 rounded-lg transition-all cursor-pointer",
                    viewMode === 'table' || viewMode === 'auto' ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs" : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                  )}
                  aria-label="Table View"
                >
                  <List className="h-4 w-4" />
                </button>
              </Tooltip>
              <Tooltip content="Card Grid View" side="top">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={cn(
                    "p-2 rounded-lg transition-all cursor-pointer",
                    viewMode === 'grid' ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs" : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                  )}
                  aria-label="Card Grid View"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      </div>

      {/* Main Staff Content */}
      {!hasLoaded && fetchError ? (
        <ErrorState
          compact
          title="Couldn't load staff directory"
          message={fetchError.message}
          onRetry={fetchError.forbidden ? undefined : fetchUsers}
          isRetrying={isRefreshing}
        />
      ) : filteredUsers.length === 0 ? (
        <Card className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-8 sm:p-12 text-center shadow-sm">
          <div className="flex flex-col items-center justify-center space-y-3 max-w-sm mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-[var(--raised)] flex items-center justify-center text-[var(--ink-3)]">
              <Users className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-bold text-[var(--ink)]">No Staff Members Found</h3>
            <p className="text-xs text-[var(--ink-2)]">
              {searchTerm || roleFilter !== 'ALL' || statusFilter !== 'ALL'
                ? "Try adjusting your search criteria or clearing filters to view other team members."
                : "No personnel accounts are currently registered in the system."}
            </p>
            {(searchTerm || roleFilter !== 'ALL' || statusFilter !== 'ALL') && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchTerm('');
                  setRoleFilter('ALL');
                  setStatusFilter('ALL');
                  setCurrentPage(1);
                }}
                className="mt-2 text-xs font-bold rounded-xl border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)] cursor-pointer"
              >
                Reset Filters
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <>
          {/* 1. MOBILE & TABLET RESPONSIVE CARDS */}
          <div className={cn("grid gap-3.5 sm:gap-4 min-w-0", cardGridVisibility)}>
            {paginatedUsers.map((u) => {
              const roleConfig = getRoleConfig(u?.role);
              const isUserActive = Boolean(u?.isActive && (u?.accountStatus || 'ACTIVE') === 'ACTIVE');
              const avatarSrc = u?.profileImage || u?.profilePhoto || null;
              const displayName = u?.name || 'Staff Member';
              const rawUsername = u?.username || (u?.name ? u.name.toLowerCase().replace(/\s+/g, '') : 'staff');
              const displayUsername = rawUsername.replace(/^@/, '');

              return (
                <div
                  key={u.id}
                  className="bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-4 sm:p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3.5 min-w-0"
                >
                  <div className="space-y-3 min-w-0">
                    {/* 1. Staff Personnel */}
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[var(--brand-fill)] text-[var(--on-brand)] flex items-center justify-center font-bold text-sm sm:text-base overflow-hidden shrink-0 border border-[var(--line-strong)] shadow-xs">
                        <SafeImage
                          src={avatarSrc}
                          alt={displayName}
                          optimize={{ width: 120 }}
                          className="w-full h-full object-cover"
                          fallback={<span>{getSafeInitials(displayName)}</span>}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-extrabold text-[var(--ink)] text-sm sm:text-base leading-snug break-words [overflow-wrap:anywhere]">
                          {displayName}
                        </h4>
                        <div className="flex items-start gap-1 text-xs text-[var(--ink-2)] font-medium mt-0.5 min-w-0">
                          <AtSign className="h-3 w-3 text-[var(--ink-3)] shrink-0 mt-0.5" />
                          <span className="break-all [overflow-wrap:anywhere] flex-1 min-w-0">{displayUsername}</span>
                        </div>
                      </div>
                    </div>

                    {/* 2. Role & Clearance + 3. Account Status + 4. 2FA Security */}
                    <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 pt-2.5 border-t border-[var(--line)] min-w-0">
                      <div className="space-y-1 min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                          Role &amp; Clearance
                        </div>
                        <div>
                          <Badge variant="outline" className={cn("text-[10px] font-bold px-2 py-0.5 rounded-lg border whitespace-normal text-left leading-tight inline-flex items-center gap-1.5 max-w-full", roleConfig.badge)}>
                            <span className={cn("w-1.5 h-1.5 rounded-full shrink-0 inline-block", roleConfig.dot)} />
                            <span>{roleConfig.label}</span>
                          </Badge>
                        </div>
                        {u?.department && (
                          <div className="text-[11px] text-[var(--ink-2)] font-medium flex items-start gap-1 min-w-0">
                            <Building2 className="h-3 w-3 text-[var(--ink-3)] shrink-0 mt-0.5" />
                            <span className="break-words [overflow-wrap:anywhere]">{u.department}</span>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5 min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                          Account Status &amp; 2FA Security
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge 
                            variant="outline" 
                            className={cn(
                              "text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider border inline-flex items-center gap-1 shrink-0",
                              isUserActive 
                                ? "bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30" 
                                : "bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30"
                            )}
                          >
                            <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", isUserActive ? "bg-[var(--ok)]" : "bg-[var(--bad)]")} />
                            {isUserActive ? "Active" : "Locked"}
                          </Badge>
                          {is2FAActive(u) ? (
                            <Badge variant="outline" className="text-[10px] font-extrabold px-2 py-0.5 rounded-full border bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 inline-flex items-center gap-1 shadow-2xs shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ok)] shrink-0" />
                              <span>2FA Enabled</span>
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] font-extrabold px-2 py-0.5 rounded-full border bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line-strong)] inline-flex items-center gap-1 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ink-3)] shrink-0" />
                              <span>2FA Disabled</span>
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 5. Contact & Verification */}
                    <div className="space-y-1.5 text-xs text-[var(--ink-2)] pt-2.5 border-t border-[var(--line)] min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                        Contact &amp; Verification
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <div className="flex items-start gap-1.5 min-w-0 flex-1">
                          <Mail className="h-3.5 w-3.5 text-[var(--ink-3)] shrink-0 mt-0.5" />
                          <span className="break-all [overflow-wrap:anywhere] font-medium text-[var(--ink)]">
                            {u?.email || 'No email registered'}
                          </span>
                        </div>
                        {Boolean(u?.emailVerified) ? (
                          <Badge variant="outline" className="text-[9px] font-extrabold px-1.5 py-0.5 rounded border bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 inline-flex items-center gap-1 shadow-2xs shrink-0">
                            <CheckCircle2 className="h-2.5 w-2.5 text-[var(--ok)] shrink-0" />
                            <span>Verified</span>
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[9px] font-extrabold px-1.5 py-0.5 rounded border bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 inline-flex items-center gap-1 shrink-0">
                            <AlertCircle className="h-2.5 w-2.5 text-[var(--warn)] shrink-0" />
                            <span>Unverified</span>
                          </Badge>
                        )}
                      </div>
                      {u?.phoneNumber ? (
                        <div className="flex items-start gap-1.5 min-w-0">
                          <Phone className="h-3.5 w-3.5 text-[var(--ink-3)] shrink-0 mt-0.5" />
                          <span className="break-words [overflow-wrap:anywhere]">{u.phoneNumber}</span>
                        </div>
                      ) : (
                        <div className="text-[var(--ink-3)] text-[11px] italic">No phone added</div>
                      )}
                    </div>
                  </div>

                  {/* 6. Operations Action Footer */}
                  <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-[var(--line)] min-w-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenView(u)}
                      className="h-9 flex-1 min-w-[92px] px-2.5 text-xs font-bold rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] border-[var(--line)] hover:bg-[var(--raised)] cursor-pointer"
                    >
                      <Eye className="mr-1.5 h-3.5 w-3.5 text-[var(--brand)] shrink-0" />
                      <span>View</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenEdit(u)}
                      className="h-9 flex-1 min-w-[92px] px-2.5 text-xs font-bold rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] border-[var(--line)] hover:bg-[var(--raised)] cursor-pointer"
                    >
                      <Edit3 className="mr-1.5 h-3.5 w-3.5 text-[var(--ink-2)] shrink-0" />
                      <span>Edit</span>
                    </Button>
                    <Button 
                      type="button"
                      variant="outline" 
                      size="sm" 
                      onClick={() => handleOpenOperations(u)}
                      aria-label={`Operations for ${displayName}`}
                      className="h-9 px-3 rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] text-xs font-bold border-[var(--line)] gap-1 cursor-pointer shrink-0 shadow-2xs"
                    >
                      <MoreVertical className="h-3.5 w-3.5 text-[var(--ink-2)] shrink-0" />
                      <span>Operations</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 2. DESKTOP 6-COLUMN FIXED TABLE (ZERO HORIZONTAL OVERFLOW) */}
          <div className={cn(
            "min-w-0 w-full bg-[var(--surface)] rounded-3xl border border-[var(--line)] shadow-sm overflow-hidden",
            desktopTableVisibility
          )}>
            <div className="mts-table-scroll min-w-0 w-full">
              <table
                className={cn(
                  "w-full min-w-0 table-fixed text-left border-collapse",
                  isCollapsed ? "lg:min-w-0" : "xl:min-w-0"
                )}
              >
                <colgroup>
                  <col className="w-[20%]" />
                  <col className="w-[16%]" />
                  <col className="w-[24%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[16%]" />
                </colgroup>
                <thead className="bg-[var(--raised)] border-b border-[var(--line)]">
                  <tr>
                    <th className={cn("font-extrabold text-[11px] uppercase tracking-wider text-[var(--ink-2)] py-3.5 whitespace-normal leading-tight align-middle", desktopEdgePad)}>
                      Staff Personnel
                    </th>
                    <th className={cn("font-extrabold text-[11px] uppercase tracking-wider text-[var(--ink-2)] py-3.5 whitespace-normal leading-tight align-middle", desktopCellPad)}>
                      Role &amp; Clearance
                    </th>
                    <th className={cn("font-extrabold text-[11px] uppercase tracking-wider text-[var(--ink-2)] py-3.5 whitespace-normal leading-tight align-middle", desktopCellPad)}>
                      Contact &amp; Verification
                    </th>
                    <th className={cn("font-extrabold text-[11px] uppercase tracking-wider text-[var(--ink-2)] py-3.5 text-center whitespace-normal leading-tight align-middle", desktopCellPad)}>
                      Account Status
                    </th>
                    <th className={cn("font-extrabold text-[11px] uppercase tracking-wider text-[var(--ink-2)] py-3.5 text-center whitespace-normal leading-tight align-middle", desktopCellPad)}>
                      2FA Security
                    </th>
                    <th className={cn("font-extrabold text-[11px] uppercase tracking-wider text-[var(--ink-2)] py-3.5 text-right whitespace-normal leading-tight align-middle", desktopEdgePad)}>
                      Operations
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {paginatedUsers.map((u) => {
                    const roleConfig = getRoleConfig(u?.role);
                    const isUserActive = Boolean(u?.isActive && (u?.accountStatus || 'ACTIVE') === 'ACTIVE');
                    const avatarSrc = u?.profileImage || u?.profilePhoto || null;
                    const displayName = u?.name || 'Staff Member';
                    const rawUsername = u?.username || (u?.name ? u.name.toLowerCase().replace(/\s+/g, '') : 'staff');
                    const displayUsername = rawUsername.replace(/^@/, '');

                    return (
                      <tr 
                        key={u.id} 
                        className="hover:bg-[var(--raised)] transition-colors"
                      >
                        {/* 1. Staff Personnel */}
                        <td className={cn("py-3.5 align-middle", desktopEdgePad)}>
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-xl bg-[var(--brand-fill)] text-[var(--on-brand)] flex items-center justify-center font-bold text-xs lg:text-sm overflow-hidden shrink-0 border border-[var(--line-strong)] shadow-xs">
                              <SafeImage
                                src={avatarSrc}
                                alt={displayName}
                                optimize={{ width: 120 }}
                                className="w-full h-full object-cover"
                                fallback={<span>{getSafeInitials(displayName)}</span>}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="font-bold text-[var(--ink)] block text-xs xl:text-sm leading-snug break-words [overflow-wrap:anywhere]">
                                {displayName}
                              </span>
                              <span className="text-[11px] xl:text-xs text-[var(--ink-2)] font-medium flex items-start gap-0.5 mt-0.5 min-w-0">
                                <AtSign className="h-3 w-3 shrink-0 mt-0.5" />
                                <span className="break-all [overflow-wrap:anywhere]">{displayUsername}</span>
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 2. Role & Clearance */}
                        <td className={cn("py-3.5 align-middle", desktopCellPad)}>
                          <div className="space-y-1 min-w-0">
                            <Badge variant="outline" className={cn("text-[10px] xl:text-[11px] font-bold px-2 py-0.5 rounded-lg border whitespace-normal text-left leading-tight inline-flex items-center gap-1.5 max-w-full", roleConfig.badge)}>
                              <span className={cn("w-1.5 h-1.5 rounded-full inline-block shrink-0", roleConfig.dot)} />
                              <span>{roleConfig.label}</span>
                            </Badge>
                            {u?.department && (
                              <div className="text-[11px] font-semibold text-[var(--ink-2)] flex items-start gap-1 pl-0.5 min-w-0">
                                <Building2 className="h-3 w-3 shrink-0 mt-0.5" />
                                <span className="break-words [overflow-wrap:anywhere]">{u.department}</span>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 3. Contact & Verification */}
                        <td className={cn("py-3.5 align-middle", desktopCellPad)}>
                          <div className="space-y-1.5 text-xs text-[var(--ink-2)] font-medium min-w-0">
                            <div className="flex flex-wrap items-start gap-1.5 min-w-0">
                              <div className="flex items-start gap-1.5 min-w-0 flex-1">
                                <Mail className="h-3.5 w-3.5 text-[var(--ink-3)] shrink-0 mt-0.5" />
                                <span className="break-all [overflow-wrap:anywhere] leading-snug text-[var(--ink)]">
                                  {u?.email || 'No email'}
                                </span>
                              </div>
                              {Boolean(u?.emailVerified) ? (
                                <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-[9px] font-extrabold px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 shadow-2xs shrink-0">
                                  <CheckCircle2 className="h-2.5 w-2.5 text-[var(--ok)] shrink-0" />
                                  <span>Verified</span>
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 text-[9px] font-extrabold px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 shrink-0">
                                  <AlertCircle className="h-2.5 w-2.5 text-[var(--warn)] shrink-0" />
                                  <span>Unverified</span>
                                </Badge>
                              )}
                            </div>
                            {u?.phoneNumber ? (
                              <div className="flex items-start gap-1.5 min-w-0">
                                <Phone className="h-3.5 w-3.5 text-[var(--ink-3)] shrink-0 mt-0.5" />
                                <span className="break-words [overflow-wrap:anywhere]">{u.phoneNumber}</span>
                              </div>
                            ) : (
                              <div className="text-[var(--ink-3)] text-[11px] italic">No phone added</div>
                            )}
                          </div>
                        </td>

                        {/* 4. Account Status */}
                        <td className={cn("py-3.5 text-center align-middle", desktopCellPad)}>
                          <Badge 
                            variant="outline" 
                            className={cn(
                              "text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider border inline-flex items-center gap-1 whitespace-nowrap max-w-full",
                              isUserActive 
                                ? "bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30" 
                                : "bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30"
                            )}
                          >
                            <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", isUserActive ? "bg-[var(--ok)]" : "bg-[var(--bad)]")} />
                            <span>{isUserActive ? 'Active' : 'Locked'}</span>
                          </Badge>
                        </td>

                        {/* 5. 2FA Security */}
                        <td className={cn("py-3.5 text-center align-middle", desktopCellPad)}>
                          {is2FAActive(u) ? (
                            <Badge 
                              variant="outline" 
                              className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 shadow-2xs whitespace-nowrap max-w-full"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ok)] shrink-0" />
                              <span>Enabled</span>
                            </Badge>
                          ) : (
                            <Badge 
                              variant="outline" 
                              className="bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line-strong)] text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 whitespace-nowrap max-w-full"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ink-3)] shrink-0" />
                              <span>Disabled</span>
                            </Badge>
                          )}
                        </td>

                        {/* 6. Operations */}
                        <td className={cn("py-3.5 text-right align-middle", desktopEdgePad)}>
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <Tooltip content="View profile" side="top">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleOpenView(u)}
                                aria-label={`View profile for ${displayName}`}
                                className="h-8 min-w-[32px] px-2 2xl:px-2.5 rounded-lg text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] text-xs font-bold cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5 2xl:mr-1 text-[var(--brand)] shrink-0" />
                                <span className="hidden 2xl:inline">View</span>
                              </Button>
                            </Tooltip>
                            <Tooltip content="Edit profile" side="top">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleOpenEdit(u)}
                                aria-label={`Edit profile for ${displayName}`}
                                className="h-8 min-w-[32px] px-2 2xl:px-2.5 rounded-lg text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] text-xs font-bold cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5 2xl:mr-1 text-[var(--ink-2)] shrink-0" />
                                <span className="hidden 2xl:inline">Edit</span>
                              </Button>
                            </Tooltip>
                            <Tooltip content="Staff operations" side="top">
                              <Button 
                                type="button"
                                variant="outline" 
                                size="sm" 
                                onClick={() => handleOpenOperations(u)}
                                aria-label={`Operations for ${displayName}`}
                                className="h-8 min-w-[32px] px-2 2xl:px-2.5 rounded-lg text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] font-bold text-xs border-[var(--line)] gap-1 shadow-2xs cursor-pointer"
                              >
                                <MoreVertical className="h-3.5 w-3.5 text-[var(--ink-3)] shrink-0" />
                                <span className="hidden 2xl:inline">Operations</span>
                              </Button>
                            </Tooltip>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <Pagination
            currentPage={usersMeta.page}
            totalItems={usersMeta.total}
            pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="staff member"
            itemsLabel="staff members"
            hideNavigationOnSinglePage
          />
        </>
      )}

      {/* ========================================================================= */}
      {/* 1. MASTER OPERATIONS ACTION MODAL (HORIZONTAL 2-COLUMN LAYOUT) */}
      {/* ========================================================================= */}
      <Dialog open={isOperationsModalOpen} onOpenChange={setIsOperationsModalOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-3xl lg:max-w-4xl rounded-3xl p-0 border border-[var(--line)] shadow-2xl overflow-hidden bg-[var(--surface)] max-h-[90vh] flex flex-col">
          {/* Header */}
          <DialogHeader className="p-5 sm:p-6 bg-[var(--raised)] border-b border-[var(--line)] text-[var(--ink)] shrink-0 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 overflow-hidden">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center font-black text-base sm:text-lg overflow-hidden border border-[var(--brand)]/25 shadow-xs shrink-0">
                  <SafeImage
                    src={selectedUser?.profileImage || selectedUser?.profilePhoto}
                    alt={selectedUser?.name || 'Staff Member'}
                    optimize={{ width: 140 }}
                    className="w-full h-full object-cover"
                    fallback={<span>{getSafeInitials(selectedUser?.name)}</span>}
                  />
                </div>
                <div className="min-w-0 flex-1 overflow-hidden">
                  <DialogTitle className="text-base sm:text-lg font-black text-[var(--ink)] leading-snug break-words [overflow-wrap:anywhere]">
                    {selectedUser?.name || 'Staff Operations'}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-[var(--ink-2)] flex flex-wrap items-center gap-1.5 mt-0.5 min-w-0">
                    <span className="inline-flex items-center gap-1 min-w-0">
                      <AtSign className="h-3 w-3 shrink-0" />
                      <span className="break-all [overflow-wrap:anywhere]">{selectedUser?.username || (selectedUser?.name ? selectedUser.name.toLowerCase().replace(/\s+/g, '') : 'staff')}</span>
                    </span>
                    <span className="text-[var(--ink-3)] shrink-0">•</span>
                    <span className="font-semibold text-[var(--ink)] break-all [overflow-wrap:anywhere] min-w-0">{selectedUser?.email || 'No email'}</span>
                  </DialogDescription>
                </div>
              </div>

              {/* Status Badges in Header */}
              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                <Badge variant="outline" className={cn("text-[10px] font-bold px-2 py-0.5 rounded-lg border", getRoleConfig(selectedUser?.role).badge)}>
                  <span className={cn("w-1.5 h-1.5 rounded-full mr-1.5 inline-block shrink-0", getRoleConfig(selectedUser?.role).dot)} />
                  {getRoleConfig(selectedUser?.role).label}
                </Badge>
                {Boolean(selectedUser?.isActive && (selectedUser?.accountStatus || 'ACTIVE') === 'ACTIVE') ? (
                  <Badge variant="outline" className="bg-emerald-500/20 text-emerald-300 border-[var(--ok)]/50 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                    Active
                  </Badge>
                ) : (
                  <Badge variant="outline" className="bg-rose-500/20 text-rose-300 border-[var(--bad)]/50 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                    Locked
                  </Badge>
                )}
              </div>
            </div>
          </DialogHeader>

          {/* Modal Body with Horizontal 2-Column Grid */}
          <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold text-[var(--ink-3)] uppercase tracking-wider">
                Select Staff Operation
              </span>
              <span className="text-xs text-[var(--ink-3)] font-medium">
                Choose an action below to manage this account
              </span>
            </div>

            {/* Responsive 2-Column Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. View Full Profile */}
              <button
                type="button"
                onClick={() => {
                  setIsOperationsModalOpen(false);
                  handleOpenView(selectedUser);
                }}
                className="w-full p-3.5 rounded-2xl bg-[var(--raised)] hover:bg-[var(--brand-soft)] border border-[var(--line)] hover:border-[var(--brand)]/30 hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0 group-hover:bg-[var(--brand)] group-hover:text-white transition-colors shadow-2xs">
                  <Eye className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--ink)] group-hover:text-[var(--brand)] transition-colors">
                    View Full Profile
                  </div>
                  <div className="text-[11px] text-[var(--ink-2)] line-clamp-2 mt-0.5 leading-snug">
                    Inspect credentials, timestamps, activity log & repair records
                  </div>
                </div>
              </button>

              {/* 2. Edit Profile & Details */}
              <button
                type="button"
                onClick={() => {
                  setIsOperationsModalOpen(false);
                  handleOpenEdit(selectedUser);
                }}
                className="w-full p-3.5 rounded-2xl bg-[var(--raised)] hover:bg-[var(--info-soft)] border border-[var(--line)] hover:border-[var(--info)]/30 hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--info-soft)] text-[var(--info)] flex items-center justify-center shrink-0 group-hover:bg-[var(--info)] group-hover:text-white transition-colors shadow-2xs">
                  <Edit3 className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--ink)] group-hover:text-[var(--info)] transition-colors">
                    Edit Profile & Details
                  </div>
                  <div className="text-[11px] text-[var(--ink-2)] line-clamp-2 mt-0.5 leading-snug">
                    Update name, email, phone number, address & department
                  </div>
                </div>
              </button>

              {/* 3. Change Role Clearance */}
              <button
                type="button"
                onClick={() => {
                  setIsOperationsModalOpen(false);
                  handleOpenChangeRole(selectedUser);
                }}
                className="w-full p-3.5 rounded-2xl bg-[var(--raised)] hover:bg-[var(--brand-soft)] border border-[var(--line)] hover:border-[var(--brand)]/30 hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0 group-hover:bg-[var(--brand)] group-hover:text-white transition-colors shadow-2xs">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--ink)] group-hover:text-[var(--brand)] transition-colors">
                    Change Role Clearance
                  </div>
                  <div className="text-[11px] text-[var(--ink-2)] line-clamp-2 mt-0.5 leading-snug">
                    Elevate or reassign system administrative permissions
                  </div>
                </div>
              </button>

              {/* 4. Reset Staff Password */}
              <button
                type="button"
                onClick={() => {
                  setIsOperationsModalOpen(false);
                  handleOpenResetPassword(selectedUser);
                }}
                className="w-full p-3.5 rounded-2xl bg-[var(--raised)] hover:bg-[var(--warn-soft)] border border-[var(--line)] hover:border-[var(--warn)]/30 hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center shrink-0 group-hover:bg-[var(--warn)] group-hover:text-white transition-colors shadow-2xs">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--ink)] group-hover:text-[var(--warn)] transition-colors">
                    Reset Staff Password
                  </div>
                  <div className="text-[11px] text-[var(--ink-2)] line-clamp-2 mt-0.5 leading-snug">
                    Assign a new secure login authentication password
                  </div>
                </div>
              </button>

              {/* 5. Two-Factor Authentication (2FA) */}
              <button
                type="button"
                onClick={() => {
                  setIsOperationsModalOpen(false);
                  handleOpenToggle2FA(selectedUser);
                }}
                className={cn(
                  "w-full p-3.5 rounded-2xl border hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer",
                  is2FAActive(selectedUser) 
                    ? "bg-[var(--raised)] hover:bg-[var(--raised)] border-[var(--line)]" 
                    : "bg-[var(--ok-soft)] hover:bg-[var(--ok-soft)] border-[var(--ok)]/30"
                )}
              >
                <div className={cn(
                  "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors shadow-2xs",
                  is2FAActive(selectedUser) 
                    ? "bg-[var(--line)] text-[var(--ink-2)] group-hover:bg-[var(--ink-3)] group-hover:text-white" 
                    : "bg-[var(--ok-soft)] text-[var(--ok)] group-hover:bg-[var(--ok)] group-hover:text-white"
                )}>
                  <Fingerprint className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--ink)] flex items-center gap-1.5 flex-wrap">
                    <span>Two-Factor Auth (2FA)</span>
                    {is2FAActive(selectedUser) ? (
                      <span className="text-[9px] font-extrabold bg-[var(--ok-soft)] text-[var(--ok)] px-1.5 py-0.2 rounded-md">● Enabled</span>
                    ) : (
                      <span className="text-[9px] font-extrabold bg-[var(--line)] text-[var(--ink-2)] px-1.5 py-0.2 rounded-md">○ Disabled</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--ink-2)] line-clamp-2 mt-0.5 leading-snug">
                    {is2FAActive(selectedUser) 
                      ? 'OTP verification required on login — Click to Disable' 
                      : 'Direct login enabled — Click to require 6-digit OTP'}
                  </div>
                </div>
              </button>

              {/* 6. Email Verification Status & Live Check */}
              <button
                type="button"
                onClick={() => {
                  handleCheckUserVerification(selectedUser);
                }}
                disabled={checkingVerification}
                className="w-full p-3.5 rounded-2xl bg-[var(--raised)] hover:bg-[var(--ok-soft)] border border-[var(--line)] hover:border-[var(--ok)]/30 hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer"
              >
                <div className={cn(
                  "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors shadow-2xs",
                  selectedUser?.emailVerified 
                    ? "bg-[var(--ok-soft)] text-[var(--ok)] group-hover:bg-[var(--ok)] group-hover:text-white" 
                    : "bg-[var(--warn-soft)] text-[var(--warn)] group-hover:bg-[var(--warn)] group-hover:text-white"
                )}>
                  {checkingVerification ? <Loader2 className="h-5 w-5 animate-spin" /> : <ShieldCheck className="h-5 w-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--ink)] flex items-center gap-1.5 flex-wrap">
                    <span>Email Verification</span>
                    {selectedUser?.emailVerified ? (
                      <span className="text-[9px] font-extrabold bg-[var(--ok-soft)] text-[var(--ok)] px-1.5 py-0.2 rounded-md flex items-center gap-0.5">
                        <CheckCircle2 className="h-2.5 w-2.5" /> Verified
                      </span>
                    ) : (
                      <span className="text-[9px] font-extrabold bg-[var(--warn-soft)] text-[var(--warn)] px-1.5 py-0.2 rounded-md flex items-center gap-0.5">
                        <AlertCircle className="h-2.5 w-2.5" /> Unverified
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--ink-2)] line-clamp-2 mt-0.5 leading-snug">
                    {selectedUser?.emailVerified 
                      ? 'Confirmed in central database — Click to re-check' 
                      : 'Not verified yet — Click to query live status'}
                  </div>
                </div>
              </button>

              {/* 7. Super Admin Direct Verify Email (When Unverified & SUPER_ADMIN) */}
              {!selectedUser?.emailVerified && currentUser?.role === 'SUPER_ADMIN' && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOperationsModalOpen(false);
                    setUserToDirectVerify(selectedUser);
                  }}
                  className="w-full p-3.5 rounded-2xl bg-[var(--ok-soft)] hover:bg-[var(--ok-soft)] border border-[var(--ok)]/30 hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer shadow-xs"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--ok)] flex items-center gap-1.5 flex-wrap">
                      <span>Verify Email Address</span>
                      <span className="text-[9px] bg-emerald-200 text-[var(--ok)] px-1.5 py-0.2 rounded font-extrabold">SUPER ADMIN</span>
                    </div>
                    <div className="text-[11px] text-[var(--ok)] line-clamp-2 mt-0.5 leading-snug">
                      Directly verify this staff member's email in central database
                    </div>
                  </div>
                </button>
              )}

              {/* 8. Resend Verification Link (When Unverified) */}
              {!selectedUser?.emailVerified && (
                <button
                  type="button"
                  onClick={() => {
                    handleResendUserVerification(selectedUser);
                  }}
                  disabled={resendingVerification}
                  className="w-full p-3.5 rounded-2xl bg-[var(--warn-soft)] hover:bg-[var(--warn-soft)] border border-[var(--warn)]/30 hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center shrink-0 group-hover:bg-[var(--warn)] group-hover:text-white transition-colors shadow-2xs">
                    {resendingVerification ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mail className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--ink)]">
                      Resend Verification Link
                    </div>
                    <div className="text-[11px] text-[var(--ink-2)] line-clamp-2 mt-0.5 leading-snug">
                      Send a fresh activation email link to {selectedUser?.email}
                    </div>
                  </div>
                </button>
              )}

              {/* 9. Deactivate / Activate Account */}
              <button
                type="button"
                onClick={() => {
                  setIsOperationsModalOpen(false);
                  handleOpenToggleStatus(selectedUser);
                }}
                className="w-full p-3.5 rounded-2xl border border-[var(--line)] bg-[var(--raised)] hover:bg-[var(--raised)] hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--line)] text-[var(--ink-2)] flex items-center justify-center shrink-0 group-hover:bg-[var(--ink-3)] group-hover:text-white transition-colors shadow-2xs">
                  <Power className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--ink)]">
                    {selectedUser?.isActive ? 'Deactivate Account' : 'Activate Account'}
                  </div>
                  <div className="text-[11px] text-[var(--ink-2)] line-clamp-2 mt-0.5 leading-snug">
                    {selectedUser?.isActive ? 'Temporarily suspend system access & login' : 'Restore system login access for this account'}
                  </div>
                </div>
              </button>

              {/* 10. Delete Account */}
              <button
                type="button"
                onClick={() => {
                  setIsOperationsModalOpen(false);
                  handleOpenDelete(selectedUser);
                }}
                className="w-full p-3.5 rounded-2xl border border-[var(--bad)]/30 bg-[var(--bad-soft)] hover:bg-[var(--bad-soft)] hover:border-[var(--bad)]/30 hover:shadow-xs transition-all flex items-start gap-3.5 text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center shrink-0 group-hover:bg-[var(--bad)] group-hover:text-white transition-colors shadow-2xs">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--bad)]">
                    Delete Staff Account
                  </div>
                  <div className="text-[11px] text-[var(--bad)] line-clamp-2 mt-0.5 leading-snug">
                    Permanently archive this staff member record and credentials
                  </div>
                </div>
              </button>
            </div>
          </div>

          <DialogFooter className="p-4 bg-[var(--raised)] border-t border-[var(--line)] flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--ink-3)] hidden sm:inline font-medium">
              Actions will update records across local and cloud databases
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsOperationsModalOpen(false)}
              className="rounded-xl text-xs font-bold border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)] cursor-pointer h-9 px-5"
            >
              Close Menu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 2. VIEW STAFF DETAILS MODAL */}
      {/* ========================================================================= */}
      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-lg rounded-3xl p-0 border border-[var(--line)] shadow-2xl overflow-hidden bg-[var(--surface)] max-h-[90vh] flex flex-col">
          <DialogHeader className="p-5 sm:p-6 pb-4 bg-[var(--raised)] border-b border-[var(--line)] text-[var(--ink)] shrink-0 overflow-hidden">
            <div className="flex items-center gap-3 min-w-0 overflow-hidden">
              <div className="w-12 h-12 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center font-black text-lg overflow-hidden border border-[var(--brand)]/25 shadow-xs shrink-0">
                <SafeImage
                  src={selectedUser?.profileImage || selectedUser?.profilePhoto}
                  alt={selectedUser?.name || 'User'}
                  optimize={{ width: 140 }}
                  className="w-full h-full object-cover"
                  fallback={<span>{getSafeInitials(selectedUser?.name)}</span>}
                />
              </div>
              <div className="min-w-0 flex-1 overflow-hidden">
                <DialogTitle className="text-base sm:text-lg font-bold truncate text-[var(--ink)]">
                  {selectedUser?.name || 'Staff Profile'}
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)] flex items-center gap-1.5 mt-0.5 min-w-0 overflow-hidden">
                  <AtSign className="h-3 w-3 shrink-0" />
                  <span className="truncate">{selectedUser?.username || (selectedUser?.name ? selectedUser.name.toLowerCase().replace(/\s+/g, '') : 'staff')}</span>
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="p-6 space-y-4 overflow-y-auto">
            {/* Overview Chips */}
            <div className="flex flex-wrap items-center gap-2">
              {selectedUser && (
                <>
                  <Badge variant="outline" className={cn("text-xs font-bold px-3 py-1 rounded-xl border", getRoleConfig(selectedUser.role).badge)}>
                    <Shield className="h-3.5 w-3.5 mr-1.5" />
                    {getRoleConfig(selectedUser.role).label}
                  </Badge>
                  <Badge 
                    variant="outline" 
                    className={cn(
                      "text-xs font-bold px-3 py-1 rounded-xl uppercase tracking-wider border",
                      selectedUser.isActive && (selectedUser.accountStatus || 'ACTIVE') === 'ACTIVE'
                        ? "bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30"
                        : "bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30"
                    )}
                  >
                    {selectedUser.isActive ? 'Online / Active' : 'Deactivated / Locked'}
                  </Badge>
                  {is2FAActive(selectedUser) ? (
                    <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-xs font-bold px-3 py-1 rounded-xl">
                      <Fingerprint className="h-3.5 w-3.5 mr-1" /> ● 2FA Enabled
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line-strong)] text-xs font-bold px-3 py-1 rounded-xl">
                      <Fingerprint className="h-3.5 w-3.5 mr-1" /> ○ 2FA Disabled
                    </Badge>
                  )}
                </>
              )}
            </div>

            {/* Information Cards */}
            <div className="space-y-3 pt-2">
              {/* Security & 2FA Control Section */}
              <div className="p-4 rounded-2xl bg-[var(--brand-soft)] border border-[var(--brand)]/30 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-bold text-[var(--brand)] uppercase tracking-wider flex items-center gap-1.5">
                    <Fingerprint className="h-3.5 w-3.5 text-[var(--brand)]" />
                    Two-Factor Authentication (2FA)
                  </div>
                  {is2FAActive(selectedUser) ? (
                    <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[11px] px-2.5 py-0.5 rounded-full">
                      ● Enabled (Email OTP)
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-[var(--line)] text-[var(--ink-2)] border-[var(--line-strong)] font-bold text-[11px] px-2.5 py-0.5 rounded-full">
                      ○ Disabled (Direct Login)
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--ink-2)] font-medium leading-relaxed">
                  {is2FAActive(selectedUser)
                    ? `This staff member is required to enter a 6-digit verification code sent to ${selectedUser?.email || 'their email'} upon every login attempt.`
                    : `Two-Factor Authentication is currently turned OFF. This user logs in with their password directly without receiving an email OTP.`}
                </p>
                <div className="pt-1 flex items-center justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={submitting}
                    onClick={() => {
                      setIsViewDialogOpen(false);
                      handleOpenToggle2FA(selectedUser);
                    }}
                    className={cn(
                      "rounded-xl text-xs font-bold h-9 px-4 border shadow-xs transition-all cursor-pointer",
                      is2FAActive(selectedUser)
                        ? "border-[var(--line-strong)] text-[var(--ink-2)] hover:bg-[var(--raised)]"
                        : "border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)] hover:bg-[var(--ok-soft)]"
                    )}
                  >
                    <Fingerprint className="mr-1.5 h-3.5 w-3.5" />
                    {is2FAActive(selectedUser) ? "Disable 2FA for this user" : "Enable 2FA for this user"}
                  </Button>
                </div>
              </div>

              {/* Email Verification Section */}
              <div className="p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-bold text-[var(--ink-2)] uppercase tracking-wider flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-[var(--brand)]" />
                    Email Verification Status
                  </div>
                  {selectedUser?.emailVerified ? (
                    <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[11px] px-2.5 py-0.5 rounded-full flex items-center gap-1 shadow-2xs">
                      <CheckCircle2 className="h-3 w-3" /> Verified
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 font-bold text-[11px] px-2.5 py-0.5 rounded-full flex items-center gap-1">
                      <AlertCircle className="h-3 w-3" /> Unverified
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--ink-2)] font-medium leading-relaxed">
                  {selectedUser?.emailVerified
                    ? `Staff member's email (${selectedUser?.email}) is verified and synchronized to central database.`
                    : `Staff member's email has not been verified yet. System login is restricted until the verification link is clicked.`}
                </p>
                <div className="pt-1 flex items-center gap-2 justify-end flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={checkingVerification}
                    onClick={() => handleCheckUserVerification(selectedUser)}
                    className="rounded-xl text-xs font-bold h-8 px-3 border-[var(--line-strong)] text-[var(--ink-2)] hover:bg-[var(--raised)] gap-1.5 cursor-pointer"
                  >
                    {checkingVerification ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                    Check Live Status
                  </Button>
                  {!selectedUser?.emailVerified && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={resendingVerification}
                      onClick={() => handleResendUserVerification(selectedUser)}
                      className="rounded-xl text-xs font-bold h-8 px-3 bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] gap-1.5 cursor-pointer"
                    >
                      {resendingVerification ? <Loader2 className="h-3 w-3 animate-spin" /> : <Mail className="h-3 w-3" />}
                      Resend Link
                    </Button>
                  )}
                  {!selectedUser?.emailVerified && currentUser?.role === 'SUPER_ADMIN' && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setUserToDirectVerify(selectedUser)}
                      className="rounded-xl text-xs font-bold h-8 px-3.5 bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 gap-1.5 cursor-pointer"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Verify Email
                    </Button>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] space-y-2.5 min-w-0">
                <div className="text-[11px] font-bold text-[var(--ink-3)] uppercase tracking-wider">Contact Details</div>
                <div className="space-y-2 text-xs font-medium text-[var(--ink-2)] min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 min-w-0">
                    <span className="text-[var(--ink-2)] flex items-center gap-1.5 shrink-0">
                      <Mail className="h-3.5 w-3.5 text-[var(--ink-3)]" /> Work Email
                    </span>
                    <span className="font-semibold text-[var(--ink)] break-all [overflow-wrap:anywhere] sm:text-right">{selectedUser?.email || 'Not provided'}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 min-w-0">
                    <span className="text-[var(--ink-2)] flex items-center gap-1.5 shrink-0">
                      <Phone className="h-3.5 w-3.5 text-[var(--ink-3)]" /> Phone Number
                    </span>
                    <span className="font-semibold text-[var(--ink)] break-words sm:text-right">{selectedUser?.phoneNumber || 'Not provided'}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 min-w-0">
                    <span className="text-[var(--ink-2)] flex items-center gap-1.5 shrink-0">
                      <MapPin className="h-3.5 w-3.5 text-[var(--ink-3)]" /> Address
                    </span>
                    <span className="font-semibold text-[var(--ink)] break-words sm:text-right">{selectedUser?.address || 'Kathmandu, Nepal'}</span>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] space-y-2.5 min-w-0">
                <div className="text-[11px] font-bold text-[var(--ink-3)] uppercase tracking-wider">Organization & Clearance</div>
                <div className="space-y-2 text-xs font-medium text-[var(--ink-2)] min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 min-w-0">
                    <span className="text-[var(--ink-2)] flex items-center gap-1.5 shrink-0">
                      <Building2 className="h-3.5 w-3.5 text-[var(--ink-3)]" /> Department
                    </span>
                    <span className="font-semibold text-[var(--ink)] break-words sm:text-right">{selectedUser?.department || 'General Operations'}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 min-w-0">
                    <span className="text-[var(--ink-2)] flex items-center gap-1.5 shrink-0">
                      <Calendar className="h-3.5 w-3.5 text-[var(--ink-3)]" /> Account Created
                    </span>
                    <span className="font-semibold text-[var(--ink)] sm:text-right">
                      {formatSafeDate(selectedUser?.createdAt, 'MMM dd, yyyy', 'N/A')}
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 min-w-0">
                    <span className="text-[var(--ink-2)] flex items-center gap-1.5 shrink-0">
                      <Clock className="h-3.5 w-3.5 text-[var(--ink-3)]" /> Last Active
                    </span>
                    <span className="font-semibold text-[var(--ink)] sm:text-right">
                      {formatSafeDate(selectedUser?.lastLoginAt, 'MMM dd, yyyy HH:mm', 'Recently')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="p-4 bg-[var(--raised)] border-t border-[var(--line)] flex flex-row items-center justify-between gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setIsViewDialogOpen(false);
                handleOpenEdit(selectedUser);
              }}
              className="rounded-xl text-xs font-bold border-[var(--line-strong)] text-[var(--ink-2)] hover:bg-[var(--raised)] cursor-pointer"
            >
              <Edit3 className="mr-1.5 h-3.5 w-3.5" /> Edit Profile
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => setIsViewDialogOpen(false)}
              className="rounded-xl text-xs font-bold bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 3. ADD STAFF DIALOG */}
      {/* ========================================================================= */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-2xl rounded-3xl p-0 border border-[var(--line)] shadow-2xl overflow-hidden bg-[var(--surface)] max-h-[90vh] flex flex-col">
          <DialogHeader className="p-6 pb-4 bg-[var(--raised)] border-b border-[var(--line)] text-[var(--ink)] shrink-0">
            <DialogTitle className="text-2xl font-black text-[var(--ink)]">Add New Staff Member</DialogTitle>
            <DialogDescription className="font-medium text-[var(--ink-2)] text-xs">
              Create local credentials, define system role clearances, and assign permissions
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddUser} className="flex flex-col flex-1 overflow-hidden">
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Full Name *</Label>
                  <Input 
                    placeholder="e.g. John Sharma" 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Username *</Label>
                  <Input 
                    placeholder="e.g. john_tech" 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.username}
                    onChange={e => setFormData({...formData, username: e.target.value})}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Work Email *</Label>
                  <Input 
                    type="email" 
                    placeholder="john@mtslab.com" 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.email}
                    onChange={e => setFormData({...formData, email: e.target.value})}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Initial Password *</Label>
                  <Input 
                    type="password" 
                    placeholder="••••••••" 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.password}
                    onChange={e => setFormData({...formData, password: e.target.value})}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">System Role *</Label>
                  <Select value={formData.role} onValueChange={v => setFormData({...formData, role: v})}>
                    <SelectTrigger className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] text-xs font-bold text-[var(--ink)]">
                      <SelectValue placeholder="Select role" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl shadow-xl">
                      {ROLES.map(r => (
                        <SelectItem key={r.value} value={r.value} className="text-xs py-2">
                          <div className="font-bold">{r.label}</div>
                          <div className="text-[10px] text-[var(--ink-3)] font-normal">{r.description}</div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Phone Number</Label>
                  <Input 
                    placeholder="98XXXXXXXX" 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.phoneNumber}
                    onChange={e => setFormData({...formData, phoneNumber: e.target.value})}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Department</Label>
                  <Input 
                    placeholder="e.g. Micro Soldering, Front Desk" 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.department}
                    onChange={e => setFormData({...formData, department: e.target.value})}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Address</Label>
                  <Input 
                    placeholder="e.g. Kathmandu, Nepal" 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.address}
                    onChange={e => setFormData({...formData, address: e.target.value})}
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Profile Photo</Label>
                <ImageUpload 
                  value={formData.profileImage}
                  onChange={(url) => setFormData({...formData, profileImage: url})}
                  onRemove={() => setFormData({...formData, profileImage: ''})}
                  className="mt-1"
                />
              </div>
            </div>

            <DialogFooter className="p-4 bg-[var(--raised)] border-t border-[var(--line)] flex items-center justify-between shrink-0">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsAddDialogOpen(false)}
                className="rounded-xl text-xs font-bold text-[var(--ink-2)] hover:text-[var(--ink)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button 
                type="submit" 
                className="rounded-xl h-11 px-6 bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-sm shadow-md cursor-pointer"
                disabled={submitting}
              >
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserPlus className="mr-2 h-4 w-4 text-indigo-400" />}
                Create Staff Account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 4. EDIT STAFF DIALOG */}
      {/* ========================================================================= */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-2xl rounded-3xl p-0 border border-[var(--line)] shadow-2xl overflow-hidden bg-[var(--surface)] max-h-[90vh] flex flex-col">
          <DialogHeader className="p-6 pb-4 bg-[var(--raised)] border-b border-[var(--line)] text-[var(--ink)] shrink-0">
            <DialogTitle className="text-2xl font-black text-[var(--ink)]">Edit Staff Profile</DialogTitle>
            <DialogDescription className="font-medium text-[var(--ink-2)] text-xs">
              Update personnel identifiers, contact markers, and department assignment
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdateUser} className="flex flex-col flex-1 overflow-hidden">
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Full Name *</Label>
                  <Input 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Username *</Label>
                  <Input 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.username}
                    onChange={e => setFormData({...formData, username: e.target.value})}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Work Email *</Label>
                  <Input 
                    type="email" 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.email}
                    onChange={e => setFormData({...formData, email: e.target.value})}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Phone Number</Label>
                  <Input 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.phoneNumber}
                    onChange={e => setFormData({...formData, phoneNumber: e.target.value})}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Department</Label>
                  <Input 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.department}
                    onChange={e => setFormData({...formData, department: e.target.value})}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Home Address</Label>
                  <Input 
                    className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]" 
                    value={formData.address}
                    onChange={e => setFormData({...formData, address: e.target.value})}
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Profile Photo</Label>
                <ImageUpload 
                  value={formData.profileImage}
                  onChange={(url) => setFormData({...formData, profileImage: url})}
                  onRemove={() => setFormData({...formData, profileImage: ''})}
                  className="mt-1"
                />
              </div>
            </div>

            <DialogFooter className="p-4 bg-[var(--raised)] border-t border-[var(--line)] flex items-center justify-between shrink-0">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsEditDialogOpen(false)}
                className="rounded-xl text-xs font-bold text-[var(--ink-2)] hover:text-[var(--ink)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button 
                type="submit" 
                className="rounded-xl h-11 px-6 bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-sm shadow-md cursor-pointer"
                disabled={submitting}
              >
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 5. CHANGE ROLE DIALOG */}
      {/* ========================================================================= */}
      <Dialog open={isChangeRoleOpen} onOpenChange={setIsChangeRoleOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-md rounded-3xl p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] space-y-4">
          <DialogHeader>
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center mb-1 border border-[var(--brand)]/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <DialogTitle className="text-xl font-bold text-[var(--ink)]">Change Staff Role</DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Modify operational role and permission boundaries for <b>{selectedUser?.name || 'User'}</b>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label className="text-xs font-bold text-[var(--ink-2)]">Select Target Role</Label>
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {ROLES.map(r => {
                const isSelected = newSelectedRole === r.value;
                return (
                  <div
                    key={r.value}
                    onClick={() => setNewSelectedRole(r.value)}
                    className={cn(
                      "p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-3",
                      isSelected 
                        ? "bg-[var(--brand-soft)] border-[var(--brand)]/30 ring-2 ring-[var(--brand)]/30" 
                        : "bg-[var(--raised)] border-[var(--line)] hover:bg-[var(--raised)]"
                    )}
                  >
                    <div className={cn(
                      "w-4 h-4 rounded-full border mt-0.5 flex items-center justify-center shrink-0",
                      isSelected ? "border-indigo-600 bg-[var(--brand)]" : "border-[var(--line-strong)] bg-[var(--surface)]"
                    )}>
                      {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-[var(--surface)]" />}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[var(--ink)]">{r.label}</div>
                      <div className="text-[11px] text-[var(--ink-2)] mt-0.5 leading-tight">{r.description}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <DialogFooter className="pt-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsChangeRoleOpen(false)}
              className="rounded-xl text-xs font-bold text-[var(--ink-2)] hover:text-[var(--ink)] cursor-pointer"
            >
              Cancel
            </Button>
            <Button 
              type="button"
              onClick={handleChangeRole}
              className="rounded-xl h-10 px-5 bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-xs cursor-pointer"
              disabled={submitting || newSelectedRole === selectedUser?.role}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirm Role Update'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 6. RESET PASSWORD DIALOG */}
      {/* ========================================================================= */}
      <Dialog open={isResetPasswordOpen} onOpenChange={setIsResetPasswordOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-md rounded-3xl p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] space-y-4">
          <DialogHeader>
            <div className="w-10 h-10 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center mb-1 border border-[var(--warn)]/30">
              <KeyRound className="h-5 w-5" />
            </div>
            <DialogTitle className="text-xl font-bold text-[var(--ink)]">Reset Staff Password</DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Assign a new login password for <b>{selectedUser?.name || 'Staff Member'}</b> ({selectedUser?.email || ''})
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleResetPassword} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">New Password</Label>
              <Input 
                type="password" 
                placeholder="••••••••••••" 
                className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]"
                value={resetPasswordData.password}
                onChange={e => setResetPasswordData({...resetPasswordData, password: e.target.value})}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Confirm New Password</Label>
              <Input 
                type="password" 
                placeholder="••••••••••••" 
                className="h-11 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm font-medium text-[var(--ink)]"
                value={resetPasswordData.confirmPassword}
                onChange={e => setResetPasswordData({...resetPasswordData, confirmPassword: e.target.value})}
                required
              />
            </div>

            <DialogFooter className="pt-3 flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsResetPasswordOpen(false)}
                className="rounded-xl text-xs font-bold text-[var(--ink-2)] hover:text-[var(--ink)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button 
                type="submit" 
                className="rounded-xl h-10 px-5 bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-xs cursor-pointer"
                disabled={submitting}
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Set Password'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 7. ACTIVATE / DEACTIVATE CONFIRMATION DIALOG */}
      {/* ========================================================================= */}
      <AlertDialog open={isToggleStatusOpen} onOpenChange={setIsToggleStatusOpen}>
        <AlertDialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-md rounded-3xl p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)]">
          <AlertDialogHeader>
            <div className={cn(
              "w-10 h-10 rounded-xl flex items-center justify-center mb-1 border",
              selectedUser?.isActive ? "bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30" : "bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30"
            )}>
              {selectedUser?.isActive ? <UserX className="h-5 w-5" /> : <UserCheck className="h-5 w-5" />}
            </div>
            <AlertDialogTitle className="text-xl font-bold text-[var(--ink)]">
              {selectedUser?.isActive ? 'Deactivate Staff Account?' : 'Activate Staff Account?'}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-[var(--ink-2)] leading-relaxed">
              {selectedUser?.isActive ? (
                <>
                  Deactivating <b className="text-[var(--ink)]">{selectedUser?.name || 'this user'}</b> will immediately revoke their access, terminate active dashboard sessions, and prevent any new sign-in attempts.
                </>
              ) : (
                <>
                  Activating <b className="text-[var(--ink)]">{selectedUser?.name || 'this user'}</b> will restore their sign-in privileges and dashboard access according to their assigned role.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-3 flex items-center justify-between gap-2">
            <AlertDialogCancel className="rounded-xl text-xs font-bold text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--raised)] cursor-pointer">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleToggleStatusConfirm}
              className={cn(
                "rounded-xl text-xs font-bold px-5 cursor-pointer",
                selectedUser?.isActive 
                  ? "bg-amber-600 hover:bg-amber-700 text-white" 
                  : "bg-emerald-600 hover:bg-emerald-700 text-white"
              )}
              disabled={submitting}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              {selectedUser?.isActive ? 'Deactivate Account' : 'Activate Account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ========================================================================= */}
      {/* 8. DELETE STAFF CONFIRMATION DIALOG */}
      {/* ========================================================================= */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-md rounded-3xl p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)]">
          <AlertDialogHeader>
            <div className="w-10 h-10 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center mb-1 border border-[var(--bad)]/30">
              <Trash2 className="h-5 w-5" />
            </div>
            <AlertDialogTitle className="text-xl font-bold text-[var(--ink)]">
              Permanently Delete Staff Member?
            </AlertDialogTitle>
            <div className="text-xs text-[var(--ink-2)] leading-relaxed space-y-2">
              <p>
                Are you sure you want to delete the account for <b className="text-[var(--ink)]">{selectedUser?.name || 'this user'}</b> ({selectedUser?.email || ''})?
              </p>
              <p className="text-[var(--bad)] font-semibold">
                This action is irreversible and permanently removes their security credentials, assigned sessions, and access permissions.
              </p>
            </div>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-3 flex items-center justify-between gap-2">
            <AlertDialogCancel className="rounded-xl text-xs font-bold text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--raised)] cursor-pointer">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteUser}
              className="rounded-xl text-xs font-bold px-5 bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-600/10 cursor-pointer"
              disabled={submitting}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Delete Staff Member
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ========================================================================= */}
      {/* 9. TWO-FACTOR AUTHENTICATION (2FA) TOGGLE CONFIRMATION DIALOG */}
      {/* ========================================================================= */}
      <AlertDialog open={isToggle2FAOpen} onOpenChange={setIsToggle2FAOpen}>
        <AlertDialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-sm sm:max-w-md rounded-3xl p-5 sm:p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] space-y-4">
          <AlertDialogHeader>
            <div className="flex items-start gap-3 min-w-0 overflow-hidden">
              <div className={cn(
                "w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border shadow-xs mt-0.5",
                is2FAActive(target2FAUser) 
                  ? "bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]" 
                  : "bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30"
              )}>
                <Fingerprint className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 overflow-hidden">
                <AlertDialogTitle className="text-base sm:text-lg font-bold text-[var(--ink)] leading-tight">
                  {is2FAActive(target2FAUser) ? 'Disable Two-Factor Auth' : 'Enable Two-Factor Auth'}
                </AlertDialogTitle>
                <div className="text-xs text-[var(--ink-2)] mt-0.5 min-w-0">
                  User: <span className="font-semibold text-[var(--ink)] break-words">{target2FAUser?.name || 'User'}</span>
                  <span className="block break-all [overflow-wrap:anywhere] text-[var(--ink-3)]">{target2FAUser?.email || ''}</span>
                </div>
              </div>
            </div>
          </AlertDialogHeader>

          <div className="text-xs text-[var(--ink-2)] leading-relaxed bg-[var(--raised)] p-4 rounded-2xl border border-[var(--line)] space-y-2">
            {is2FAActive(target2FAUser) ? (
              <>
                <p>
                  Are you sure you want to <b>disable 2FA</b> for <span className="font-bold text-[var(--ink)]">{target2FAUser?.name || 'this user'}</span>?
                </p>
                <p className="text-[var(--ink-2)]">
                  The staff member will be able to log into the MTS Lab system using only their password, and <b>no email OTP code</b> will be dispatched.
                </p>
              </>
            ) : (
              <>
                <p>
                  Enable <b>Two-Factor Authentication</b> for <span className="font-bold text-[var(--ink)]">{target2FAUser?.name || 'this user'}</span>?
                </p>
                <p className="text-[var(--ink-2)]">
                  Upon logging in with their password, a secure 6-digit verification code will be sent to <span className="font-bold text-[var(--ink)]">{target2FAUser?.email || 'their email'}</span> before dashboard access is granted.
                </p>
              </>
            )}
          </div>

          <AlertDialogFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2">
            <AlertDialogCancel className="rounded-xl text-xs font-bold text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--raised)] cursor-pointer w-full sm:w-auto">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={submitting}
              onClick={handleToggle2FAConfirm}
              className={cn(
                "rounded-xl text-xs font-bold h-10 px-5 shadow-md transition-all cursor-pointer w-full sm:w-auto",
                is2FAActive(target2FAUser) 
                  ? "bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)]" 
                  : "bg-emerald-600 hover:bg-emerald-700 text-white"
              )}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
              {is2FAActive(target2FAUser) ? 'Confirm Disable 2FA' : 'Confirm Enable 2FA'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ========================================================================= */}
      {/* 10. SUPER ADMIN DIRECT EMAIL VERIFICATION CONFIRMATION DIALOG */}
      {/* ========================================================================= */}
      <AlertDialog open={!!userToDirectVerify} onOpenChange={(open) => !open && !directVerifying && setUserToDirectVerify(null)}>
        <AlertDialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-sm sm:max-w-md rounded-3xl border border-[var(--line)] shadow-2xl bg-[var(--surface)] p-5 sm:p-6 space-y-4">
          <AlertDialogHeader>
            <div className="flex items-start gap-3 min-w-0 overflow-hidden">
              <div className="w-10 h-10 rounded-2xl bg-[var(--ok-soft)] border border-[var(--ok)]/30 flex items-center justify-center text-[var(--ok)] shadow-xs shrink-0 mt-0.5">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 overflow-hidden">
                <AlertDialogTitle className="text-base sm:text-lg font-bold text-[var(--ink)] leading-tight">
                  Verify Email Address?
                </AlertDialogTitle>
                <div className="text-xs text-[var(--ink-2)] mt-0.5 min-w-0">
                  Target: <span className="font-semibold text-[var(--ink)] break-words">{userToDirectVerify?.name || 'User'}</span>
                  <span className="block break-all [overflow-wrap:anywhere] text-[var(--ink-3)]">{userToDirectVerify?.email || ''}</span>
                </div>
              </div>
            </div>
          </AlertDialogHeader>

          <div className="text-xs text-[var(--ink-2)] leading-relaxed bg-[var(--raised)] p-4 rounded-2xl border border-[var(--line)] space-y-2">
            <p>
              You are about to manually verify this user's email address (<b className="text-[var(--ink)]">{userToDirectVerify?.email}</b>).
            </p>
            <p className="text-[var(--ink-2)]">
              This action directly updates the user's verification status in the central MTS database. This action should only be used when you have confirmed the user's identity.
            </p>
          </div>

          <AlertDialogFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2">
            <AlertDialogCancel
              disabled={directVerifying}
              onClick={() => setUserToDirectVerify(null)}
              className="rounded-xl text-xs font-bold text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--raised)] cursor-pointer w-full sm:w-auto"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={directVerifying}
              onClick={(e) => {
                e.preventDefault();
                handleDirectVerifyEmail();
              }}
              className="rounded-xl text-xs font-bold h-10 px-5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 cursor-pointer flex items-center gap-1.5 w-full sm:w-auto justify-center"
            >
              {directVerifying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Verify Email</span>
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function StaffManagement() {
  return (
    <ErrorBoundary
      fallbackTitle="Something went wrong in Staff Management. Please try again."
      fallbackMessage="An unexpected rendering issue occurred in Staff Management. Click below to reload your staff directory safely."
      showBackHome={true}
    >
      <StaffManagementContent />
    </ErrorBoundary>
  );
}
