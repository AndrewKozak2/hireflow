import { AnalyticsRepository } from "./analytics.repository";
import {
  AnalyticsService,
  addDays,
  daysBetween,
  previousRange,
} from "./analytics.service";
import { UserRole } from "../auth/enums/userRole.enum";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { AnalyticsRange } from "./interfaces/analytics.interface";
import { isValidTimeZone } from "./dto/analytics-query.dto";

describe("AnalyticsService", () => {
  const repository = {
    getRawMetrics: jest.fn(),
    getRawFunnel: jest.fn(),
    getRawTimeInStage: jest.fn(),
    getRawDashboardStats: jest.fn(),
  };
  const service = new AnalyticsService(
    repository as unknown as AnalyticsRepository,
  );
  const admin = { sub: "admin-id", role: UserRole.ADMIN } as JwtPayload;
  const range: AnalyticsRange = {
    from: "2026-11-04",
    to: "2026-12-03",
    tz: "Europe/Kyiv",
  };

  beforeEach(() => jest.resetAllMocks());

  describe("date range helpers", () => {
    it("counts both ends of the range", () => {
      expect(daysBetween("2026-11-04", "2026-12-03")).toBe(30);
      expect(daysBetween("2026-12-03", "2026-12-03")).toBe(1);
    });

    it("shifts calendar dates across month and DST boundaries", () => {
      expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
      expect(addDays("2026-11-01", -1)).toBe("2026-10-31");
    });

    it("takes the previous period as the same number of days right before", () => {
      expect(previousRange(range)).toEqual({
        from: "2026-10-05",
        to: "2026-11-03",
        tz: "Europe/Kyiv",
      });
    });
  });

  describe("getMetrics", () => {
    it("returns null, not 0, for rates and time to hire with no data", async () => {
      repository.getRawMetrics.mockResolvedValue([
        {
          currentTotal: "0",
          currentHired: "0",
          currentOffersAccepted: "0",
          currentOffersResolved: "0",
          currentAvgTime: null,
          currentAiApps: "0",
          prevTotal: "4",
          prevHired: "1",
          prevOffersAccepted: "1",
          prevOffersResolved: "2",
          prevAvgTime: "16.04",
          prevAiApps: "3",
        },
      ]);

      const result = await service.getMetrics(range, admin);

      expect(result.current).toEqual({
        avgTimeToHire: null,
        hires: 0,
        offerAcceptanceRate: null,
        totalApplications: 0,
        aiCoverage: null,
      });
      expect(result.previous).toEqual({
        avgTimeToHire: 16,
        hires: 1,
        offerAcceptanceRate: 50,
        totalApplications: 4,
        aiCoverage: 75,
      });
      expect(result.meta).toEqual({
        daysInRange: 30,
        previousPeriodStart: "2026-10-05",
        previousPeriodEnd: "2026-11-03",
      });
      expect(repository.getRawMetrics).toHaveBeenCalledWith(
        range,
        previousRange(range),
        admin,
      );
    });
  });

  describe("getFunnel", () => {
    it("keeps every stage in order and conversion at or below 100%", async () => {
      repository.getRawFunnel.mockResolvedValue([
        { stage: "new", count: 8, avgDays: 2.04 },
        { stage: "screening", count: 6, avgDays: 3 },
        { stage: "pre_interview", count: 3, avgDays: null },
        { stage: "technical_interview", count: 3, avgDays: 5 },
        { stage: "offer", count: 0, avgDays: null },
        { stage: "hired", count: 0, avgDays: null },
      ]);

      const funnel = await service.getFunnel(range, admin);

      expect(funnel.map((s) => s.stage)).toEqual([
        "New",
        "Screening",
        "Pre-Interview",
        "Technical Interview",
        "Offer",
        "Hired",
      ]);
      expect(funnel.map((s) => s.conversionRate)).toEqual([
        100, 75, 50, 100, 0, 0,
      ]);
      expect(funnel[0].avgDays).toBe(2);
      expect(funnel[2].avgDays).toBeNull();
    });
  });

  describe("getTimeInStage", () => {
    it("returns null for stages nobody has left yet", async () => {
      repository.getRawTimeInStage.mockResolvedValue([
        { stage: "new", avgDays: "1.26" },
      ]);

      const stages = await service.getTimeInStage(range, admin);

      expect(stages[0]).toEqual({ stage: "New", avgDays: 1.3 });
      expect(stages.find((s) => s.stage === "Hired")?.avgDays).toBeNull();
    });
  });

  describe("getDashboardStats", () => {
    const row = {
      openPositionsCount: 5,
      openedLastMonth: 0,
      newApplicationsCount: 3,
      newSinceYesterday: 2,
      inPipelineCount: 4,
      adminPendingActions: 9,
      recruiterPendingActions: 7,
      hmPendingActions: 2,
    };

    it("shows each role its own pending actions count", async () => {
      repository.getRawDashboardStats.mockResolvedValue([row]);
      const recruiter = { sub: "r", role: UserRole.RECRUITER } as JwtPayload;
      const manager = { sub: "m", role: UserRole.HIRING_MANAGER } as JwtPayload;

      const recruiterStats = await service.getDashboardStats(recruiter);
      const managerStats = await service.getDashboardStats(manager);

      const pending = (stats: { title: string; value: string }[]) =>
        stats.find((s) => s.title === "PENDING ACTIONS")?.value;
      expect(pending(recruiterStats)).toBe("7");
      expect(pending(managerStats)).toBe("2");
    });

    it("describes what was counted instead of a fake trend", async () => {
      repository.getRawDashboardStats.mockResolvedValue([row]);

      const stats = await service.getDashboardStats(admin);
      const byTitle = Object.fromEntries(stats.map((s) => [s.title, s]));

      expect(byTitle["OPEN POSITIONS"]).toMatchObject({
        desc: "None opened in the last month",
        color: "gray",
      });
      expect(byTitle["NEW APPLICATIONS"]).toMatchObject({
        desc: "↑ 2 since yesterday",
        color: "green",
      });
      expect(byTitle["IN PIPELINE"].desc).not.toContain("conversion");
    });
  });
});

describe("isValidTimeZone", () => {
  it("accepts IANA zone names and rejects anything else", () => {
    expect(isValidTimeZone("Europe/Kyiv")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("'; DROP TABLE users; --")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
});
