import React from 'react';
import { Badge } from '@/components/ui/badge';
import { 
  ShieldAlert, 
  ShieldCheck, 
  Briefcase, 
  Wrench, 
  UserCheck, 
  BarChart3, 
  Package, 
  User,
  LucideIcon
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { normalizeRole, formatRoleLabel } from '@/lib/roles';
import { Tooltip } from '@/components/ui/tooltip';

export interface RoleTierInfo {
  tierNumber: number;
  tierName: string;
  roleLabel: string;
  badgeClass: string;
  icon: LucideIcon;
  description: string;
}

const SUPER_ADMIN_BADGE_CLASS = 'bg-[var(--ink)] text-[var(--surface)] border-transparent';
const ADMIN_BADGE_CLASS = 'bg-[var(--brand-soft)] text-[var(--brand)] border-transparent';
const STAFF_BADGE_CLASS = 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]';

export function getRoleTierDetails(role?: string): RoleTierInfo {
  const r = normalizeRole(role);
  switch (r) {
    case 'SUPER_ADMIN':
      return {
        tierNumber: 1,
        tierName: 'Tier 1 • Executive',
        roleLabel: 'Super Admin',
        badgeClass: SUPER_ADMIN_BADGE_CLASS,
        icon: ShieldAlert,
        description: 'Complete platform governance, database & system audit authority',
      };
    case 'ADMIN':
      return {
        tierNumber: 2,
        tierName: 'Tier 2 • Administration',
        roleLabel: 'Admin',
        badgeClass: ADMIN_BADGE_CLASS,
        icon: ShieldCheck,
        description: 'Operations management, staff oversight and communications command',
      };
    case 'MANAGER':
      return {
        tierNumber: 2,
        tierName: 'Tier 2 • Operations',
        roleLabel: 'Manager',
        badgeClass: STAFF_BADGE_CLASS,
        icon: Briefcase,
        description: 'Workshop workflow, technician allocation and revenue control',
      };
    case 'HEAD_TECHNICIAN':
      return {
        tierNumber: 3,
        tierName: 'Tier 3 • Technical Lead',
        roleLabel: 'Head Technician',
        badgeClass: STAFF_BADGE_CLASS,
        icon: Wrench,
        description: 'Master bench diagnostics, quality assurance and work transfers',
      };
    case 'LEAD_TECHNICIAN':
      return {
        tierNumber: 3,
        tierName: 'Tier 3 • Senior Bench',
        roleLabel: 'Lead Technician',
        badgeClass: STAFF_BADGE_CLASS,
        icon: Wrench,
        description: 'Advanced device repairs, diagnostic bench and revenue insight',
      };
    case 'TECHNICIAN':
    case 'TECHNICAL_ASSISTANT':
      return {
        tierNumber: 4,
        tierName: 'Tier 4 • Diagnostic Bench',
        roleLabel: 'Technician',
        badgeClass: STAFF_BADGE_CLASS,
        icon: Wrench,
        description: 'Device repairs, parts consumption and status execution',
      };
    case 'RECEPTIONIST':
      return {
        tierNumber: 5,
        tierName: 'Tier 5 • Front Desk',
        roleLabel: 'Receptionist',
        badgeClass: STAFF_BADGE_CLASS,
        icon: UserCheck,
        description: 'Customer intake, repair onboarding, SMS dispatch and dispatch tracking',
      };
    case 'ACCOUNTANT':
      return {
        tierNumber: 6,
        tierName: 'Tier 6 • Finance Specialist',
        roleLabel: 'Accountant',
        badgeClass: STAFF_BADGE_CLASS,
        icon: BarChart3,
        description: 'Financial ledger, payment reconciliation and revenue audit',
      };
    case 'INVENTORY_MANAGER':
      return {
        tierNumber: 6,
        tierName: 'Tier 6 • Stock Specialist',
        roleLabel: 'Inventory Manager',
        badgeClass: STAFF_BADGE_CLASS,
        icon: Package,
        description: 'Parts inventory, catalog stock and procurement tracking',
      };
    case 'CUSTOMER':
      return {
        tierNumber: 7,
        tierName: 'Customer Portal',
        roleLabel: 'Customer',
        badgeClass: STAFF_BADGE_CLASS,
        icon: User,
        description: 'Customer repair tracking and warranty portal',
      };
    case 'USER':
      return {
        tierNumber: 7,
        tierName: 'Standard User',
        roleLabel: 'User',
        badgeClass: STAFF_BADGE_CLASS,
        icon: User,
        description: 'Authenticated MTS Lab dashboard user',
      };
    default:
      return {
        tierNumber: 7,
        tierName: 'Staff Member',
        roleLabel: formatRoleLabel(role),
        badgeClass: STAFF_BADGE_CLASS,
        icon: User,
        description: 'Authenticated staff member',
      };
  }
}

export function RoleTierBadge({
  role,
  showTierNumber = true,
  className,
}: {
  role?: string;
  showTierNumber?: boolean;
  className?: string;
}) {
  const info = getRoleTierDetails(role);
  const Icon = info.icon;

  return (
    <div className={cn('inline-flex items-center gap-1.5', className)}>
      <Tooltip content={info.description} side="top" maxWidth="280px">
        <Badge
          variant="outline"
          className={cn(
            'text-[11px] font-medium px-2.5 py-0.5 rounded-full border flex items-center gap-1.5 shrink-0 select-none',
            info.badgeClass
          )}
        >
          <Icon className="w-3 h-3 shrink-0" />
          <span>{info.roleLabel}</span>
        </Badge>
      </Tooltip>
      {showTierNumber && (
        <span className="text-[11px] font-medium text-[var(--ink-2)] whitespace-nowrap">
          T{info.tierNumber}
        </span>
      )}
    </div>
  );
}
