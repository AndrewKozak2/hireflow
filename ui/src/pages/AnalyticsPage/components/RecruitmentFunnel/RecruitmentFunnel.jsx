import { useEffect, useState } from "react";
import {
  Box,
  Card,
  Center,
  Flex,
  Paper,
  Stack,
  Text,
  Title,
  Tooltip,
  useMantineTheme,
} from "@mantine/core";
import { AnalyticsService } from "../../../../services/AnalyticsService";
import { RecruitmentFunnelSkeleton } from "./RecruitmentFunnelSkeleton";

const MIN_VISIBLE_BAR_WIDTH = 30;

function getStageLabel(stage) {
  if (stage === "Technical Interview") {
    return "Technical";
  }

  return stage;
}

// The funnel is cumulative (each stage counts applications that reached it or
// went further), so "New" is every application received and each conversion
// to the next stage is at most 100%.
function buildFunnelViewModel(data) {
  const maxCount = Math.max(...data.map((stage) => stage.count), 0);

  return data.map((stage, index) => {
    const count = stage.count;
    const proportionalWidth =
      maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
    const previousCount = index > 0 ? data[index - 1].count : null;

    return {
      stage: stage.stage,
      label: getStageLabel(stage.stage),
      count,
      averageDays: stage.avgDays,
      width: count > 0 ? Math.max(proportionalWidth, 8) : 0,
      conversion:
        previousCount > 0 ? Math.round((count / previousCount) * 100) : null,
    };
  });
}

export function RecruitmentFunnel({ from, to }) {
  const theme = useMantineTheme();
  const [funnelData, setFunnelData] = useState(null);
  const [hoveredStage, setHoveredStage] = useState(null);

  useEffect(() => {
    let ignore = false;

    AnalyticsService.getFunnel({ from, to })
      .then((data) => {
        if (ignore) {
          return;
        }

        setFunnelData(data);
      })
      .catch(() => {
        if (ignore) {
          return;
        }

        setFunnelData([]);
      });

    return () => {
      ignore = true;
    };
  }, [from, to]);

  const stages = funnelData ? buildFunnelViewModel(funnelData) : [];
  const hasData = stages.some((stage) => stage.count > 0);
  const activeGradient = `linear-gradient(90deg, ${theme.colors.indigo[6]}, ${theme.colors.violetAccent[6]})`;

  if (!funnelData) {
    return <RecruitmentFunnelSkeleton />;
  }

  return (
    <Card
      withBorder
      radius="md"
      p="lg"
      h="100%"
      style={{ display: "flex", flexDirection: "column" }}
    >
      <Title order={3} fz={15} c={theme.colors.gray[9]}>
        Recruitment funnel
      </Title>
      <Text size="xs" c={theme.colors.gray[6]} mb={15}>
        Applications received in this period that reached each stage or further
      </Text>

      {!hasData ? (
        <Center py="xl">
          <Text c={theme.colors.gray[6]}>
            No application data for this period
          </Text>
        </Center>
      ) : (
        <Box style={{ flex: 1 }}>
          <Stack gap={4} h="100%" justify="space-between">
            {stages.map((stage) => {
              const isHovered = hoveredStage === stage.stage;
              const barWidth =
                stage.width === 0 ? MIN_VISIBLE_BAR_WIDTH : `${stage.width}%`;

              return (
                <Flex key={stage.stage} py={6} align="center" gap="md">
                  <Text
                    size="sm"
                    fw={500}
                    miw={110}
                    c={theme.colors.gray[9]}
                    style={{ flexShrink: 0 }}
                  >
                    {stage.label}
                  </Text>

                  <Box
                    style={{
                      flex: 1,
                      minWidth: MIN_VISIBLE_BAR_WIDTH,
                    }}
                  >
                    <Tooltip
                      withArrow
                      transitionProps={{ transition: "fade", duration: 120 }}
                      label={
                        <Stack gap={2}>
                          <Text size="xs" c={theme.white}>
                            {stage.count} applications
                          </Text>
                          {stage.conversion != null && (
                            <Text size="xs" c={theme.white}>
                              {stage.conversion}% of the previous stage
                            </Text>
                          )}
                          <Text size="xs" c={theme.white}>
                            {stage.averageDays == null
                              ? "No completed stays at this stage yet"
                              : `Avg ${stage.averageDays.toFixed(1)} days at this stage`}
                          </Text>
                        </Stack>
                      }
                    >
                      <Paper
                        radius="xs"
                        h={28}
                        bg={
                          stage.count === 0 ? theme.colors.gray[1] : undefined
                        }
                        w={barWidth}
                        miw={MIN_VISIBLE_BAR_WIDTH}
                        onMouseEnter={() => setHoveredStage(stage.stage)}
                        onMouseLeave={() => setHoveredStage(null)}
                        style={{
                          background:
                            stage.count > 0 ? activeGradient : undefined,
                          boxShadow: isHovered ? theme.shadows.sm : undefined,
                          transform: isHovered ? "translateY(-1px)" : undefined,
                          transition:
                            "width 160ms ease, box-shadow 120ms ease, transform 120ms ease",
                        }}
                      />
                    </Tooltip>
                  </Box>

                  <Flex
                    w={88}
                    gap={8}
                    align="baseline"
                    justify="flex-end"
                    style={{ flexShrink: 0 }}
                  >
                    <Text size="sm" fw={600} c={theme.colors.gray[9]}>
                      {stage.count}
                    </Text>
                    <Text size="xs" c={theme.colors.gray[6]} w={36} ta="right">
                      {stage.conversion == null ? "" : `${stage.conversion}%`}
                    </Text>
                  </Flex>
                </Flex>
              );
            })}
          </Stack>
        </Box>
      )}
    </Card>
  );
}
