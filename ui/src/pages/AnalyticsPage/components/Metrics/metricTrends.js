// Every label rounds the absolute value the same way, so the "flat" check and
// the number shown can never disagree (Math.round(-0.5) is -0, but 0.5 → 1).
const roundsToZero = (value) => Math.round(Math.abs(value)) === 0;

// Trend helpers for the key metric cards. A trend is a number (its sign gives
// the arrow), "New" (nothing in the previous period, something now) or null
// (nothing to compare — the card shows no trend line).

/** Relative change in %, for counts. */
export function getTrend(current, previous) {
  if (current == null || previous == null) {
    return null;
  }

  if (previous === 0) {
    return current > 0 ? "New" : null;
  }

  return ((current - previous) / previous) * 100;
}

/** Change in percentage points, for metrics that are already a percentage. */
export function getPointsTrend(current, previous) {
  if (current == null || previous == null) {
    return null;
  }

  return current - previous;
}

export function formatTrend(trend) {
  if (trend == null) {
    return null;
  }

  if (trend === "New") {
    return "New";
  }

  if (roundsToZero(trend)) {
    return "No change vs prev";
  }

  return `${Math.round(Math.abs(trend))}% vs prev`;
}

export function formatPointsTrend(points) {
  if (points == null) {
    return null;
  }

  if (roundsToZero(points)) {
    return "No change vs prev";
  }

  return `${Math.round(Math.abs(points))} pp vs prev`;
}

export function getTimeToHireTrendLabel(current, previous) {
  if (current == null || previous == null) {
    return null;
  }

  const daysDifference = Math.round(Math.abs(current - previous));

  if (daysDifference === 0) {
    return "No change vs prev";
  }

  return `${daysDifference}d ${current < previous ? "faster" : "slower"}`;
}

/** True when the trend should be drawn without an arrow, in a neutral colour. */
export function isFlatTrend(trend) {
  return typeof trend === "number" && roundsToZero(trend);
}
