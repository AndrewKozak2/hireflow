import React, { useState } from "react";
import {
  ActionIcon,
  Paper,
  Text,
  Group,
  Badge,
  RingProgress,
  Tooltip,
  Popover,
  Button,
  Stack,
} from "@mantine/core";
import { useDraggable } from "@dnd-kit/core";
import { useNavigate } from "react-router-dom";
import { IconChevronRight } from "@tabler/icons-react";
import { STAGES, SOURCE_META } from "../../../../constants/application";
import { ROUTES } from "../../../../routes/routes";

export function ApplicationCard({
  application,
  isOverlay,
  moveApplication,
  onHireRequest,
  isPipelineLocked = false,
}) {
  const [isMovePopoverOpen, setIsMovePopoverOpen] = useState(false);
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: application.id,
    });
  const isLocked =
    isPipelineLocked || ["hired", "rejected"].includes(application.stage);
  const dragProps = isLocked ? {} : { ...attributes, ...listeners };
  const navigate = useNavigate();

  const style = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    opacity: isDragging ? 0.3 : 1,
    cursor: isLocked ? "default" : isDragging ? "grabbing" : "grab",
    position: "relative",
    backgroundColor: "white",
    borderColor: isDragging ? "#228be6" : undefined,
  };

  const candidateName =
    `${application.candidate?.firstName || ""} ${application.candidate?.lastName || ""}`.trim() ||
    "Unknown Candidate";

  const daysInStage = calculateDaysInStage(application.updatedAt);
  const aiScore = application.aiScore || application.ai_score;
  const isAnalyzing =
    application.aiStatus === "processing" ||
    application.ai_status === "processing";

  const handleCardClick = () => {
    if (isDragging) return;
    navigate(ROUTES.APPLICATION_DETAIL.replace(":id", application.id));
  };

  const nextStage = getNextStage(application.stage);
  const stopCardInteraction = (event) => {
    event.stopPropagation();
  };
  const handleMoveBadgeClick = (event) => {
    event.stopPropagation();
    setIsMovePopoverOpen((opened) => !opened);
  };
  const handleMoveConfirm = (event) => {
    event.stopPropagation();
    setIsMovePopoverOpen(false);
    if (nextStage.id === "hired") {
      // Open hire confirmation modal instead of directly changing stage
      onHireRequest?.(application);
    } else {
      moveApplication(application.id, nextStage.id);
    }
  };

  return (
    <Paper
      ref={setNodeRef}
      {...dragProps}
      style={style}
      withBorder
      p="sm"
      radius="md"
      shadow={isOverlay ? "md" : "xs"}
      onClick={handleCardClick}
    >
      <Stack gap="sm">
        {/* Every card has the same two rows, so all cards are the same height. */}
        <Group justify="space-between" align="center" wrap="nowrap" gap={6}>
          {/* Up to two lines for the name, always two lines tall. */}
          <Text
            fw={700}
            size="sm"
            lh={1.3}
            lineClamp={2}
            title={candidateName}
            miw={0}
            style={{ minHeight: "2.6em" }}
          >
            {candidateName}
          </Text>
          <AiScoreBadge score={aiScore} isAnalyzing={isAnalyzing} />
        </Group>

        {/* mih keeps this row as tall as the move button, even without it. */}
        <Group
          justify="space-between"
          align="center"
          wrap="nowrap"
          gap={6}
          mih={22}
        >
          <Group gap={6} wrap="nowrap" miw={0}>
            <Tooltip label={`${daysInStage} days at this stage`}>
              <Badge
                size="xs"
                variant="outline"
                color={getDayColor(daysInStage)}
                style={{ flexShrink: 0 }}
              >
                {daysInStage}d
              </Badge>
            </Tooltip>
            <SourceBadge source={application.source} />
          </Group>

          {nextStage && !isPipelineLocked && (
            <Popover
              width={200}
              position="bottom"
              withArrow
              shadow="md"
              opened={isMovePopoverOpen}
              onChange={setIsMovePopoverOpen}
            >
              <Popover.Target>
                <Tooltip label={`Move to ${nextStage.label}`} withArrow>
                  <ActionIcon
                    size="sm"
                    radius="xl"
                    variant="light"
                    color="blue"
                    aria-label={`Move to ${nextStage.label}`}
                    style={{ flexShrink: 0 }}
                    onPointerDown={stopCardInteraction}
                    onMouseDown={stopCardInteraction}
                    // Keeps Enter/Space from starting a keyboard drag of the card.
                    onKeyDown={stopCardInteraction}
                    onClick={handleMoveBadgeClick}
                  >
                    <IconChevronRight size={14} />
                  </ActionIcon>
                </Tooltip>
              </Popover.Target>
              <Popover.Dropdown
                onPointerDown={stopCardInteraction}
                onMouseDown={stopCardInteraction}
                onKeyDown={stopCardInteraction}
                onClick={stopCardInteraction}
              >
                <Text size="xs" mb="xs">
                  Move to {nextStage.label}?
                </Text>
                <Group justify="flex-end">
                  <Button
                    size="compact-xs"
                    variant="filled"
                    onClick={handleMoveConfirm}
                  >
                    Confirm
                  </Button>
                </Group>
              </Popover.Dropdown>
            </Popover>
          )}
        </Group>
      </Stack>
    </Paper>
  );
}

// Fixed-size ring with the score inside, the same look as the score on the
// application page. flexShrink: 0 keeps it round next to a long name.
const SCORE_RING_SIZE = 36;

function AiScoreBadge({ score, isAnalyzing }) {
  if (isAnalyzing) {
    return (
      <Tooltip label="AI is analyzing candidate...">
        <RingProgress
          size={SCORE_RING_SIZE}
          thickness={3}
          roundCaps
          sections={[{ value: 100, color: "blue" }]}
          style={{ flexShrink: 0 }}
        />
      </Tooltip>
    );
  }

  if (score === undefined || score === null) return null;

  const color = score >= 70 ? "green" : score >= 50 ? "yellow" : "red";

  return (
    <Tooltip label={`AI Score: ${score}%`}>
      <RingProgress
        size={SCORE_RING_SIZE}
        thickness={3}
        roundCaps
        sections={[{ value: score, color }]}
        style={{ flexShrink: 0 }}
        label={
          <Text size="10px" fw={700} ta="center" c={`${color}.8`} lh={1}>
            {score}
          </Text>
        }
      />
    </Tooltip>
  );
}

function SourceBadge({ source }) {
  const s = source?.toLowerCase() || "manual";
  const { color, label } = SOURCE_META[s] || SOURCE_META.manual;

  return (
    <Badge size="xs" variant="light" color={color} style={{ flexShrink: 0 }}>
      {label}
    </Badge>
  );
}

function calculateDaysInStage(updatedAt) {
  if (!updatedAt) return 0;
  const lastUpdate = new Date(updatedAt);
  const now = new Date();
  const diffTime = Math.abs(now - lastUpdate);
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  return diffDays;
}

function getDayColor(days) {
  if (days >= 10) return "red";
  if (days >= 5) return "orange";
  return "gray";
}

function getNextStage(currentStage) {
  const activeStages = STAGES.filter(
    (s) => s.id !== "rejected" && s.id !== "hired",
  );
  const currentIndex = activeStages.findIndex((s) => s.id === currentStage);
  if (currentIndex === -1 || currentIndex === activeStages.length - 1)
    return null;
  return activeStages[currentIndex + 1];
}
