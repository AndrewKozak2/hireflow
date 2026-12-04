import {
  Avatar,
  Badge,
  Flex,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { useDateTime } from "../../../hooks/useDateTime";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "../../../routes/routes";
import { formatSourceName } from "../../AnalyticsPage/components/SourceBreakdown/helper";
import { useState } from "react";
import classes from "./NewApplicationsTable.module.css";

const LIST_MAX_HEIGHT = 440;

function getInitials(firstName, lastName, email) {
  if (firstName && lastName) {
    return `${firstName[0]}${lastName[0]}`.toUpperCase();
  }
  if (email) {
    return email[0].toUpperCase();
  }
  return "?";
}

// Same hues as the analytics source chart (SourceBreakdown/helper.js), as
// Mantine palette names. The stored values are lower_snake_case.
const SOURCE_BADGE_COLORS = {
  djinni: "green",
  dou: "blue",
  linkedin: "indigo",
  referral: "orange",
  email: "teal",
};

function getSourceBadgeDetails(source) {
  return {
    color: SOURCE_BADGE_COLORS[source?.toLowerCase()] ?? "gray",
    label: formatSourceName(source) || "Unknown",
  };
}

export function NewApplicationsTable({ applications }) {
  const { formatRelativeDate } = useDateTime();
  const navigate = useNavigate();

  const handleViewApplication = (id) => {
    navigate(ROUTES.APPLICATION_DETAIL.replace(":id", id));
  };

  const getScoreColor = (val) =>
    val >= 70 ? "green" : val < 70 && val >= 50 ? "yellow" : "red";

  // The bottom fade is shown until the list is scrolled to its end.
  const [atBottom, setAtBottom] = useState(false);
  const handleScroll = (viewport) => {
    if (!viewport) return;
    setAtBottom(
      viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 4,
    );
  };

  return (
    // About seven rows are visible; the rest scroll inside the card instead of
    // stretching the dashboard.
    <div
      className={classes.wrapper}
      data-at-bottom={atBottom || applications.length <= 7}
    >
      <ScrollArea.Autosize
        mah={LIST_MAX_HEIGHT}
        type="auto"
        scrollbarSize={10}
        classNames={{ scrollbar: classes.scrollbar, thumb: classes.thumb }}
        viewportProps={{ onScroll: (e) => handleScroll(e.currentTarget) }}
      >
        <Stack gap={0} w="100%" className={classes.content}>
          {applications.map((app) => {
            const hasFullDetail =
              app.candidate?.firstName || app.candidate?.lastName;
            const displayName = hasFullDetail
              ? `${app.candidate.firstName} ${app.candidate.lastName}`
              : app.candidate?.email || "Unnamed applicant";

            const jobTitle = app.job?.title || "Unknown Job";
            const initials = getInitials(
              app.candidate?.firstName,
              app.candidate?.lastName,
              displayName,
            );
            const sourceDetails = getSourceBadgeDetails(app.source);

            return (
              <UnstyledButton
                key={app.id}
                onClick={() => handleViewApplication(app.id)}
                py="sm"
                w="100%"
                style={{
                  borderBottom: "1px solid var(--mantine-color-gray-2)",
                }}
              >
                <Flex
                  align="center"
                  justify="space-between"
                  wrap="nowrap"
                  gap="md"
                >
                  <Flex align="center" gap="md" miw={0} style={{ flex: 1 }}>
                    <Avatar color="blue" radius="xl" size="md">
                      {initials}
                    </Avatar>

                    <Stack gap={2} miw={0}>
                      <Text fw={600} size="sm" c="blue.7" truncate>
                        {displayName}
                      </Text>

                      {!hasFullDetail ? (
                        <Text size="xs" c="red" fw={500}>
                          ⚠️ Not matched
                        </Text>
                      ) : (
                        <Text size="xs" c="dimmed" truncate>
                          {jobTitle}
                        </Text>
                      )}
                    </Stack>
                  </Flex>

                  <Flex align="center" gap="lg" style={{ flexShrink: 0 }}>
                    <Badge
                      color={sourceDetails.color}
                      variant="light"
                      size="sm"
                    >
                      {sourceDetails.label}
                    </Badge>

                    <Flex align="center" justify="center" w={64}>
                      {app.aiScore != null ? (
                        <Badge
                          color={getScoreColor(app.aiScore)}
                          variant="light"
                          radius="xl"
                          size="md"
                        >
                          {app.aiScore}%
                        </Badge>
                      ) : app.source === "email" ? (
                        <Tooltip label="No AI score yet">
                          <Badge color="gray" variant="light" size="sm">
                            No CV
                          </Badge>
                        </Tooltip>
                      ) : (
                        <Tooltip label="Not scored yet">
                          <Text size="sm" c="dimmed">
                            —
                          </Text>
                        </Tooltip>
                      )}
                    </Flex>

                    <Text size="xs" c="dimmed" w={72} ta="right">
                      {app.createdAt ? formatRelativeDate(app.createdAt) : ""}
                    </Text>
                  </Flex>
                </Flex>
              </UnstyledButton>
            );
          })}
        </Stack>
      </ScrollArea.Autosize>
    </div>
  );
}
