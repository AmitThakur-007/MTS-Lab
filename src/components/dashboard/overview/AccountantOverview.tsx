import React, { Suspense, lazy } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  TrendingUp,
  DollarSign,
  CreditCard,
  Layers,
  ArrowRight,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { OverviewData } from './types';
import { OverviewStatCard } from './OverviewStatCard';
import { ChartSkeleton } from '@/components/common/SkeletonLoaders';
import { RecentRepairsWidget } from './RecentRepairsWidget';
import { Button } from '@/components/ui/button';

const RepairTrendsChart = lazy(() =>
  import('./RepairTrendsChart').then((m) => ({ default: m.RepairTrendsChart }))
);
const StatusDistributionChart = lazy(() =>
  import('./StatusDistributionChart').then((m) => ({ default: m.StatusDistributionChart }))
);

interface AccountantOverviewProps {
  data: OverviewData;
}

export const AccountantOverview: React.FC<AccountantOverviewProps> = ({ data }) => {
  const navigate = useNavigate();
  const today = data.todayOperations;
  const sys = data.systemSummary;
  const queues = data.queues;
  const totalWeekIntake = (data.charts?.intakeTrends || []).reduce((sum, item) => sum + item.count, 0);

  return (
    <div className="space-y-6 min-w-0" id="accountant-overview-layout">
      {/* 1. Financial Revenue KPI Cards */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <OverviewStatCard
          title="Today's Revenue"
          value={`NPR ${today.todayRevenue.toLocaleString()}`}
          subtitle="Collections recorded today"
          icon={DollarSign}
          colorScheme="emerald"
          badgeText="NPT Today"
        />

        <OverviewStatCard
          title="This Week's Revenue"
          value={`NPR ${today.weekRevenue.toLocaleString()}`}
          subtitle="Rolling 7-day total"
          icon={TrendingUp}
          colorScheme="teal"
        />

        <OverviewStatCard
          title="This Month's Revenue"
          value={`NPR ${today.monthRevenue.toLocaleString()}`}
          subtitle="Current calendar month"
          icon={CreditCard}
          colorScheme="blue"
        />

        <OverviewStatCard
          title="Pending Receivables"
          value={`NPR ${today.pendingReceivables.toLocaleString()}`}
          subtitle="Outstanding customer balances"
          icon={Clock}
          colorScheme="amber"
          badgeText="Pending"
          onClick={() => navigate('/dashboard/repairs')}
        />
      </div>

      {/* 2. Secondary Breakdown */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        <OverviewStatCard
          title="All-Time Revenue"
          value={`NPR ${today.totalRevenue.toLocaleString()}`}
          subtitle="Total repair settlements"
          icon={DollarSign}
          colorScheme="indigo"
        />

        <OverviewStatCard
          title="Completed Repairs"
          value={sys.completedRepairs.toLocaleString()}
          subtitle="Successfully delivered jobs"
          icon={CheckCircle2}
          colorScheme="emerald"
          onClick={() => navigate('/dashboard/repairs')}
        />

        <OverviewStatCard
          title="Active Work Orders"
          value={sys.activeRepairs.toLocaleString()}
          subtitle="Jobs currently in pipeline"
          icon={Layers}
          colorScheme="purple"
          onClick={() => navigate('/dashboard/repairs')}
        />
      </div>

      {/* 3. Intake & Pipeline Status Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Suspense fallback={<ChartSkeleton />}>
          <RepairTrendsChart data={data.charts.intakeTrends} totalWeekCount={totalWeekIntake} />
        </Suspense>
        <Suspense fallback={<ChartSkeleton />}>
          <StatusDistributionChart statusBreakdown={data.charts.statusBreakdown} />
        </Suspense>
      </div>

      {/* 4. Recent Transaction Stream */}
      <RecentRepairsWidget repairs={queues.recentRepairs} />
    </div>
  );
};
