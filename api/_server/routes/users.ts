import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest, invalidateAuthCache } from '../middleware/auth';
import { authorize, normalizeRole } from '../middleware/rbac';
import { broadcastServerChange } from '../services/realtimeSync';
import { logAuditFromRequest } from '../services/auditService';
import {
  deleteAuthSessionsByUserId,
  incrementUserTokenVersion,
  restoreUserPasswordAndTokenVersion,
  syncSupabaseUserPassword,
} from '../services/sessionSecurity';
import { sanitizeSafeMediaUrl } from '../utils/securityHelpers';

const router = Router();

const STAFF_DIRECTORY_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
  'INVENTORY_MANAGER',
  'ACCOUNTANT',
];

const VALID_USER_ROLES = new Set([...STAFF_DIRECTORY_ROLES, 'CUSTOMER']);

const ADMIN_SAFE_USER_COLUMNS =
  'id, email, username, name, role, phoneNumber, department, address, profileImage, branchId, accountStatus, isActive, emailVerified, twoFactorEnabled, twoFactorType, lastLoginAt, createdAt, updatedAt';

const STAFF_DIRECTORY_COLUMNS =
  'id, username, name, role, department, profileImage, branchId, accountStatus, isActive';

// 1. GET /api/users & GET /api/staff (Staff roles only — CUSTOMER blocked; non-admin receives assignment-safe projection)
router.get('/', authenticate, authorize(STAFF_DIRECTORY_ROLES), async (req: AuthRequest, res: Response) => {
  try {
    const callerRole = normalizeRole(req.user!.role);
    const isAdminOrSuperAdmin = callerRole === 'SUPER_ADMIN' || callerRole === 'ADMIN';
    const selectCols = isAdminOrSuperAdmin ? ADMIN_SAFE_USER_COLUMNS : STAFF_DIRECTORY_COLUMNS;

    const { data: users, error } = await supabaseAdmin
      .from('User')
      .select(selectCols)
      .is('deletedAt', null)
      .order('name', { ascending: true });

    if (error) {
      console.error('[USERS GET ERROR]', error);
      return res.status(500).json({ error: 'Failed to fetch staff directory.' });
    }

    const sanitizedUsers = (users || []).map((u: any) => ({
      ...u,
      profileImage: u.profileImage ? sanitizeSafeMediaUrl(u.profileImage) : null,
    }));

    return res.json(sanitizedUsers);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to fetch staff members.' });
  }
});

// 1b. GET /api/users/staff (Minimal active staff list for technician/transfer selectors)
router.get('/staff', authenticate, authorize(STAFF_DIRECTORY_ROLES), async (_req: AuthRequest, res: Response) => {
  try {
    const { data: users, error } = await supabaseAdmin
      .from('User')
      .select(STAFF_DIRECTORY_COLUMNS)
      .is('deletedAt', null)
      .eq('isActive', true)
      .neq('role', 'CUSTOMER')
      .order('name', { ascending: true });

    if (error) {
      console.error('[USERS STAFF GET ERROR]', error);
      return res.status(500).json({ error: 'Failed to fetch staff list.' });
    }

    const sanitizedStaff = (users || []).map((u: any) => ({
      ...u,
      profileImage: u.profileImage ? sanitizeSafeMediaUrl(u.profileImage) : null,
    }));

    return res.json(sanitizedStaff);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to fetch staff list.' });
  }
});

// 2. POST /api/users (Create Staff Member)
router.post('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const {
      name,
      email,
      password,
      role = 'RECEPTIONIST',
      phoneNumber,
      department,
      address,
      profileImage,
      branchId,
      twoFactorEnabled = true,
    } = req.body;

    if (!name || !email) {
      return res.status(400).json({ error: 'Name and email are required to create a staff member.' });
    }

    let safeProfileImage: string | null = null;
    if (profileImage !== undefined && profileImage !== null && String(profileImage).trim() !== '') {
      safeProfileImage = sanitizeSafeMediaUrl(profileImage);
      if (!safeProfileImage) {
        return res.status(400).json({ error: 'Invalid or unsafe profile image URL.' });
      }
    }

    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'A strong password of at least 8 characters is required.' });
    }

    const callerRole = normalizeRole(req.user!.role);
    const normalizedEmail = String(email).toLowerCase().trim();
    const normalizedTargetRole = normalizeRole(String(role || 'RECEPTIONIST'));

    if (!VALID_USER_ROLES.has(normalizedTargetRole)) {
      return res.status(400).json({ error: 'Invalid role specified.' });
    }

    if (normalizedTargetRole === 'SUPER_ADMIN' && callerRole !== 'SUPER_ADMIN') {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_PRIVILEGE_ESCALATION',
        resource: 'User',
        status: 'DENIED',
        details: {
          reason: 'ADMIN attempted to create a SUPER_ADMIN account.',
          targetEmail: normalizedEmail,
          attemptedRole: normalizedTargetRole,
        },
      }).catch(() => {});
      return res.status(403).json({ error: 'Only a Super Admin can create a Super Admin account.' });
    }

    // Check if user already exists in public.User
    const { data: existingUsers } = await supabaseAdmin
      .from('User')
      .select('id, email, deletedAt')
      .eq('email', normalizedEmail)
      .limit(1);

    if (existingUsers && existingUsers.length > 0) {
      const existing = existingUsers[0];
      if (!existing.deletedAt) {
        return res.status(400).json({ error: 'A staff member with this email already exists.' });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let userId = uuidv4();
    let supabaseUid: string | null = null;

    // Create in Supabase Auth
    try {
      const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { name: String(name).trim(), role: normalizedTargetRole },
      });

      if (!authErr && authUser?.user) {
        userId = authUser.user.id;
        supabaseUid = authUser.user.id;
      }
    } catch (authCreateErr) {
      console.warn('[AUTH CREATE NOTICE]', authCreateErr);
    }

    const newStaff = {
      id: userId,
      supabaseUid: supabaseUid || null,
      email: normalizedEmail,
      name: String(name).trim(),
      password: passwordHash,
      role: normalizedTargetRole,
      phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
      department: department ? String(department).trim() : null,
      address: address ? String(address).trim() : null,
      profileImage: safeProfileImage,
      branchId: branchId || null,
      accountStatus: 'ACTIVE',
      isActive: true,
      emailVerified: true,
      twoFactorEnabled: Boolean(twoFactorEnabled),
      twoFactorType: 'EMAIL',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const { data: insertedUser, error: insertErr } = await supabaseAdmin
      .from('User')
      .insert([newStaff])
      .select(ADMIN_SAFE_USER_COLUMNS)
      .single();

    if (insertErr) {
      console.error('[STAFF INSERT ERROR]', insertErr);
      return res.status(500).json({ error: 'Failed to create staff member profile.' });
    }

    await logAuditFromRequest(req, {
      action: 'STAFF_CREATED',
      resource: 'User',
      resourceId: insertedUser.id,
      status: 'SUCCESS',
      details: {
        email: insertedUser.email,
        name: insertedUser.name,
        role: insertedUser.role,
        department: insertedUser.department,
      },
      newValue: {
        email: insertedUser.email,
        name: insertedUser.name,
        role: insertedUser.role,
        accountStatus: insertedUser.accountStatus,
        isActive: insertedUser.isActive,
      },
    });

    await broadcastServerChange('User', 'CREATE', insertedUser.id, {
      id: insertedUser.id,
      updatedAt: insertedUser.updatedAt,
    });

    return res.status(201).json(insertedUser);
  } catch (err: any) {
    console.error('[CREATE USER ERROR]', err);
    return res.status(500).json({ error: 'Failed to create staff account.' });
  }
});

// 3. PATCH /api/users/:id (Update Staff Profile or Role)
router.patch('/:id', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      name,
      username,
      role,
      phoneNumber,
      department,
      address,
      profileImage,
      branchId,
      accountStatus,
      isActive,
      password,
      currentPassword,
      twoFactorEnabled,
      emailVerified,
    } = req.body;

    const callerRole = normalizeRole(req.user!.role);
    const isSelf = req.user!.id === id;
    const callerIsSuperAdmin = callerRole === 'SUPER_ADMIN';
    const callerIsAdmin = callerRole === 'ADMIN';
    const isSuperAdminOrAdmin = callerIsSuperAdmin || callerIsAdmin;

    if (!isSelf && !isSuperAdminOrAdmin) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_USER_MUTATION',
        resource: 'User',
        resourceId: id,
        status: 'DENIED',
        details: { reason: 'Caller is neither the user nor an administrator.', targetUserId: id },
      }).catch(() => {});
      return res.status(403).json({ error: 'You are not authorized to modify this user account.' });
    }

    const { data: existingUser } = await supabaseAdmin
      .from('User')
      .select('id, email, name, role, department, phoneNumber, accountStatus, isActive, twoFactorEnabled, password, supabaseUid')
      .eq('id', id)
      .is('deletedAt', null)
      .maybeSingle();

    if (!existingUser) {
      return res.status(404).json({ error: 'Staff member not found.' });
    }

    const targetCurrentRole = normalizeRole(existingUser.role);
    if (targetCurrentRole === 'SUPER_ADMIN' && !callerIsSuperAdmin) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_PRIVILEGE_ESCALATION',
        resource: 'User',
        resourceId: id,
        status: 'DENIED',
        details: { reason: 'Non-SuperAdmin attempted to modify a SUPER_ADMIN account.', targetUserId: id },
      }).catch(() => {});
      return res.status(403).json({ error: 'Only a Super Admin can modify a Super Admin account.' });
    }

    const updatePayload: any = {
      updatedAt: new Date().toISOString(),
    };

    if (name !== undefined) updatePayload.name = String(name).trim();
    if (phoneNumber !== undefined) updatePayload.phoneNumber = phoneNumber ? String(phoneNumber).trim() : null;
    if (department !== undefined) updatePayload.department = department ? String(department).trim() : null;
    if (address !== undefined) updatePayload.address = address ? String(address).trim() : null;
    if (profileImage !== undefined) {
      const trimmedImage = profileImage ? String(profileImage).trim() : '';
      if (!trimmedImage) {
        updatePayload.profileImage = null;
      } else {
        const safeImage = sanitizeSafeMediaUrl(trimmedImage);
        if (!safeImage) {
          return res.status(400).json({ error: 'Invalid or unsafe profile image URL.' });
        }
        updatePayload.profileImage = safeImage;
      }
    }
    if (branchId !== undefined) updatePayload.branchId = branchId || null;

    if (username !== undefined) {
      const normalizedUsername = username ? String(username).trim().toLowerCase() : null;
      if (normalizedUsername) {
        const { data: conflict } = await supabaseAdmin
          .from('User')
          .select('id')
          .ilike('username', normalizedUsername)
          .neq('id', id)
          .is('deletedAt', null)
          .limit(1);
        if (conflict && conflict.length > 0) {
          return res.status(409).json({ error: 'Username is already taken by another staff member.' });
        }
      }
      updatePayload.username = normalizedUsername;
    }

    // Role, accountStatus, isActive, 2FA toggle, emailVerified can only be changed by Admin/SuperAdmin
    if (role !== undefined) {
      if (!isSuperAdminOrAdmin) {
        return res.status(403).json({ error: 'Only administrators can change account roles.' });
      }
      const nextRole = normalizeRole(String(role));
      if (!VALID_USER_ROLES.has(nextRole)) {
        return res.status(400).json({ error: 'Invalid role specified.' });
      }
      if (nextRole === 'SUPER_ADMIN' && !callerIsSuperAdmin) {
        logAuditFromRequest(req, {
          action: 'UNAUTHORIZED_PRIVILEGE_ESCALATION',
          resource: 'User',
          resourceId: id,
          status: 'DENIED',
          details: { reason: 'ADMIN attempted to promote user to SUPER_ADMIN.', targetUserId: id },
        }).catch(() => {});
        return res.status(403).json({ error: 'Only a Super Admin can assign the SUPER_ADMIN role.' });
      }
      if (isSelf && !callerIsSuperAdmin && nextRole !== targetCurrentRole) {
        return res.status(403).json({ error: 'You cannot modify your own role.' });
      }
      updatePayload.role = nextRole;
    }

    if (isSuperAdminOrAdmin) {
      if (accountStatus !== undefined) updatePayload.accountStatus = accountStatus;
      if (isActive !== undefined) updatePayload.isActive = Boolean(isActive);
      if (twoFactorEnabled !== undefined) {
        const next2fa = Boolean(twoFactorEnabled);
        if (isSelf && next2fa === false) {
          if (typeof currentPassword !== 'string' || !existingUser.password || !(await bcrypt.compare(currentPassword, existingUser.password))) {
            return res.status(403).json({ error: 'Current password verification is required to disable your own 2FA.' });
          }
        }
        updatePayload.twoFactorEnabled = next2fa;
      }
      if (emailVerified !== undefined) updatePayload.emailVerified = Boolean(emailVerified);
    }

    let passwordUpdated = false;
    if (password !== undefined && password !== '') {
      if (typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      }
      // Self-service password changes must verify currentPassword (admin resetting another user's password is allowed)
      if (isSelf) {
        if (typeof currentPassword !== 'string' || !existingUser.password) {
          return res.status(400).json({ error: 'Current password is required to change your own password.' });
        }
        const validCurrent = await bcrypt.compare(currentPassword, existingUser.password);
        if (!validCurrent) {
          return res.status(401).json({ error: 'Current password is incorrect.' });
        }
      } else if (!isSuperAdminOrAdmin) {
        return res.status(403).json({ error: 'You are not authorized to change this user password.' });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      updatePayload.password = passwordHash;
      passwordUpdated = true;
    }

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('User')
      .update(updatePayload)
      .eq('id', id)
      .select(ADMIN_SAFE_USER_COLUMNS)
      .single();

    if (updateErr) {
      console.error('[USER UPDATE ERROR]', updateErr);
      return res.status(500).json({ error: 'Failed to update user profile.' });
    }

    // Synchronize Supabase Auth password when user has a linked supabaseUid; rollback local hash on failure
    if (passwordUpdated && existingUser.supabaseUid) {
      const syncResult = await syncSupabaseUserPassword(existingUser.supabaseUid, password);
      if (!syncResult.ok) {
        await restoreUserPasswordAndTokenVersion(id, existingUser.password);
        await logAuditFromRequest(req, {
          action: 'PASSWORD_SYNC_FAILED',
          resource: 'User',
          resourceId: id,
          status: 'FAILED',
          details: { targetEmail: existingUser.email, reason: (syncResult as { error?: string }).error },
        }).catch(() => {});
        return res.status(502).json({
          error: 'Failed to synchronize password with authentication provider. Password update was rolled back.',
        });
      }
    }

    const roleChanged = Boolean(updatePayload.role && updatePayload.role !== existingUser.role);
    const deactivatedOrSuspended =
      updatePayload.isActive === false ||
      updatePayload.accountStatus === 'DISABLED' ||
      updatePayload.accountStatus === 'REJECTED' ||
      updatePayload.accountStatus === 'SUSPENDED';

    if (passwordUpdated || roleChanged || deactivatedOrSuspended) {
      await incrementUserTokenVersion(id);
      const { error: sessDelErr } = await deleteAuthSessionsByUserId(id);
      if (sessDelErr) {
        console.error('[SESSION REVOKE ERROR]', sessDelErr);
      }
    }

    if (updatePayload.role && updatePayload.role !== existingUser.role) {
      await logAuditFromRequest(req, {
        action: 'STAFF_ROLE_CHANGED',
        resource: 'User',
        resourceId: id,
        status: 'SUCCESS',
        details: { targetEmail: existingUser.email, targetName: existingUser.name, oldRole: existingUser.role, newRole: updatePayload.role },
        previousValue: { role: existingUser.role },
        newValue: { role: updatePayload.role },
      });
    }

    if ((updatePayload.accountStatus && updatePayload.accountStatus !== existingUser.accountStatus) ||
        (updatePayload.isActive !== undefined && updatePayload.isActive !== existingUser.isActive)) {
      await logAuditFromRequest(req, {
        action: 'STAFF_STATUS_CHANGED',
        resource: 'User',
        resourceId: id,
        status: 'SUCCESS',
        details: { targetEmail: existingUser.email, oldStatus: existingUser.accountStatus, newStatus: updatePayload.accountStatus, oldActive: existingUser.isActive, newActive: updatePayload.isActive },
        previousValue: { accountStatus: existingUser.accountStatus, isActive: existingUser.isActive },
        newValue: { accountStatus: updated.accountStatus, isActive: updated.isActive },
      });
    }

    await logAuditFromRequest(req, {
      action: 'STAFF_UPDATED',
      resource: 'User',
      resourceId: id,
      status: 'SUCCESS',
      details: { targetEmail: existingUser.email, changedFields: Object.keys(updatePayload).filter(k => k !== 'updatedAt' && k !== 'password') },
      previousValue: { name: existingUser.name, role: existingUser.role, department: existingUser.department, phoneNumber: existingUser.phoneNumber },
      newValue: { name: updated.name, role: updated.role, department: updated.department, phoneNumber: updated.phoneNumber },
    });

    invalidateAuthCache(id);
    await broadcastServerChange('User', 'UPDATE', id, { id: updated.id, updatedAt: updated.updatedAt });

    return res.json(updated);
  } catch (err: any) {
    console.error('[USER UPDATE ERROR]', err);
    return res.status(500).json({ error: 'Failed to update staff record.' });
  }
});

// 4. PATCH /api/users/:id/2fa & POST /api/users/:id/2fa (Admin/SuperAdmin only; SuperAdmin targets restricted to SuperAdmin)
const handle2FAToggle = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const callerRole = normalizeRole(req.user!.role);
    const isSelf = req.user!.id === id;
    const callerIsSuperAdmin = callerRole === 'SUPER_ADMIN';

    const { data: targetUser } = await supabaseAdmin
      .from('User')
      .select('id, email, role, twoFactorEnabled, password')
      .eq('id', id)
      .is('deletedAt', null)
      .maybeSingle();

    if (!targetUser) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (normalizeRole(targetUser.role) === 'SUPER_ADMIN' && !callerIsSuperAdmin) {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_PRIVILEGE_ESCALATION',
        resource: 'User',
        resourceId: id,
        status: 'DENIED',
        details: { reason: 'Non-SuperAdmin attempted to modify SUPER_ADMIN 2FA settings.', targetUserId: id },
      }).catch(() => {});
      return res.status(403).json({ error: 'Only a Super Admin can modify 2FA settings for a Super Admin account.' });
    }

    const { enabled, twoFactorEnabled, currentPassword } = req.body || {};
    const isEnabled = enabled !== undefined ? Boolean(enabled) : Boolean(twoFactorEnabled);

    // Require currentPassword verification when an administrator disables their own 2FA
    if (isSelf && !isEnabled) {
      if (typeof currentPassword !== 'string' || !targetUser.password || !(await bcrypt.compare(currentPassword, targetUser.password))) {
        return res.status(403).json({ error: 'Current password verification is required to disable your own 2FA.' });
      }
    }

    const { data: updated, error } = await supabaseAdmin
      .from('User')
      .update({
        twoFactorEnabled: isEnabled,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', id)
      .select(ADMIN_SAFE_USER_COLUMNS)
      .single();

    if (error) {
      return res.status(500).json({ error: 'Failed to update 2FA configuration.' });
    }

    invalidateAuthCache(id);
    await broadcastServerChange('User', 'UPDATE', id, { id: updated.id, updatedAt: updated.updatedAt });

    await logAuditFromRequest(req, {
      action: 'STAFF_2FA_TOGGLED',
      resource: 'User',
      resourceId: id,
      status: 'SUCCESS',
      details: { email: updated.email, twoFactorEnabled: isEnabled },
      previousValue: { twoFactorEnabled: !isEnabled },
      newValue: { twoFactorEnabled: isEnabled },
    });

    return res.json({ success: true, message: `2FA ${isEnabled ? 'enabled' : 'disabled'} successfully.`, user: updated });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to toggle 2FA.' });
  }
};

router.patch('/:id/2fa', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handle2FAToggle);
router.post('/:id/2fa', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handle2FAToggle);
router.patch('/:id/toggle-2fa', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handle2FAToggle);
router.post('/:id/toggle-2fa', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handle2FAToggle);

// 5. POST /api/users/:id/verify-email
const handleDirectVerifyEmail = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: targetUser } = await supabaseAdmin
      .from('User')
      .select('id, role')
      .eq('id', id)
      .is('deletedAt', null)
      .maybeSingle();

    if (!targetUser) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (normalizeRole(targetUser.role) === 'SUPER_ADMIN' && normalizeRole(req.user!.role) !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only a Super Admin can modify a Super Admin account.' });
    }

    const { data: updated, error } = await supabaseAdmin
      .from('User')
      .update({
        emailVerified: true,
        accountStatus: 'ACTIVE',
        updatedAt: new Date().toISOString(),
      })
      .eq('id', id)
      .select(ADMIN_SAFE_USER_COLUMNS)
      .single();

    if (error) {
      return res.status(500).json({ error: 'Failed to verify staff email.' });
    }

    invalidateAuthCache(id);
    await broadcastServerChange('User', 'UPDATE', id, { id: updated.id, updatedAt: updated.updatedAt });

    await logAuditFromRequest(req, {
      action: 'STAFF_EMAIL_VERIFIED',
      resource: 'User',
      resourceId: id,
      status: 'SUCCESS',
      details: { email: updated.email },
      newValue: { emailVerified: true, accountStatus: 'ACTIVE' },
    });

    return res.json({ success: true, message: 'Email directly verified successfully.', user: updated });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to verify email.' });
  }
};

router.post('/:id/verify-email', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handleDirectVerifyEmail);
router.patch('/:id/verify-email', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handleDirectVerifyEmail);
router.post('/:id/direct-verify-email', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handleDirectVerifyEmail);
router.patch('/:id/direct-verify-email', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handleDirectVerifyEmail);

// 6. DELETE /api/users/:id (Soft-Delete Staff Account)
router.delete('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    if (req.user!.id === id) {
      return res.status(400).json({ error: 'You cannot delete your own account.' });
    }

    const { data: user } = await supabaseAdmin.from('User').select('role, email').eq('id', id).single();
    if (!user) {
      return res.status(404).json({ error: 'Staff member not found.' });
    }
    if (normalizeRole(user.role) === 'SUPER_ADMIN' && normalizeRole(req.user!.role) !== 'SUPER_ADMIN') {
      logAuditFromRequest(req, {
        action: 'UNAUTHORIZED_USER_MUTATION',
        resource: 'User',
        resourceId: id,
        status: 'DENIED',
        details: { reason: 'Only a Super Admin can delete another Super Admin.', targetRole: user.role },
      }).catch(() => {});
      return res.status(403).json({ error: 'Only a Super Admin can delete another Super Admin.' });
    }

    const { error } = await supabaseAdmin
      .from('User')
      .update({
        deletedAt: new Date().toISOString(),
        isActive: false,
        accountStatus: 'DISABLED',
      })
      .eq('id', id);

    if (error) {
      return res.status(500).json({ error: 'Failed to remove staff member.' });
    }

    // Increment tokenVersion and revoke all active sessions for the deleted user
    await incrementUserTokenVersion(id);
    const { error: delSessErr } = await deleteAuthSessionsByUserId(id);
    if (delSessErr) {
      console.error('[DELETE USER SESSION REVOKE ERROR]', delSessErr);
    }

    await logAuditFromRequest(req, {
      action: 'STAFF_DELETED',
      resource: 'User',
      resourceId: id,
      status: 'SUCCESS',
      details: { deletedEmail: user?.email, deletedRole: user?.role },
      previousValue: { email: user?.email, role: user?.role, isActive: true, accountStatus: 'ACTIVE' },
      newValue: { isActive: false, accountStatus: 'DISABLED' },
    });

    invalidateAuthCache(id);
    await broadcastServerChange('User', 'DELETE', id);

    return res.json({ success: true, message: 'Staff member account safely deactivated.' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete staff member.' });
  }
});

export default router;

