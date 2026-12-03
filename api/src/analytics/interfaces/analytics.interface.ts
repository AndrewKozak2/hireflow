/**
 * A calendar-day range as the viewer sees it: `from` and `to` are inclusive
 * YYYY-MM-DD dates in the `tz` time zone. SQL turns them into timestamps.
 */
export interface AnalyticsRange {
  from: string;
  to: string;
  tz: string;
}

export interface PeriodMetrics {
  /** Avg days from application to hire, for hires made in the period; null when there were none. */
  avgTimeToHire: number | null;
  /** Hires in the period (hire event date). */
  hires: number;
  /** Offers accepted ÷ offers resolved (accepted or rejected) in the period, %; null when none were resolved. */
  offerAcceptanceRate: number | null;
  /** Applications received in the period. */
  totalApplications: number;
  /** % of applications received in the period that AI screened or scored; null when there were none. */
  aiCoverage: number | null;
}

export interface MetricsResult {
  current: PeriodMetrics;
  previous: PeriodMetrics;
  meta: {
    daysInRange: number;
    previousPeriodStart: string;
    previousPeriodEnd: string;
  };
}

export interface FunnelResult {
  stage: string;
  /** Applications received in the period that reached this stage or a later one. */
  count: number;
  conversionRate: number;
  /** Avg days spent in the stage, completed stays only; null when none left it yet. */
  avgDays: number | null;
}

export interface SourceResult {
  source: string;
  total: number;
  hired: number;
  conversionRate: number;
}

export interface TimeInStageResult {
  stage: string;
  /** Completed stays only; null when no application has left the stage yet. */
  avgDays: number | null;
}

export interface RejectionReasonResult {
  reason: string;
  count: number;
}

export interface JobPerformanceResult {
  jobId: string;
  title: string;
  totalApps: number;
  inPipeline: number;
  hired: number;
  daysOpen: number;
  timeToHire: number | null;
}

export interface RecruitmentCostCategoryBreakdown {
  category: string;
  totalCost: number;
}

export interface RecruitmentCostJobBreakdown {
  jobId: string;
  title: string;
  totalCost: number;
}

export interface RecruitmentCostSourceBreakdown {
  source: string;
  totalCost: number;
}

export interface RecruitmentCostsAnalyticsResult {
  totalCost: number;
  hiredCount: number;
  averageCostToHire: number;
  currency: "USD";
  byCategory: RecruitmentCostCategoryBreakdown[];
  byJob: RecruitmentCostJobBreakdown[];
  bySource: RecruitmentCostSourceBreakdown[];
}

export interface RawMetricsRow {
  currentTotal: string | number | null;
  currentHired: string | number | null;
  currentOffersAccepted: string | number | null;
  currentOffersResolved: string | number | null;
  currentAvgTime: string | number | null;
  currentAiApps: string | number | null;
  prevTotal: string | number | null;
  prevHired: string | number | null;
  prevOffersAccepted: string | number | null;
  prevOffersResolved: string | number | null;
  prevAvgTime: string | number | null;
  prevAiApps: string | number | null;
}

export interface RawFunnelRow {
  stage: string;
  count: string | number;
  avgDays: string | number | null;
}

export interface RawSourceRow {
  source: string;
  total: string | number | null;
  hired: string | number | null;
}

export interface RawTimeInStageRow {
  stage: string;
  avgDays: string | number | null;
}

export interface RawRejectionRow {
  reason: string;
  count: string | number | null;
}

export interface RawJobPerformanceRow {
  jobId: string;
  title: string;
  totalApps: string | number | null;
  inPipeline: string | number | null;
  hired: string | number | null;
  daysOpen: string | number | null;
  timeToHire: string | number | null;
}

export interface RawDashboardStats {
  openPositionsCount?: number;
  openedLastMonth?: number;
  newApplicationsCount?: number;
  newSinceYesterday?: number;
  inPipelineCount?: number;
  adminPendingActions?: number;
  recruiterPendingActions?: number;
  hmPendingActions?: number;
}

export interface RawRecruitmentCostsAnalyticsRow {
  totalCost: string | number | null;
  hiredCount: string | number | null;
  byCategory: RecruitmentCostCategoryBreakdown[] | null;
  byJob: RecruitmentCostJobBreakdown[] | null;
  bySource: RecruitmentCostSourceBreakdown[] | null;
}
