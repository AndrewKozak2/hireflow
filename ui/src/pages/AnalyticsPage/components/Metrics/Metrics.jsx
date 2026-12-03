import { useEffect, useMemo, useState } from "react";
import { SimpleGrid } from "@mantine/core";
import { AnalyticsService } from "../../../../services/AnalyticsService";
import { KeyMetricCard } from "./KeyMetricCard";
import { KeyMetricSkeleton } from "./KeyMetricSkeleton";
import {
  formatPointsTrend,
  formatTrend,
  getPointsTrend,
  getTimeToHireTrendLabel,
  getTrend,
} from "./metricTrends";

function buildMetricCards(data) {
  // Difference in days: its sign drives the arrow, the label says how many.
  const timeToHireTrend = getPointsTrend(
    data.current.avgTimeToHire,
    data.previous.avgTimeToHire,
  );
  const acceptanceTrend = getPointsTrend(
    data.current.offerAcceptanceRate,
    data.previous.offerAcceptanceRate,
  );
  const totalApplicationsTrend = getTrend(
    data.current.totalApplications,
    data.previous.totalApplications,
  );
  const aiCoverageTrend = getPointsTrend(
    data.current.aiCoverage,
    data.previous.aiCoverage,
  );

  return [
    {
      key: "averageTimeToHire",
      label: "Avg. time to hire",
      value:
        data.current.avgTimeToHire == null
          ? "—"
          : `${Math.round(data.current.avgTimeToHire)}d`,
      trend: timeToHireTrend,
      trendLabel: getTimeToHireTrendLabel(
        data.current.avgTimeToHire,
        data.previous.avgTimeToHire,
      ),
      positiveDirection: "down",
    },
    {
      key: "offerAcceptanceRate",
      label: "Offer acceptance",
      value:
        data.current.offerAcceptanceRate == null
          ? "—"
          : `${data.current.offerAcceptanceRate}%`,
      trend: acceptanceTrend,
      trendLabel: formatPointsTrend(acceptanceTrend),
      positiveDirection: "up",
    },
    {
      key: "totalApplications",
      label: "Total applications",
      value:
        data.current.totalApplications == null
          ? "—"
          : data.current.totalApplications,
      trend: totalApplicationsTrend,
      trendLabel: formatTrend(totalApplicationsTrend),
      positiveDirection: "up",
    },
    {
      key: "aiCoverage",
      label: "AI coverage",
      value:
        data.current.aiCoverage == null ? "—" : `${data.current.aiCoverage}%`,
      trend: aiCoverageTrend,
      trendLabel: formatPointsTrend(aiCoverageTrend),
      positiveDirection: "up",
    },
  ];
}

export function Metrics({ from, to }) {
  const [metricsData, setMetricsData] = useState(null);

  useEffect(() => {
    let ignore = false;

    AnalyticsService.getMetrics({ from, to })
      .then((data) => {
        if (ignore) {
          return;
        }

        setMetricsData(data);
      })
      .catch(() => {
        if (ignore) {
          return;
        }

        setMetricsData(null);
      });

    return () => {
      ignore = true;
    };
  }, [from, to]);

  const metrics = useMemo(
    () => (metricsData ? buildMetricCards(metricsData) : []),
    [metricsData],
  );

  return (
    <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
      {metricsData
        ? metrics.map((metric) => (
            <KeyMetricCard key={metric.key} metric={metric} />
          ))
        : Array.from({ length: 4 }, (_, index) => (
            <KeyMetricSkeleton key={index} />
          ))}
    </SimpleGrid>
  );
}
