export const CANONICAL_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'HEAD_TECHNICIAN',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
  'RECEPTIONIST',
  'ACCOUNTANT',
  'INVENTORY_MANAGER',
  'USER',
  'CUSTOMER',
] as const;

export type CanonicalRole = (typeof CANONICAL_ROLES)[number] | string;

export const TECHNICIAN_ROLES = [
  'TECHNICIAN',
  'LEAD_TECHNICIAN',
  'HEAD_TECHNICIAN',
  'TECHNICAL_ASSISTANT',
] as const;

export const LEAD_TECHNICIAN_ROLES = [
  'LEAD_TECHNICIAN',
  'HEAD_TECHNICIAN',
] as const;

export const MANAGEMENT_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
] as const;

/**
 * Normalizes any role identifier across casing, whitespace, hyphens, and legacy aliases.
 * Matches backend normalizeRole semantics while preserving HEAD_TECHNICIAN vs LEAD_TECHNICIAN
 * distinctions for frontend badge/label clarity.
 */
export function normalizeRole(role?: string | null): string {
  if (!role) return '';
  const cleaned = String(role).trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (cleaned === 'SUPERADMIN') return 'SUPER_ADMIN';
  if (cleaned === 'LEADTECHNICIAN') return 'LEAD_TECHNICIAN';
  if (cleaned === 'HEADTECHNICIAN') return 'HEAD_TECHNICIAN';
  if (cleaned === 'TECHNICALASSISTANT') return 'TECHNICAL_ASSISTANT';
  if (cleaned === 'INVENTORYMANAGER') return 'INVENTORY_MANAGER';
  return cleaned;
}

export function isTechnicianRole(role?: string | null): boolean {
  const normalized = normalizeRole(role);
  return (TECHNICIAN_ROLES as readonly string[]).includes(normalized);
}

export function isLeadTechnicianRole(role?: string | null): boolean {
  const normalized = normalizeRole(role);
  return (LEAD_TECHNICIAN_ROLES as readonly string[]).includes(normalized);
}

export function isSuperAdminRole(role?: string | null): boolean {
  return normalizeRole(role) === 'SUPER_ADMIN';
}

export function isManagementRole(role?: string | null): boolean {
  const normalized = normalizeRole(role);
  return (MANAGEMENT_ROLES as readonly string[]).includes(normalized);
}

export function hasAnyRole(role: string | null | undefined, allowedRoles: readonly string[]): boolean {
  const normalized = normalizeRole(role);
  if (!normalized) return false;
  return allowedRoles.some((allowed) => normalizeRole(allowed) === normalized);
}

export function formatRoleLabel(role?: string | null): string {
  const normalized = normalizeRole(role);
  if (!normalized) return 'Staff';
  return normalized.replace(/_/g, ' ');
}
