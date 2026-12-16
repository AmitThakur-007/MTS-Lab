import { supabaseAdmin } from '../config/supabase';
import { AuthenticatedUser } from '../middleware/auth';
import { normalizeRole } from '../middleware/rbac';
import { broadcastServerChange } from './realtimeSync';
import {
  recordProtectedDeletionAudit,
  isProtectedAuditRecord,
  filterProtectedAuditIds,
} from './protectedAuditStorage';

export interface DeletionResult {
  success: boolean;
  message: string;
  deletedCount: number;
  deletedIds?: string[];
  skippedProtectedCount?: number;
  category?: string;
}

export class AuthorizationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = 'AuthorizationError';
    this.statusCode = statusCode;
  }
}

export class NotFoundError extends Error {
  statusCode: number;
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
    this.statusCode = 404;
  }
}

export class ValidationError extends Error {
  statusCode: number;
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
  }
}

export const PROTECTED_OPERATIONAL_ACTION_PREFIXES = [
  'SHOP_',
  'PROMO_',
  'SYSTEM_THEME_',
  'SMS_',
] as const;

export const PROTECTED_OPERATIONAL_EXACT_ACTIONS = new Set([
  'SUPERADMIN_THEME_UPDATE',
  'DOCUMENT_UPLOAD',
  'APPLET_SHARE',
]);

export const PROTECTED_OPERATIONAL_RESOURCE_PREFIXES = [
  'SHOP_',
  'PROMO_',
  'SYSTEM_THEME_',
] as const;

export const PROTECTED_OPERATIONAL_EXACT_RESOURCES = new Set([
  'SystemTheme',
  'SystemThemeConfig',
  'SmsNotification',
  'UploadedDocument',
  'AppletShare',
  'ProtectedAuditEvidence',
  'SERVICE_SLIP',
  'BATTERY_WARRANTY',
]);

/**
 * Identifies operational business records stored historically or audited in AuditLog
 * so log deletion / Clear All Logs never destroys operational business state or trails.
 */
export function isProtectedOperationalAuditLog(record: {
  action?: string | null;
  resource?: string | null;
}): boolean {
  const action = String(record?.action || '').trim().toUpperCase();
  const resourceRaw = String(record?.resource || '').trim();
  const resourceUpper = resourceRaw.toUpperCase();

  if (action) {
    if (PROTECTED_OPERATIONAL_EXACT_ACTIONS.has(action)) {
      return true;
    }
    if (PROTECTED_OPERATIONAL_ACTION_PREFIXES.some((prefix) => action.startsWith(prefix))) {
      return true;
    }
  }

  if (resourceUpper) {
    if (PROTECTED_OPERATIONAL_RESOURCE_PREFIXES.some((prefix) => resourceUpper.startsWith(prefix))) {
      return true;
    }
    for (const protectedRes of PROTECTED_OPERATIONAL_EXACT_RESOURCES) {
      if (protectedRes.toUpperCase() === resourceUpper) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Authoritatively verifies that the authenticated requester holds the SUPER_ADMIN role.
 * Non-Super Admins (Admin, Manager, Receptionist, Technician, Customer) are strictly denied.
 */
export function assertSuperAdmin(user?: AuthenticatedUser): void {
  if (!user || !user.id) {
    throw new AuthorizationError('Authentication required to perform administrative deletion.', 401);
  }

  const role = normalizeRole(user.role);
  if (role !== 'SUPER_ADMIN') {
    throw new AuthorizationError(
      `Permission denied: Only the authorized Super Admin can permanently delete security logs and activity records. Current role: ${user.role || 'UNKNOWN'}.`,
      403
    );
  }
}

/**
 * Permanently delete a single security log or activity timeline record.
 * Allowed ONLY for Super Admin. Strictly protects immutable evidence & operational records.
 */
export async function deleteSingleLogRecord(
  logId: string,
  actor: AuthenticatedUser,
  meta: {
    ipAddress?: string | null;
    userAgent?: string | null;
    reason?: string | null;
    category?: string;
  } = {}
): Promise<DeletionResult> {
  assertSuperAdmin(actor);

  if (!logId || typeof logId !== 'string' || !logId.trim()) {
    throw new ValidationError('A valid log record ID is required for deletion.');
  }

  const cleanId = logId.trim();

  // Safeguard 1: verify if this is protected compliance evidence (cache + DB)
  if (await isProtectedAuditRecord(cleanId)) {
    throw new AuthorizationError(
      'Action prohibited: Protected compliance audit records are immutable and cannot be deleted.',
      403
    );
  }

  // 1. Verify existence and retrieve record details for operational guard & audit evidence
  const { data: existingRecord, error: fetchErr } = await supabaseAdmin
    .from('AuditLog')
    .select('id, action, resource, userId, userName, userEmail, createdAt')
    .eq('id', cleanId)
    .maybeSingle();

  if (fetchErr) {
    console.error('[LOG DELETION DB FETCH ERROR]', fetchErr);
    throw new Error('Database error occurred while verifying the log record.');
  }

  if (!existingRecord) {
    throw new NotFoundError(`Log record '${cleanId}' was not found or has already been deleted.`);
  }

  // Safeguard 2: prevent deletion of protected operational records
  if (isProtectedOperationalAuditLog(existingRecord)) {
    throw new AuthorizationError(
      `Action prohibited: Operational business record (${existingRecord.action} / ${existingRecord.resource}) is protected from audit log deletion.`,
      403
    );
  }

  // 2. Permanently delete from the database
  const { error: deleteErr } = await supabaseAdmin
    .from('AuditLog')
    .delete()
    .eq('id', cleanId);

  if (deleteErr) {
    console.error('[LOG DELETION DB DELETE ERROR]', deleteErr);
    throw new Error(`Failed to delete log record from database: ${deleteErr.message}`);
  }

  // 3. Record in dedicated append-only protected audit stream
  await recordProtectedDeletionAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorName: actor.name,
    actorRole: 'SUPER_ADMIN',
    action: 'PERMANENT_LOG_DELETION',
    targetCategory: meta.category || existingRecord.resource || 'ORDINARY_AUDIT_LOG',
    targetCount: 1,
    targetIds: [cleanId],
    reason: meta.reason || `Single log record (${existingRecord.action}) permanently deleted by Super Admin`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  // 4. Broadcast realtime event so connected dashboards sync immediately
  await broadcastServerChange('AuditLog', 'DELETE', cleanId);

  return {
    success: true,
    message: 'Security log record was permanently deleted.',
    deletedCount: 1,
    deletedIds: [cleanId],
    category: meta.category || existingRecord.resource,
  };
}

/**
 * Permanently delete multiple selected log records in a batch.
 * Allowed ONLY for Super Admin. Filters out protected evidence & operational records.
 */
export async function bulkDeleteLogRecords(
  logIds: string[],
  actor: AuthenticatedUser,
  meta: {
    ipAddress?: string | null;
    userAgent?: string | null;
    reason?: string | null;
    category?: string;
  } = {}
): Promise<DeletionResult> {
  assertSuperAdmin(actor);

  if (!Array.isArray(logIds) || logIds.length === 0) {
    throw new ValidationError('A non-empty list of log record IDs is required for bulk deletion.');
  }

  if (logIds.length > 500) {
    throw new ValidationError('Bulk deletion request exceeds maximum safety limit of 500 records per operation.');
  }

  const cleanIds = Array.from(new Set(logIds.map((id) => String(id).trim()).filter(Boolean)));
  if (cleanIds.length === 0) {
    throw new ValidationError('No valid record IDs provided.');
  }

  // Filter out protected compliance IDs across cache + DB
  const protectedIdSet = await filterProtectedAuditIds(cleanIds);
  const targetIds = cleanIds.filter((id) => !protectedIdSet.has(id));
  if (targetIds.length === 0) {
    throw new AuthorizationError('Action prohibited: Selected records contain only protected immutable audit evidence.', 403);
  }

  // 1. Verify existence and fetch action/resource for operational protection guard
  const { data: existingRecords, error: verifyErr } = await supabaseAdmin
    .from('AuditLog')
    .select('id, action, resource')
    .in('id', targetIds);

  if (verifyErr) {
    console.error('[BULK LOG DELETION VERIFY ERROR]', verifyErr);
    throw new Error('Database error occurred while verifying target records.');
  }

  const foundRecords = existingRecords || [];
  if (foundRecords.length === 0) {
    return {
      success: true,
      message: 'None of the requested log records were found or they were already deleted.',
      deletedCount: 0,
      deletedIds: [],
    };
  }

  const deletableRecords = foundRecords.filter((r) => !isProtectedOperationalAuditLog(r));
  const skippedOperationalCount = foundRecords.length - deletableRecords.length;

  if (deletableRecords.length === 0) {
    throw new AuthorizationError(
      'Action prohibited: Selected records contain only protected operational records that cannot be deleted.',
      403
    );
  }

  const existingIds = deletableRecords.map((r) => r.id);

  // 2. Permanently delete matching non-operational records
  const { error: deleteErr } = await supabaseAdmin
    .from('AuditLog')
    .delete()
    .in('id', existingIds);

  if (deleteErr) {
    console.error('[BULK LOG DELETION EXECUTE ERROR]', deleteErr);
    throw new Error(`Failed to execute bulk deletion: ${deleteErr.message}`);
  }

  // 3. Record in dedicated append-only protected audit stream
  await recordProtectedDeletionAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorName: actor.name,
    actorRole: 'SUPER_ADMIN',
    action: 'PERMANENT_LOG_BULK_DELETION',
    targetCategory: meta.category || 'BULK_SELECTION',
    targetCount: existingIds.length,
    targetIds: existingIds,
    reason: meta.reason || `Bulk deletion of ${existingIds.length} log records executed by Super Admin`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  // 4. Broadcast realtime event for deleted records
  for (const id of existingIds) {
    await broadcastServerChange('AuditLog', 'DELETE', id);
  }

  return {
    success: true,
    message: `Successfully permanently deleted ${existingIds.length} log records.`,
    deletedCount: existingIds.length,
    deletedIds: existingIds,
    skippedProtectedCount: skippedOperationalCount + protectedIdSet.size,
    category: meta.category,
  };
}

/**
 * Clear all ordinary log records within an authorized category or scope.
 * Requires explicit double-confirmation phrase 'PERMANENTLY_DELETE'.
 * Strictly excludes operational records (SHOP_*, PROMO_*, SYSTEM_THEME_*, SMS_*, DOCUMENT_UPLOAD, etc.).
 * Allowed ONLY for Super Admin.
 */
export async function clearLogCategoryRecords(
  scope: {
    category?: string;
    userId?: string;
    startDate?: string;
    endDate?: string;
    confirmPhrase: string;
  },
  actor: AuthenticatedUser,
  meta: {
    ipAddress?: string | null;
    userAgent?: string | null;
    reason?: string | null;
  } = {}
): Promise<DeletionResult> {
  assertSuperAdmin(actor);

  if (!scope.confirmPhrase || scope.confirmPhrase.trim().toUpperCase() !== 'PERMANENTLY_DELETE') {
    throw new ValidationError(
      "Confirmation mismatch: You must provide confirmation phrase 'PERMANENTLY_DELETE' to execute dataset purge."
    );
  }

  const category = (scope.category || 'ALL').toUpperCase().trim();

  // 1. Build targeted query to determine records to delete
  let query: any = supabaseAdmin.from('AuditLog').select('id, action, resource');

  if (category === 'AUTH') {
    query = query.in('action', [
      'LOGIN', 'LOGIN_SUCCESS', 'LOGOUT', '2FA_VERIFY', '2FA_VERIFIED',
      'OTP_VERIFICATION_SUCCESS', 'OTP_VERIFICATION_FAILED', 'OTP_REQUESTED',
      'LOGIN_2FA', 'PASSWORD_RESET', 'FAILED_LOGIN', 'LOGIN_FAILED',
    ]);
  } else if (category === 'SECURITY') {
    query = query.in('action', [
      'FAILED_LOGIN', 'LOGIN_FAILED', 'LOGIN_BLOCKED_DEVICE', 'LOGIN_DISABLED_ACCOUNT',
      'DEVICE_BLOCKED', 'DEVICE_REVOKED', 'DEVICE_UNBLOCKED', 'DEVICE_DELETED',
      'ACCESS_REQUEST_REJECTED', 'ACCESS_REQUEST_APPROVED', 'ACCOUNT_DISABLED',
      'USER_ROLE_CHANGED', 'DATA_PURGED', 'UNAUTHORIZED_ACCESS_ATTEMPT', 'UNAUTHORIZED_USER_MUTATION',
    ]);
  } else if (category === 'DATA_MUTATION') {
    query = query.or('action.ilike.%CREATE%,action.ilike.%UPDATE%,action.ilike.%DELETE%');
  }

  // DB-level exclusion of protected operational prefixes & tags when supported by PostgREST client
  if (typeof query?.not === 'function') {
    query = query
      .not('action', 'like', 'SHOP\\_%')
      .not('action', 'like', 'PROMO\\_%')
      .not('action', 'like', 'SYSTEM\\_THEME\\_%')
      .not('action', 'like', 'SMS\\_%')
      .not('action', 'in', '("SUPERADMIN_THEME_UPDATE","DOCUMENT_UPLOAD","APPLET_SHARE")')
      .not('resource', 'like', 'SHOP\\_%')
      .not('resource', 'like', 'PROMO\\_%')
      .not('resource', 'like', 'SYSTEM\\_THEME\\_%')
      .not('resource', 'in', '("SystemTheme","SystemThemeConfig","SmsNotification","UploadedDocument","AppletShare","ProtectedAuditEvidence")');
  }

  if (scope.userId && scope.userId !== 'ALL') {
    query = query.eq('userId', scope.userId);
  }

  if (scope.startDate) {
    const startIso = scope.startDate.includes('T') ? scope.startDate : `${scope.startDate}T00:00:00.000Z`;
    query = query.gte('createdAt', startIso);
  }

  if (scope.endDate) {
    const endIso = scope.endDate.includes('T') ? scope.endDate : `${scope.endDate}T23:59:59.999Z`;
    query = query.lte('createdAt', endIso);
  }

  // Safe upper limit per purge operation to avoid timeouts
  const { data: matchingRecords, error: fetchErr } = await query.limit(2000);
  if (fetchErr) {
    console.error('[CLEAR LOGS QUERY ERROR]', fetchErr);
    throw new Error('Database error occurred while querying records for purge.');
  }

  const nonOperationalRecords = (matchingRecords || []).filter(
    (r: any) => !isProtectedOperationalAuditLog(r)
  );
  const candidateIds = nonOperationalRecords.map((r: any) => r.id).filter(Boolean);
  const protectedEvidenceIds = await filterProtectedAuditIds(candidateIds);
  const idsToDelete = candidateIds.filter((id: string) => !protectedEvidenceIds.has(id));
  const skippedProtectedCount = (matchingRecords || []).length - idsToDelete.length;

  if (idsToDelete.length === 0) {
    return {
      success: true,
      message: `No deletable ordinary log records found matching scope '${category}'.`,
      deletedCount: 0,
      deletedIds: [],
      skippedProtectedCount,
      category,
    };
  }

  // 2. Delete in batches of 200 for database reliability
  const BATCH_SIZE = 200;
  let totalDeleted = 0;

  for (let i = 0; i < idsToDelete.length; i += BATCH_SIZE) {
    const batch = idsToDelete.slice(i, i + BATCH_SIZE);
    const { error: batchErr } = await supabaseAdmin
      .from('AuditLog')
      .delete()
      .in('id', batch);

    if (batchErr) {
      console.error('[CLEAR LOGS BATCH DELETE ERROR]', batchErr);
      throw new Error(`Failed during batch deletion: ${batchErr.message}`);
    }
    totalDeleted += batch.length;
  }

  // 3. Record in dedicated append-only protected audit stream
  await recordProtectedDeletionAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    actorName: actor.name,
    actorRole: 'SUPER_ADMIN',
    action: 'PERMANENT_LOG_CATEGORY_CLEAR',
    targetCategory: category,
    targetCount: totalDeleted,
    targetIds: idsToDelete.slice(0, 50),
    reason: meta.reason || `Category clear of ${totalDeleted} records in category '${category}' by Super Admin`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  // 4. Broadcast global table update
  await broadcastServerChange('AuditLog', 'DELETE', 'BULK_PURGE');

  return {
    success: true,
    message: `Successfully cleared ${totalDeleted} ordinary log records from '${category}' category.`,
    deletedCount: totalDeleted,
    skippedProtectedCount,
    category,
  };
}
