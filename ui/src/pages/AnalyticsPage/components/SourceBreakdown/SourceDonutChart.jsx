import { DonutChart } from "@mantine/charts";
import { useMemo, useState } from "react";
import styles from "./SourceDonutChart.module.css";
import { getSourceColor, formatSourceName } from "./helper";

export const SourceDonutChart = ({ data = [], activeSource, onSelect }) => {
  const chartData = useMemo(() => {
    return data.map((item) => ({
      name: item.source,
      value: item.total,
      source: item.source,
      color: getSourceColor(formatSourceName(item.source)),
    }));
  }, [data]);

  const total = useMemo(() => {
    return chartData.reduce((sum, item) => sum + item.value, 0);
  }, [chartData]);

  const [hoveredSource, setHoveredSource] = useState(null);
  // The centre shows the hovered segment, else the selected one, else the
  // total. A floating tooltip on a 160px donut covered the ring and the label.
  const focused = chartData.find(
    (item) => item.source === (hoveredSource ?? activeSource),
  );
  const focusedPercent =
    focused && total > 0 ? ((focused.value / total) * 100).toFixed(1) : null;

  return (
    <div className={styles.wrapperDonut}>
      <DonutChart
        data={chartData.map((item) => ({
          ...item,
          opacity: activeSource && item.source !== activeSource ? 0.3 : 1,
        }))}
        size={160}
        thickness={22}
        withTooltip={false}
        withLabels={false}
        pieProps={{
          onClick: (data) => {
            if (data?.payload?.source) {
              onSelect?.(data.payload.source);
            }
          },
          onMouseEnter: (data) =>
            setHoveredSource(data?.payload?.source ?? null),
          onMouseLeave: () => setHoveredSource(null),
          style: { cursor: "pointer" },
        }}
      />

      <div className={styles.centerLabel}>
        {focused ? (
          <>
            <span className={styles.centerName}>
              <span
                className={styles.centerDot}
                style={{ background: focused.color }}
              />
              <span className={styles.centerNameText}>
                {formatSourceName(focused.source)}
              </span>
            </span>
            <span className={styles.centerValue}>{focused.value}</span>
            <span className={styles.centerCaption}>{focusedPercent}%</span>
          </>
        ) : (
          <>
            <span className={styles.centerValue}>{total}</span>
            <span className={styles.centerCaption}>total</span>
          </>
        )}
      </div>
    </div>
  );
};
