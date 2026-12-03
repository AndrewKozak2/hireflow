import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { UserRole } from "../auth/enums/userRole.enum";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import {
  RawMetricsRow,
  RawFunnelRow,
  RawSourceRow,
  RawTimeInStageRow,
  RawRejectionRow,
  RawJobPerformanceRow,
  RawDashboardStats,
  RawRecruitmentCostsAnalyticsRow,
  AnalyticsRange,
} from "./interfaces/analytics.interface";

/** Pipeline stages in order; `rejected` has no rank — it is an exit, not a step. */
const STAGE_RANKS = `(VALUES ('new', 0), ('screening', 1), ('pre_interview', 2), ('technical_interview', 3), ('offer', 4), ('hired', 5)) AS r(stage, rank)`;

/**
 * True when `column` falls on the calendar days [$i, $i+1] (both inclusive) in
 * time zone $i+2. Postgres builds the bounds, so the result does not depend on
 * the API's or the database server's own time zone.
 */
const inRange = (column: string, i: number): string =>
  `${column} >= ($${i}::date)::timestamp AT TIME ZONE $${i + 2} AND ${column} < (($${i + 1}::date) + 1)::timestamp AT TIME ZONE $${i + 2}`;

@Injectable()
export class AnalyticsRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Applications received in the range, limited to what the user may see.
   * Params: [from, to, tz, user?] starting at $paramsOffset+1. `scopeWhere`
   * (the access filter alone, on alias `a`) and `rangeIndex` let a query reuse
   * the same params for another date column, e.g. an event's createdAt.
   */
  private buildBaseWhere(
    user: JwtPayload,
    range: AnalyticsRange,
    paramsOffset: number = 0,
  ) {
    const rangeIndex = paramsOffset + 1;
    const userIndex = paramsOffset + 4;
    const params: string[] = [range.from, range.to, range.tz];
    let join = "";
    let scopeWhere = "";

    if (user.role === UserRole.HIRING_MANAGER) {
      join = `JOIN job_listings j_scope ON a."jobId" = j_scope.id`;
      scopeWhere = ` AND j_scope.hiring_manager_id = $${userIndex}`;
      params.push(user.sub);
    } else if (user.role === UserRole.RECRUITER) {
      join = `JOIN job_listings j_scope ON a."jobId" = j_scope.id`;
      scopeWhere = ` AND (a."recruiterId" = $${userIndex} OR j_scope.recruiter_id = $${userIndex})`;
      params.push(user.sub);
    }
    const where = inRange(`a."createdAt"`, rangeIndex) + scopeWhere;
    return { where, join, params, scopeWhere, rangeIndex };
  }

  /** Hires made in the range: the first `→hired` event in the range per application. */
  private hiresInRangeSql(join: string, scopeWhere: string, i: number) {
    return `
        SELECT a.id, a."createdAt" AS applied_at, MIN(e."createdAt") AS hired_at
        FROM application_event e
        JOIN applications a ON a.id = e."applicationId"
        ${join}
        WHERE e.type = 'stage_changed'
          AND e.payload->>'to' = 'hired'
          AND ${inRange(`e."createdAt"`, i)}${scopeWhere}
        GROUP BY a.id, a."createdAt"`;
  }

  /** Offers resolved in the range: left the offer stage for hired (accepted) or rejected. */
  private offersResolvedInRangeSql(
    join: string,
    scopeWhere: string,
    i: number,
  ) {
    return `
        SELECT e."applicationId", BOOL_OR(e.payload->>'to' = 'hired') AS accepted
        FROM application_event e
        JOIN applications a ON a.id = e."applicationId"
        ${join}
        WHERE e.type = 'stage_changed'
          AND e.payload->>'from' = 'offer'
          AND e.payload->>'to' IN ('hired', 'rejected')
          AND ${inRange(`e."createdAt"`, i)}${scopeWhere}
        GROUP BY e."applicationId"`;
  }

  /**
   * One row per stay in a stage: entered on creation ('new') or on a
   * `stage_changed` event, left when the next event happened. A stay that has
   * not ended yet has exited_at NULL and must not be averaged.
   */
  private stageStaysSql(appScope: string) {
    return `
        SELECT
          stage,
          entered_at,
          LEAD(entered_at) OVER (PARTITION BY application_id ORDER BY entered_at) AS exited_at
        FROM (
          SELECT id AS application_id, 'new' AS stage, "createdAt" AS entered_at
          FROM ${appScope}
          UNION ALL
          SELECT e."applicationId", e.payload->>'to', e."createdAt"
          FROM application_event e
          JOIN ${appScope} s ON s.id = e."applicationId"
          WHERE e.type = 'stage_changed'
        ) visits`;
  }

  /**
   * Volume metrics (total, AI coverage) count applications received in the
   * period; outcome metrics (hires, time to hire, offer acceptance) count what
   * happened in the period, the same way the recruitment-costs section does.
   */
  async getRawMetrics(
    range: AnalyticsRange,
    prevRange: AnalyticsRange,
    user: JwtPayload,
  ): Promise<RawMetricsRow[]> {
    const cur = this.buildBaseWhere(user, range, 0);
    const prev = this.buildBaseWhere(user, prevRange, cur.params.length);

    const query = `
      WITH current_apps AS (
        SELECT a.id, a.stage, a."createdAt", a."aiScore"
        FROM applications a
        ${cur.join}
        WHERE ${cur.where}
      ),
      previous_apps AS (
        SELECT a.id, a.stage, a."createdAt", a."aiScore"
        FROM applications a
        ${prev.join}
        WHERE ${prev.where}
      ),
      current_hires AS (${this.hiresInRangeSql(cur.join, cur.scopeWhere, cur.rangeIndex)}
      ),
      previous_hires AS (${this.hiresInRangeSql(prev.join, prev.scopeWhere, prev.rangeIndex)}
      ),
      current_offers AS (${this.offersResolvedInRangeSql(cur.join, cur.scopeWhere, cur.rangeIndex)}
      ),
      previous_offers AS (${this.offersResolvedInRangeSql(prev.join, prev.scopeWhere, prev.rangeIndex)}
      ),
      current_metrics AS (
        SELECT
          COUNT(*) as total_apps,
          -- AI coverage: AI screened the application on intake (aiScore) or generated an interview score card
          COUNT(CASE WHEN current_apps."aiScore" IS NOT NULL OR EXISTS(SELECT 1 FROM score_cards sc WHERE sc."applicationId" = current_apps.id) THEN 1 END) as ai_apps
        FROM current_apps
      ),
      previous_metrics AS (
        SELECT
          COUNT(*) as total_apps,
          COUNT(CASE WHEN previous_apps."aiScore" IS NOT NULL OR EXISTS(SELECT 1 FROM score_cards sc WHERE sc."applicationId" = previous_apps.id) THEN 1 END) as ai_apps
        FROM previous_apps
      )
      SELECT
        c.total_apps as "currentTotal",
        (SELECT COUNT(*) FROM current_hires) as "currentHired",
        (SELECT COUNT(*) FROM current_offers WHERE accepted) as "currentOffersAccepted",
        (SELECT COUNT(*) FROM current_offers) as "currentOffersResolved",
        (SELECT AVG(EXTRACT(EPOCH FROM (hired_at - applied_at))/86400.0) FROM current_hires) as "currentAvgTime",
        c.ai_apps as "currentAiApps",
        p.total_apps as "prevTotal",
        (SELECT COUNT(*) FROM previous_hires) as "prevHired",
        (SELECT COUNT(*) FROM previous_offers WHERE accepted) as "prevOffersAccepted",
        (SELECT COUNT(*) FROM previous_offers) as "prevOffersResolved",
        (SELECT AVG(EXTRACT(EPOCH FROM (hired_at - applied_at))/86400.0) FROM previous_hires) as "prevAvgTime",
        p.ai_apps as "prevAiApps"
      FROM current_metrics c
      CROSS JOIN previous_metrics p
    `;

    return this.dataSource.query<RawMetricsRow[]>(query, [
      ...cur.params,
      ...prev.params,
    ]);
  }

  /**
   * Cumulative funnel over applications received in the range: a stage counts
   * every application whose furthest stage is that one or later, so skipped
   * stages are included and counts never grow down the funnel. "Furthest"
   * looks at both ends of every stage change, so an application rejected at
   * Offer still counts as having reached Offer.
   */
  async getRawFunnel(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<RawFunnelRow[]> {
    const { where, join, params } = this.buildBaseWhere(user, range);
    const query = `
      WITH app_scope AS (
        SELECT a.id, a.stage, a."createdAt"
        FROM applications a
        ${join}
        WHERE ${where}
      ),
      stage_changes AS (
        SELECT e."applicationId" AS application_id, e.payload->>'from' AS from_stage, e.payload->>'to' AS to_stage
        FROM application_event e
        JOIN app_scope s ON s.id = e."applicationId"
        WHERE e.type = 'stage_changed'
      ),
      visited AS (
        SELECT id AS application_id, stage::text AS stage FROM app_scope
        UNION ALL
        SELECT application_id, from_stage FROM stage_changes
        UNION ALL
        SELECT application_id, to_stage FROM stage_changes
      ),
      furthest AS (
        SELECT s.id, COALESCE(MAX(r.rank), 0) AS max_rank
        FROM app_scope s
        LEFT JOIN visited v ON v.application_id = s.id
        LEFT JOIN ${STAGE_RANKS} ON r.stage = v.stage
        GROUP BY s.id
      ),
      stays AS (${this.stageStaysSql("app_scope")}
      ),
      stay_days AS (
        SELECT stage, AVG(EXTRACT(EPOCH FROM (exited_at - entered_at))/86400.0) AS avg_days
        FROM stays
        WHERE exited_at IS NOT NULL
        GROUP BY stage
      )
      SELECT
        r.stage,
        (SELECT COUNT(*) FROM furthest f WHERE f.max_rank >= r.rank)::int AS count,
        sd.avg_days::float AS "avgDays"
      FROM ${STAGE_RANKS}
      LEFT JOIN stay_days sd ON sd.stage = r.stage
      ORDER BY r.rank
    `;
    return this.dataSource.query<RawFunnelRow[]>(query, params);
  }

  async getRawSources(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<RawSourceRow[]> {
    const { where, join, params } = this.buildBaseWhere(user, range);
    const query = `
      SELECT
        a.source,
        COUNT(*) as total,
        COUNT(CASE WHEN a.stage = 'hired' THEN 1 END) as hired
      FROM applications a
      ${join}
      WHERE ${where} AND a.source IS NOT NULL
      GROUP BY a.source
    `;
    return this.dataSource.query<RawSourceRow[]>(query, params);
  }

  async getRawTimeInStage(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<RawTimeInStageRow[]> {
    const { where, join, params } = this.buildBaseWhere(user, range);
    const query = `
      WITH app_scope AS (
        SELECT a.id, a.stage, a."createdAt"
        FROM applications a
        ${join}
        WHERE ${where}
      ),
      stays AS (${this.stageStaysSql("app_scope")}
      )
      SELECT
        stage,
        AVG(EXTRACT(EPOCH FROM (exited_at - entered_at))/86400.0) as "avgDays"
      FROM stays
      WHERE exited_at IS NOT NULL
      GROUP BY stage
    `;
    return this.dataSource.query<RawTimeInStageRow[]>(query, params);
  }

  async getRawRejectionReasons(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<RawRejectionRow[]> {
    const { where, join, params } = this.buildBaseWhere(user, range);
    const query = `
      SELECT
        a."rejectionReason" as reason,
        COUNT(*) as count
      FROM applications a
      ${join}
      WHERE ${where} AND a.stage = 'rejected' AND a."rejectionReason" IS NOT NULL
      GROUP BY a."rejectionReason"
    `;
    return this.dataSource.query<RawRejectionRow[]>(query, params);
  }

  async getRawJobsPerformance(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<RawJobPerformanceRow[]> {
    let jobFilter = "";
    const params: string[] = [range.from, range.to, range.tz];
    let paramsCount = params.length;

    if (user.role === UserRole.HIRING_MANAGER) {
      paramsCount++;
      jobFilter = `WHERE j.hiring_manager_id = $${paramsCount}`;
      params.push(user.sub);
    } else if (user.role === UserRole.RECRUITER) {
      paramsCount++;
      jobFilter = `WHERE j.recruiter_id = $${paramsCount} OR j.id IN (SELECT DISTINCT "jobId" FROM applications WHERE "recruiterId" = $${paramsCount})`;
      params.push(user.sub);
    }

    const query = `
      WITH app_scope AS (
        SELECT a.id, a.stage, a."createdAt", a."jobId"
        FROM applications a
        WHERE ${inRange(`a."createdAt"`, 1)}
        ${
          user.role === UserRole.RECRUITER
            ? `AND (a."recruiterId" = $${paramsCount} OR a."jobId" IN (SELECT id FROM job_listings WHERE recruiter_id = $${paramsCount}))`
            : ""
        }
      )
      SELECT
        j.id as "jobId",
        j.title,
        COUNT(a.id) as "totalApps",
        COUNT(CASE WHEN a.stage NOT IN ('hired', 'rejected') THEN 1 END) as "inPipeline",
        COUNT(CASE WHEN a.stage = 'hired' THEN 1 END) as "hired",
        EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - j.created_at))/86400.0 as "daysOpen",
        AVG(EXTRACT(EPOCH FROM (
          (SELECT e."createdAt" FROM application_event e WHERE e."applicationId" = a.id AND e.type = 'stage_changed' AND e.payload->>'to' = 'hired' ORDER BY e."createdAt" DESC LIMIT 1) - a."createdAt"
        ))/86400.0) as "timeToHire"
      FROM job_listings j
      LEFT JOIN app_scope a ON a."jobId" = j.id
      ${jobFilter}
      GROUP BY j.id, j.title, j.created_at
    `;
    return this.dataSource.query<RawJobPerformanceRow[]>(query, params);
  }

  /**
   * Counts for the dashboard cards. Pending actions are returned for every role
   * and the service picks the caller's, so no user value is spliced into SQL.
   */
  async getRawDashboardStats(user: JwtPayload): Promise<RawDashboardStats[]> {
    const params: any[] = [];
    let jobWhere = "";
    let appWhere = "";
    let hrWhere = "";

    if (user.role === UserRole.HIRING_MANAGER) {
      params.push(user.sub);
      const paramIndex = params.length;
      jobWhere = `AND j.hiring_manager_id = $${paramIndex}`;
      appWhere = `AND a."jobId" IN (SELECT id FROM job_listings WHERE hiring_manager_id = $${paramIndex})`;
      hrWhere = `AND hr.created_by_id = $${paramIndex}`;
    }

    const query = `
      WITH open_positions AS (
        SELECT COUNT(*)::int as count
        FROM job_listings j
        WHERE j.status = 'active' ${jobWhere}
      ),
      opened_last_month AS (
        SELECT COUNT(*)::int as count
        FROM job_listings j
        WHERE j.status = 'active' AND j.created_at >= CURRENT_DATE - INTERVAL '1 month' ${jobWhere}
      ),
      new_applications AS (
        SELECT COUNT(*)::int as count
        FROM applications a
        WHERE a.stage = 'new' ${appWhere}
      ),
      new_since_yesterday AS (
        SELECT COUNT(*)::int as count
        FROM applications a
        WHERE a.stage = 'new' AND a."createdAt" >= CURRENT_DATE - INTERVAL '1 day' ${appWhere}
      ),
      in_pipeline AS (
        SELECT COUNT(*)::int as count
        FROM applications a
        WHERE a.stage NOT IN ('new', 'hired', 'rejected')
          AND a."jobId" IN (SELECT id FROM job_listings j WHERE j.status = 'active' ${jobWhere})
      ),
      recruiter_pending_actions AS (
        SELECT
          (SELECT COUNT(*)::int FROM job_listings j WHERE j.status = 'draft') +
          (SELECT COUNT(*)::int FROM hiring_requests hr WHERE hr.status IN ('in_review', 'pending')) +
          (SELECT COUNT(*)::int FROM applications a WHERE a.stage = 'new')
          as count
      ),
      hm_pending_actions AS (
        SELECT
          (SELECT COUNT(*)::int FROM hiring_requests hr WHERE hr.status = 'draft' ${hrWhere}) +
          (SELECT COUNT(*)::int FROM job_listings j WHERE j.status = 'pending_approval' ${jobWhere})
          as count
      ),
      admin_pending_actions AS (
        SELECT
          (SELECT count FROM recruiter_pending_actions) +
          (SELECT count FROM hm_pending_actions)
          as count
      )
      SELECT
        (SELECT count FROM open_positions) as "openPositionsCount",
        (SELECT count FROM opened_last_month) as "openedLastMonth",
        (SELECT count FROM new_applications) as "newApplicationsCount",
        (SELECT count FROM new_since_yesterday) as "newSinceYesterday",
        (SELECT count FROM in_pipeline) as "inPipelineCount",
        (SELECT count FROM admin_pending_actions)::int as "adminPendingActions",
        (SELECT count FROM recruiter_pending_actions)::int as "recruiterPendingActions",
        (SELECT count FROM hm_pending_actions)::int as "hmPendingActions"
    `;

    return this.dataSource.query<RawDashboardStats[]>(query, params);
  }

  async getRawRecruitmentCostsAnalytics(
    range: AnalyticsRange,
    user: JwtPayload,
  ): Promise<RawRecruitmentCostsAnalyticsRow[]> {
    const params: string[] = [range.from, range.to, range.tz];
    let jobAccessWhere = "";

    if (user.role === UserRole.HIRING_MANAGER) {
      params.push(user.sub);
      jobAccessWhere = `WHERE j.hiring_manager_id = $4`;
    } else if (user.role === UserRole.RECRUITER) {
      params.push(user.sub);
      jobAccessWhere = `
        WHERE j.recruiter_id = $4
          OR EXISTS (
            SELECT 1
            FROM applications a_scope
            WHERE a_scope."jobId" = j.id
              AND a_scope."recruiterId" = $4
          )
      `;
    }

    const query = `
      WITH accessible_jobs AS (
        SELECT j.id, j.title
        FROM job_listings j
        ${jobAccessWhere}
      ),
      costs_in_period AS (
        SELECT
          rc.id,
          rc.job_id,
          rc.category::text AS category,
          COALESCE(NULLIF(rc.source, ''), 'Other') AS source,
          rc.amount::numeric AS amount,
          aj.title AS job_title
        FROM recruitment_costs rc
        JOIN accessible_jobs aj ON aj.id = rc.job_id
        WHERE ${inRange("rc.incurred_at", 1)}
      ),
      hired_events AS (
        SELECT DISTINCT e."applicationId"
        FROM application_event e
        JOIN applications a ON a.id = e."applicationId"
        JOIN accessible_jobs aj ON aj.id = a."jobId"
        WHERE e.type = 'stage_changed'
          AND e.payload->>'to' = 'hired'
          AND ${inRange(`e."createdAt"`, 1)}
      ),
      category_breakdown AS (
        SELECT
          category,
          SUM(amount)::float AS total_cost
        FROM costs_in_period
        GROUP BY category
      ),
      job_breakdown AS (
        SELECT
          job_id,
          job_title,
          SUM(amount)::float AS total_cost
        FROM costs_in_period
        GROUP BY job_id, job_title
      ),
      source_breakdown AS (
        SELECT
          source,
          SUM(amount)::float AS total_cost
        FROM costs_in_period
        GROUP BY source
      )
      SELECT
        COALESCE((SELECT SUM(amount)::float FROM costs_in_period), 0) AS "totalCost",
        COALESCE((SELECT COUNT(*)::int FROM hired_events), 0) AS "hiredCount",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'category', category,
                'totalCost', total_cost
              )
              ORDER BY total_cost DESC, category ASC
            )
            FROM category_breakdown
          ),
          '[]'::json
        ) AS "byCategory",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'jobId', job_id,
                'title', job_title,
                'totalCost', total_cost
              )
              ORDER BY total_cost DESC, job_title ASC
            )
            FROM job_breakdown
          ),
          '[]'::json
        ) AS "byJob",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'source', source,
                'totalCost', total_cost
              )
              ORDER BY total_cost DESC, source ASC
            )
            FROM source_breakdown
          ),
          '[]'::json
        ) AS "bySource"
    `;

    return this.dataSource.query<RawRecruitmentCostsAnalyticsRow[]>(
      query,
      params,
    );
  }
}
