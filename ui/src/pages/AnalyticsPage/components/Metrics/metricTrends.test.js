import { describe, expect, it } from "vitest";
import {
  formatPointsTrend,
  formatTrend,
  getPointsTrend,
  getTimeToHireTrendLabel,
  getTrend,
  isFlatTrend,
} from "./metricTrends";

describe("getTrend", () => {
  it("returns no trend when either period has no value", () => {
    expect(getTrend(null, 5)).toBeNull();
    expect(getTrend(5, null)).toBeNull();
  });

  it("returns 'New' only when something appeared after nothing", () => {
    expect(getTrend(3, 0)).toBe("New");
    expect(getTrend(0, 0)).toBeNull();
  });

  it("returns the relative change in percent", () => {
    expect(getTrend(15, 10)).toBe(50);
    expect(getTrend(5, 10)).toBe(-50);
  });
});

describe("getPointsTrend / formatPointsTrend", () => {
  it("compares percentages in percentage points, not relative percent", () => {
    expect(getPointsTrend(60, 50)).toBe(10);
    expect(formatPointsTrend(getPointsTrend(60, 50))).toBe("10 pp vs prev");
  });

  it("has no trend when a period has no rate", () => {
    expect(getPointsTrend(null, 50)).toBeNull();
    expect(formatPointsTrend(null)).toBeNull();
  });
});

describe("labels for no change", () => {
  it("says 'No change' instead of an arrow with 0", () => {
    expect(formatTrend(0)).toBe("No change vs prev");
    expect(formatPointsTrend(0.2)).toBe("No change vs prev");
    expect(isFlatTrend(0.2)).toBe(true);
    expect(isFlatTrend(3)).toBe(false);
    expect(isFlatTrend("New")).toBe(false);
  });
});

describe("getTimeToHireTrendLabel", () => {
  it("has no label when a period had no hires", () => {
    expect(getTimeToHireTrendLabel(null, 12)).toBeNull();
    expect(getTimeToHireTrendLabel(12, null)).toBeNull();
  });

  it("says faster or slower by whole days", () => {
    expect(getTimeToHireTrendLabel(10, 14)).toBe("4d faster");
    expect(getTimeToHireTrendLabel(14, 10)).toBe("4d slower");
    expect(getTimeToHireTrendLabel(10.2, 10)).toBe("No change vs prev");
  });

  it("agrees with the flat check on a half-day difference", () => {
    for (const [current, previous] of [
      [10, 10.5],
      [10.5, 10],
    ]) {
      const label = getTimeToHireTrendLabel(current, previous);
      const flat = isFlatTrend(getPointsTrend(current, previous));
      expect(flat).toBe(label === "No change vs prev");
    }
  });
});
