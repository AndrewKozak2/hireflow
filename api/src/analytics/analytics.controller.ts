import {
  Controller,
  Get,
  Query,
  Res,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from "@nestjs/swagger";
import { Response } from "express";
import { AnalyticsService } from "./analytics.service";
import {
  MetricsResult,
  FunnelResult,
  SourceResult,
  TimeInStageResult,
  RejectionReasonResult,
  JobPerformanceResult,
  RecruitmentCostsAnalyticsResult,
  AnalyticsRange,
} from "./interfaces/analytics.interface";
import { AnalyticsQueryDto } from "./dto/analytics-query.dto";
import { Roles } from "../auth/decorators/roles.decorator";
import { UserRole } from "../auth/enums/userRole.enum";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";

@ApiTags("Analytics")
@ApiBearerAuth("access-token")
@Roles(UserRole.ADMIN, UserRole.RECRUITER, UserRole.HIRING_MANAGER)
@Controller("analytics")
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get("metrics")
  @ApiOperation({
    summary: "Get core recruitment metrics with previous period trends",
  })
  @ApiResponse({ status: 200, description: "Metrics fetched successfully" })
  @ApiResponse({ status: 400, description: "Invalid date range structure" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  getMetrics(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<MetricsResult> {
    return this.analyticsService.getMetrics(this.toRange(query), user);
  }

  @Get("funnel")
  @ApiOperation({
    summary: "Get count, conversion rate and average days per stage",
  })
  @ApiResponse({
    status: 200,
    description: "Funnel details statistics fetched successfully",
  })
  getFunnel(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<FunnelResult[]> {
    return this.analyticsService.getFunnel(this.toRange(query), user);
  }

  @Get("sources")
  @ApiOperation({
    summary: "Get application metrics segmented by candidate sources",
  })
  @ApiResponse({
    status: 200,
    description: "Source tracking stats fetched successfully",
  })
  getSources(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<SourceResult[]> {
    return this.analyticsService.getSources(this.toRange(query), user);
  }

  @Get("time-in-stage")
  @ApiOperation({
    summary: "Get average days applications spend in each pipeline stage",
  })
  @ApiResponse({
    status: 200,
    description: "Time-in-stage analytics fetched successfully",
  })
  getTimeInStage(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<TimeInStageResult[]> {
    return this.analyticsService.getTimeInStage(this.toRange(query), user);
  }

  @Get("rejection-reasons")
  @ApiOperation({
    summary: "Get metrics on candidate rejection reason distribution",
  })
  @ApiResponse({
    status: 200,
    description: "Rejection reasons data fetched successfully",
  })
  getRejectionReasons(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<RejectionReasonResult[]> {
    return this.analyticsService.getRejectionReasons(this.toRange(query), user);
  }

  @Get("jobs-performance")
  @ApiOperation({
    summary: "Get performance metrics breakdown per job vacancy",
  })
  @ApiResponse({
    status: 200,
    description: "Job metrics statistics fetched successfully",
  })
  getJobsPerformance(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<JobPerformanceResult[]> {
    return this.analyticsService.getJobsPerformance(this.toRange(query), user);
  }

  @Get("recruitment-costs")
  @ApiOperation({
    summary: "Get recruitment cost analytics and average cost to hire",
  })
  @ApiResponse({
    status: 200,
    description: "Recruitment cost analytics fetched successfully",
  })
  getRecruitmentCostsAnalytics(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<RecruitmentCostsAnalyticsResult> {
    return this.analyticsService.getRecruitmentCostsAnalytics(
      this.toRange(query),
      user,
    );
  }

  @Get("dashboard-stats")
  @ApiOperation({
    summary: "Get core counts for the dashboard cards with short descriptions",
  })
  @ApiResponse({
    status: 200,
    description: "Dashboard stats fetched successfully",
  })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  getDashboardStats(@CurrentUser() user: JwtPayload) {
    return this.analyticsService.getDashboardStats(user);
  }

  @Get("export")
  @ApiOperation({
    summary: "Export full summary, job, and source statistics as a CSV file",
  })
  @ApiResponse({ status: 200, description: "File attachment stream initiated" })
  @ApiResponse({
    status: 403,
    description: "Hiring Managers cannot perform CSV exports",
  })
  @Roles(UserRole.ADMIN, UserRole.RECRUITER)
  exportCsv(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
  ): Promise<void> {
    if (user.role === UserRole.HIRING_MANAGER) {
      throw new ForbiddenException(
        "Hiring Managers are not authorized to export analytics data.",
      );
    }
    return this.analyticsService.exportCsv(this.toRange(query), user, res);
  }

  /** Validates the query and turns it into the range every analytics query uses. */
  private toRange(query: AnalyticsQueryDto): AnalyticsRange {
    const startDate = Date.parse(`${query.from}T00:00:00Z`);
    const endDate = Date.parse(`${query.to}T00:00:00Z`);
    // Date.parse rolls impossible dates over (2026-02-30 → 2026-03-02), while
    // Postgres rejects them; parse back to catch them here as a 400, not a 500.
    const isRealDate = (ms: number, date: string) =>
      !isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === date;

    if (
      !isRealDate(startDate, query.from) ||
      !isRealDate(endDate, query.to) ||
      startDate > endDate
    ) {
      throw new BadRequestException(
        "Invalid date range: 'from' and 'to' must be real dates and 'from' must be earlier or equal to 'to'.",
      );
    }
    return { from: query.from, to: query.to, tz: query.tz ?? "UTC" };
  }
}
