import { Injectable } from "@nestjs/common";
import { Response } from "express";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { AnalyticsRepository } from "./analytics.repository";
import {
  AnalyticsRange,
  MetricsResult,
  FunnelResult,
  SourceResult,
  TimeInStageResult,
  RejectionReasonResult,
  JobPerformanceResult,
  RecruitmentCostsAnalyticsResult,
  PeriodMetrics,
} from "./interfaces/analytics.interface";
import { UserRole } from "../auth/enums/userRole.enum";

const DAY_MS = 24 * 60 * 60 * 1000;

const STAGE_LABELS: Record<string, string> = {
  new: "New",
  screening: "Screening",
  pre_interview: "Pre-Interview",
  technical_interview: "Technical Interview",
  offer: "Offer",
  hired: "Hired",
};
const STAGE_ORDER = Object.keys(STAGE_LABELS);

/** Shifts a YYYY-MM-DD calendar date by whole days (no time zone involved). */
export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

/** Inclusive number of calendar days from `from` to `to`. */
export const daysBetween = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  ) + 1;

/** The same number of calendar days immediately before `range`. */
export const previousRange = (range: AnalyticsRange): AnalyticsRange => {
  const days = daysBetween(range.from, range.to);
  return {
    from: addDays(range.from, -days),
    to: addDays(range.from, -1),
    tz: range.tz,
  };
};

const round1 = (value: number) => parseFloat(value.toFixed(1));
const toNumber = (value: string | number | null | undefined) =>
  Number(value ?? 0);
const toDaysOrNull = (value: string | number | null | undefined) =>
  value == null ? null : round1(Number(value));
const percentOrNull = (part: number, whole: number) =>
  whole === 0 ? null : round1((part / whole) * 100);

@Injectable()
export class AnalyticsService {
  constructor(private readonly analyticsRepository: AnalyticsRepository) {}

  async getMetrics(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<MetricsResult> {
    const prev = previousRange(range);
    const rawResult = await this.analyticsRepository.getRawMetrics(
      range,
      prev,
      user,
    );
    const row = rawResult[0];

    const period = (
      total: string | number | null | undefined,
      hired: string | number | null | undefined,
      offersAccepted: string | number | null | undefined,
      offersResolved: string | number | null | undefined,
      avgTime: string | number | null | undefined,
      aiApps: string | number | null | undefined,
    ): PeriodMetrics => ({
      avgTimeToHire: toDaysOrNull(avgTime),
      hires: toNumber(hired),
      offerAcceptanceRate: percentOrNull(
        toNumber(offersAccepted),
        toNumber(offersResolved),
      ),
      totalApplications: toNumber(total),
      aiCoverage: percentOrNull(toNumber(aiApps), toNumber(total)),
    });

    return {
      current: period(
        row?.currentTotal,
        row?.currentHired,
        row?.currentOffersAccepted,
        row?.currentOffersResolved,
        row?.currentAvgTime,
        row?.currentAiApps,
      ),
      previous: period(
        row?.prevTotal,
        row?.prevHired,
        row?.prevOffersAccepted,
        row?.prevOffersResolved,
        row?.prevAvgTime,
        row?.prevAiApps,
      ),
      meta: {
        daysInRange: daysBetween(range.from, range.to),
        previousPeriodStart: prev.from,
        previousPeriodEnd: prev.to,
      },
    };
  }

  async getFunnel(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<FunnelResult[]> {
    const rows = await this.analyticsRepository.getRawFunnel(range, user);
    const map = new Map(rows.map((r) => [String(r.stage).toLowerCase(), r]));
    let prevCount = 0;

    return STAGE_ORDER.map((stageKey, index) => {
      const row = map.get(stageKey);
      const count = toNumber(row?.count);
      const conversionRate =
        index === 0 ? 100 : prevCount === 0 ? 0 : (count / prevCount) * 100;
      prevCount = count;
      return {
        stage: STAGE_LABELS[stageKey],
        count,
        conversionRate: round1(conversionRate),
        avgDays: toDaysOrNull(row?.avgDays),
      };
    });
  }

  async getSources(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<SourceResult[]> {
    const rows = await this.analyticsRepository.getRawSources(range, user);
    return rows.map((r) => ({
      source: r.source,
      total: Number(r.total ?? 0),
      hired: Number(r.hired ?? 0),
      conversionRate: Number(r.total ?? 0)
        ? parseFloat(
            ((Number(r.hired ?? 0) / Number(r.total ?? 0)) * 100).toFixed(1),
          )
        : 0,
    }));
  }

  async getTimeInStage(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<TimeInStageResult[]> {
    const rows = await this.analyticsRepository.getRawTimeInStage(range, user);
    const map = new Map(rows.map((r) => [String(r.stage).toLowerCase(), r]));

    return STAGE_ORDER.map((stageKey) => ({
      stage: STAGE_LABELS[stageKey],
      avgDays: toDaysOrNull(map.get(stageKey)?.avgDays),
    }));
  }

  async getRejectionReasons(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<RejectionReasonResult[]> {
    const rows = await this.analyticsRepository.getRawRejectionReasons(
      range,
      user,
    );
    return rows.map((r) => ({
      reason: r.reason,
      count: Number(r.count ?? 0),
    }));
  }

  async getJobsPerformance(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<JobPerformanceResult[]> {
    const rows = await this.analyticsRepository.getRawJobsPerformance(
      range,
      user,
    );
    return rows.map((r) => ({
      jobId: r.jobId,
      title: r.title,
      totalApps: Number(r.totalApps ?? 0),
      inPipeline: Number(r.inPipeline ?? 0),
      hired: Number(r.hired ?? 0),
      daysOpen: Number(r.daysOpen ?? 0) || 0,
      timeToHire: toDaysOrNull(r.timeToHire),
    }));
  }

  async getRecruitmentCostsAnalytics(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<RecruitmentCostsAnalyticsResult> {
    const rows = await this.analyticsRepository.getRawRecruitmentCostsAnalytics(
      range,
      user,
    );
    const row = rows[0];
    const totalCost = Number(row?.totalCost ?? 0);
    const hiredCount = Number(row?.hiredCount ?? 0);
    const averageCostToHire =
      hiredCount === 0 ? 0 : Number((totalCost / hiredCount).toFixed(2));

    return {
      totalCost: Number(totalCost.toFixed(2)),
      hiredCount,
      averageCostToHire,
      currency: "USD",
      byCategory: (row?.byCategory ?? []).map((item) => ({
        category: item.category,
        totalCost: Number(Number(item.totalCost ?? 0).toFixed(2)),
      })),
      byJob: (row?.byJob ?? []).map((item) => ({
        jobId: item.jobId,
        title: item.title,
        totalCost: Number(Number(item.totalCost ?? 0).toFixed(2)),
      })),
      bySource: (row?.bySource ?? []).map((item) => ({
        source: item.source,
        totalCost: Number(Number(item.totalCost ?? 0).toFixed(2)),
      })),
    };
  }

  async getDashboardStats(user: JwtPayload) {
    const rawResult = await this.analyticsRepository.getRawDashboardStats(user);
    const row = rawResult[0];

    const openedLastMonth = row?.openedLastMonth ?? 0;
    const newSinceYesterday = row?.newSinceYesterday ?? 0;
    const pendingActions =
      user.role === UserRole.HIRING_MANAGER
        ? (row?.hmPendingActions ?? 0)
        : user.role === UserRole.RECRUITER
          ? (row?.recruiterPendingActions ?? 0)
          : (row?.adminPendingActions ?? 0);
    const pendingScope =
      user.role === UserRole.HIRING_MANAGER
        ? "Draft requests and jobs awaiting approval"
        : "Draft jobs, requests in review and new applications";

    const allStats = [
      {
        title: "OPEN POSITIONS",
        value: String(row?.openPositionsCount ?? 0),
        desc:
          openedLastMonth > 0
            ? `↑ ${openedLastMonth} opened in the last month`
            : "None opened in the last month",
        color: openedLastMonth > 0 ? "green" : "gray",
      },
      {
        title: "NEW APPLICATIONS",
        value: String(row?.newApplicationsCount ?? 0),
        desc:
          newSinceYesterday > 0
            ? `↑ ${newSinceYesterday} since yesterday`
            : "None since yesterday",
        color: newSinceYesterday > 0 ? "green" : "gray",
      },
      {
        title: "IN PIPELINE",
        value: String(row?.inPipelineCount ?? 0),
        desc: "Past the New stage, on active jobs",
        color: "gray",
      },
      {
        title: "PENDING ACTIONS",
        value: String(pendingActions),
        desc: pendingActions > 0 ? pendingScope : "Nothing is waiting",
        color: pendingActions > 0 ? "red" : "green",
      },
    ];

    if (user.role === UserRole.HIRING_MANAGER) {
      return allStats.filter(
        (stat) =>
          stat.title === "OPEN POSITIONS" || stat.title === "PENDING ACTIONS",
      );
    }

    if (user.role === UserRole.ADMIN) {
      return allStats.filter(
        (stat) =>
          stat.title === "OPEN POSITIONS" ||
          stat.title === "NEW APPLICATIONS" ||
          stat.title === "IN PIPELINE",
      );
    }

    return allStats;
  }

  async exportCsv(
    range: AnalyticsRange,
    user: JwtPayload,
    res: Response,
  ): Promise<void> {
    const filename = `hireflow-analytics-${range.from}.csv`;
    // ASCII only: the file has no BOM, so Excel would garble a "—".
    const orNa = (value: number | null, suffix = "") =>
      value == null ? "N/A" : `${value}${suffix}`;

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename=${filename}`);

    const metrics = await this.getMetrics(range, user);
    const jobs = await this.getJobsPerformance(range, user);
    const sources = await this.getSources(range, user);

    const csvContent =
      `"HIREFLOW RECRUITMENT ANALYTICS REPORT (${range.from} to ${range.to}, ${range.tz})"\n` +
      `Generated by: ${user.email} (Role: ${user.role})\n\n` +
      `SUMMARY METRICS\n` +
      `Metric,Current Period,Previous Period\n` +
      `Total Applications,${metrics.current.totalApplications},${metrics.previous.totalApplications}\n` +
      `Hires,${metrics.current.hires},${metrics.previous.hires}\n` +
      `Average Time To Hire,${orNa(metrics.current.avgTimeToHire, " days")},${orNa(metrics.previous.avgTimeToHire, " days")}\n` +
      `Offer Acceptance Rate,${orNa(metrics.current.offerAcceptanceRate, "%")},${orNa(metrics.previous.offerAcceptanceRate, "%")}\n` +
      `AI Coverage,${orNa(metrics.current.aiCoverage, "%")},${orNa(metrics.previous.aiCoverage, "%")}\n\n` +
      `PER-JOB BREAKDOWN\n` +
      `Job Title,Total Applications,In Pipeline,Hired,Days Open,Time To Hire (Days)\n` +
      jobs
        .map(
          (j: JobPerformanceResult) =>
            `"${j.title}",${j.totalApps},${j.inPipeline},${j.hired},${j.daysOpen.toFixed(1)},${j.timeToHire == null ? "N/A" : j.timeToHire.toFixed(1)}`,
        )
        .join("\n") +
      `\n\n` +
      `PER-SOURCE BREAKDOWN\n` +
      `Source,Total Applications,Hired Candidates,Conversion Rate (%)\n` +
      sources
        .map(
          (s: SourceResult) =>
            `"${s.source}",${s.total},${s.hired},${s.conversionRate.toFixed(1)}`,
        )
        .join("\n") +
      `\n`;

    res.status(200).send(csvContent);
  }
}
