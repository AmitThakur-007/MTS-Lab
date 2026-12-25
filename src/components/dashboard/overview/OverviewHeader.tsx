import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Wrench,
  Package,
  Truck,
  BatteryCharging,
  TrendingUp,
  FileSpreadsheet
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OverviewData } from './types';
import { normalizeRole, formatRoleLabel } from '@/lib/roles';
import { getRoleTierDetails } from '@/components/common/RoleTierBadge';
import { Tooltip } from '@/components/ui/tooltip';

interface OverviewHeaderProps {
  data: OverviewData;
  loading: boolean;
  onRefresh: () => void;
}

export const OverviewHeader: React.FC<OverviewHeaderProps> = ({ data, loading, onRefresh }) => {
  const navigate = useNavigate();
  const role = normalizeRole(data.role) || 'USER';
  const roleInfo = getRoleTierDetails(role);

  return (
    <div id="overview-header-container" className="mts-surface-card bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 shadow-[var(--shadow)] mb-6 transition-colors">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        {/* Left: User Greeting & Identity */}
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink)]">
              Welcome back, {data.user?.name || 'MTS Team'}
            </h1>
            <Badge variant="outline" className={`font-semibold text-xs tracking-wider uppercase px-2.5 py-0.5 rounded-full border ${roleInfo.badgeClass}`}>
              {formatRoleLabel(role)}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-[var(--ink-2)] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{data.user?.department || 'MTS Lab Central'}</span>
            <span className="text-[var(--line-strong)] hidden sm:inline" aria-hidden="true">•</span>
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-2)] font-medium">
              <Clock className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
              <span>NPT Today: {data.serverTime?.serverDateNPT || 'Realtime'}</span>
              <span className="text-[var(--ink-2)]">({data.serverTime?.serverTime || 'Live'})</span>
            </span>
          </p>
        </div>

        {/* Right: Quick Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-1 lg:pt-0">
          <Tooltip content="Refresh overview metrics">
            <Button
              id="overview-refresh-btn"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={loading}
              className="mts-btn-secondary h-9 px-3 text-xs font-semibold rounded-xl cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`} />
              <span>Refresh</span>
            </Button>
          </Tooltip>

          {/* Role specific quick action shortcuts */}
          {(role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'MANAGER' || role === 'RECEPTIONIST') && (
            <Button
              id="overview-new-repair-btn"
              size="sm"
              onClick={() => navigate('/dashboard/repairs/new')}
              className="mts-btn-primary h-9 px-3.5 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>New Repair</span>
            </Button>
          )}

          {(role === 'TECHNICIAN' || role === 'HEAD_TECHNICIAN' || role === 'LEAD_TECHNICIAN' || role === 'TECHNICAL_ASSISTANT') && (
            <Button
              id="overview-my-repairs-btn"
              size="sm"
              onClick={() => navigate('/dashboard/repairs')}
              className="mts-btn-primary h-9 px-3.5 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Wrench className="w-4 h-4 shrink-0" />
              <span>Repair Queue</span>
            </Button>
          )}

          {(role === 'SUPER_ADMIN' || role === 'ADMIN') && (
            <Button
              id="overview-security-btn"
              variant="outline"
              size="sm"
              onClick={() => navigate('/dashboard/security-surveillance')}
              className="mts-btn-secondary h-9 px-3 text-xs font-semibold rounded-xl cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-[var(--brand)]" />
              <span>Security</span>
            </Button>
          )}

          {role === 'MANAGER' && (
            <Button
              id="overview-attendance-btn"
              variant="outline"
              size="sm"
              onClick={() => navigate('/dashboard/attendance')}
              className="mts-btn-secondary h-9 px-3 text-xs font-semibold rounded-xl cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 mr-1.5 text-[var(--brand)]" />
              <span>Staff Attendance</span>
            </Button>
          )}

          {role === 'RECEPTIONIST' && (
            <Button
              id="overview-courier-btn"
              variant="outline"
              size="sm"
              onClick={() => navigate('/dashboard/courier')}
              className="mts-btn-secondary h-9 px-3 text-xs font-semibold rounded-xl cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5 mr-1.5 text-[var(--brand)]" />
              <span>Courier Hub</span>
            </Button>
          )}

          {role === 'INVENTORY_MANAGER' && (
            <Button
              id="overview-inventory-btn"
              size="sm"
              onClick={() => navigate('/dashboard/inventory')}
              className="mts-btn-primary h-9 px-3.5 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Package className="w-3.5 h-3.5 shrink-0" />
              <span>Inventory Hub</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
