import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, AuthRequest, invalidateAuthCache } from '../middleware/auth';
import { authorize, normalizeRole } from '../middleware/rbac';
import { broadcastServerChange } from '../services/realtimeSync';
import { logAudit, logAuditFromRequest } from '../services/auditService';

const router = Router();

// 1. GET /api/users & GET /api/staff
router.get('/', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { data: users, error } = await supabaseAdmin
      .from('User')
      .select('id, email, username, name, role, phoneNumber, department, address, profileImage, branchId, accountStatus, isActive, emailVerified, twoFactorEnabled, twoFactorType, lastLoginAt, createdAt, updatedAt')
      .is('deletedAt', null)
      .order('name', { ascending: true });

    if (error) {
      console.error('[USERS GET ERROR]', error);
      return res.status(500).json({ error: 'Failed to fetch staff directory.' });
    }

    return res.json(users || []);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to fetch staff members.' });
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
      branchId,
      twoFactorEnabled = true,
    } = req.body;

    if (!name || !email) {
      return res.status(400).json({ error: 'Name and email are required to create a staff member.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const normalizedTargetRole = normalizeRole(role);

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

    const defaultPassword = password || 'MtsLab@2026';
    const passwordHash = await bcrypt.hash(defaultPassword, 10);
    let userId = uuidv4();
    let supabaseUid: string | null = null;

    // Create in Supabase Auth
    try {
      const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password: defaultPassword,
        email_confirm: true,
        user_metadata: { name, role: normalizedTargetRole },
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
      supabaseUid: supabaseUid || userId,
      email: normalizedEmail,
      name: name.trim(),
      password: passwordHash,
      role: normalizedTargetRole,
      phoneNumber: phoneNumber ? phoneNumber.trim() : null,
      department: department ? department.trim() : null,
      address: address ? address.trim() : null,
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
      .select('*')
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

    await broadcastServerChange('User', 'CREATE', insertedUser.id, insertedUser);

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
      twoFactorEnabled,
      emailVerified,
    } = req.body;

    const callerRole = normalizeRole(req.user!.role);
    const isSelf = req.user!.id === id;
    const isSuperAdminOrAdmin = callerRole === 'SUPER_ADMIN' || callerRole === 'ADMIN';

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
      .select('*')
      .eq('id', id)
      .maybeSingle();

    const updatePayload: any = {
      updatedAt: new Date().toISOString(),
    };

    if (name !== undefined) updatePayload.name = String(name).trim();
    if (phoneNumber !== undefined) updatePayload.phoneNumber = phoneNumber ? String(phoneNumber).trim() : null;
    if (department !== undefined) updatePayload.department = department ? String(department).trim() : null;
    if (address !== undefined) updatePayload.address = address ? String(address).trim() : null;
    if (profileImage !== undefined) updatePayload.profileImage = profileImage ? String(profileImage).trim() : null;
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

    // Role, accountStatus, isActive, 2FA toggle can only be changed by Admin/SuperAdmin
    if (isSuperAdminOrAdmin) {
      if (role !== undefined) updatePayload.role = normalizeRole(role);
      if (accountStatus !== undefined) updatePayload.accountStatus = accountStatus;
      if (isActive !== undefined) updatePayload.isActive = Boolean(isActive);
      if (twoFactorEnabled !== undefined) updatePayload.twoFactorEnabled = Boolean(twoFactorEnabled);
      if (emailVerified !== undefined) updatePayload.emailVerified = Boolean(emailVerified);
    }

    if (password) {
      const passwordHash = await bcrypt.hash(password, 10);
      updatePayload.password = passwordHash;

      // Update Supabase Auth if applicable
      try {
        await supabaseAdmin.auth.admin.updateUserById(id, { password });
      } catch (_) {}
    }

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('User')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      console.error('[USER UPDATE ERROR]', updateErr);
      return res.status(500).json({ error: 'Failed to update user profile.' });
    }

    if (updatePayload.role && existingUser && updatePayload.role !== existingUser.role) {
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

    if ((updatePayload.accountStatus && existingUser && updatePayload.accountStatus !== existingUser.accountStatus) ||
        (updatePayload.isActive !== undefined && existingUser && updatePayload.isActive !== existingUser.isActive)) {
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
      details: { targetEmail: existingUser?.email, changedFields: Object.keys(updatePayload).filter(k => k !== 'updatedAt') },
      previousValue: existingUser ? { name: existingUser.name, role: existingUser.role, department: existingUser.department, phoneNumber: existingUser.phoneNumber } : undefined,
      newValue: { name: updated.name, role: updated.role, department: updated.department, phoneNumber: updated.phoneNumber },
    });

    const { password: _pw, ...safeUpdated } = updated;
    invalidateAuthCache(id);
    await broadcastServerChange('User', 'UPDATE', id, safeUpdated);

    return res.json(safeUpdated);
  } catch (err: any) {
    console.error('[USER UPDATE ERROR]', err);
    return res.status(500).json({ error: 'Failed to update staff record.' });
  }
});

// 4. PATCH /api/users/:id/2fa & POST /api/users/:id/2fa
const handle2FAToggle = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const callerRole = normalizeRole(req.user!.role);
    const isSelf = req.user!.id === id;
    const isSuperAdminOrAdmin = callerRole === 'SUPER_ADMIN' || callerRole === 'ADMIN';

    if (!isSelf && !isSuperAdminOrAdmin) {
      return res.status(403).json({ error: 'You are not authorized to modify 2FA settings for this account.' });
    }

    const { enabled, twoFactorEnabled } = req.body;
    const isEnabled = enabled !== undefined ? Boolean(enabled) : Boolean(twoFactorEnabled);

    const { data: updated, error } = await supabaseAdmin
      .from('User')
      .update({
        twoFactorEnabled: isEnabled,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      return res.status(500).json({ error: 'Failed to update 2FA configuration.' });
    }

    await broadcastServerChange('User', 'UPDATE', id, updated);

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

router.patch('/:id/2fa', authenticate, handle2FAToggle);
router.post('/:id/2fa', authenticate, handle2FAToggle);
router.patch('/:id/toggle-2fa', authenticate, handle2FAToggle);
router.post('/:id/toggle-2fa', authenticate, handle2FAToggle);

// 5. POST /api/users/:id/verify-email
const handleDirectVerifyEmail = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { data: updated, error } = await supabaseAdmin
      .from('User')
      .update({
        emailVerified: true,
        accountStatus: 'ACTIVE',
        updatedAt: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      return res.status(500).json({ error: 'Failed to verify staff email.' });
    }

    await broadcastServerChange('User', 'UPDATE', id, updated);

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
    if (user && normalizeRole(user.role) === 'SUPER_ADMIN' && normalizeRole(req.user!.role) !== 'SUPER_ADMIN') {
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
