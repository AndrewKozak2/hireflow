import React, { useRef, useState } from "react";
import { Group, Stack, ScrollArea, Box, Skeleton, Alert } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconInfoCircle } from "@tabler/icons-react";
import {
  DndContext,
  DragOverlay,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { PipelineColumn } from "./PipelineColumn.jsx";
import { ApplicationCard } from "./ApplicationCard.jsx";
import { RejectionModal } from "./RejectionModal.jsx";
import { HireConfirmationModal } from "./HireConfirmationModal.jsx";
import { PipelineMinimap } from "./PipelineMinimap.jsx";
import { getStageTransitionError } from "../../../../utils/stageRules.js";

import {
  STAGES,
  dropAnimationConfig,
} from "../../../../constants/application.js";

export function PipelineTab({
  collapsedColumns,
  onToggleColumn,
  groupedApplications = {},
  isLoadingApplications,
  errorApplications,
  moveApplication,
  onRefreshApplications,
  isPipelineLocked = false,
}) {
  const [activeId, setActiveId] = useState(null);
  const [rejectionData, setRejectionData] = useState(null);
  const [hireData, setHireData] = useState(null);
  const viewportRef = useRef(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  if (isLoadingApplications) {
    return (
      <Group
        align="flex-start"
        wrap="nowrap"
        gap="md"
        style={{ overflowX: "auto", paddingBottom: 16 }}
      >
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Box key={i} w={280} mih={500}>
            <Skeleton height={40} mb="md" radius="md" />
            <Stack gap="sm">
              <Skeleton height={100} radius="md" />
              <Skeleton height={100} radius="md" />
            </Stack>
          </Box>
        ))}
      </Group>
    );
  }

  if (errorApplications) {
    return (
      <Alert color="red" title="Error" icon={<IconInfoCircle />}>
        {errorApplications}
      </Alert>
    );
  }

  const handleDragStart = (event) => {
    setActiveId(event.active.id);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveId(null);

    const showBlocked = (message) =>
      notifications.show({ title: "Move Blocked", message, color: "orange" });

    // On a locked job the other columns do not accept a drop, so `over` is
    // empty there; explain why instead of silently snapping the card back.
    if (isPipelineLocked && over?.id !== "rejected") {
      showBlocked(
        "The job is closed or paused: applications can only be rejected.",
      );
      return;
    }

    if (!over) return;

    const applicationId = active.id;
    const newStage = over.id;

    const allApps = Object.values(groupedApplications || {}).flat();
    const application = allApps.find((app) => app.id === applicationId);
    if (!application) return;

    if (application.stage === newStage) return;

    const transitionError = getStageTransitionError(application, newStage);
    if (transitionError) {
      showBlocked(transitionError);
      return;
    }

    if (newStage === "rejected") {
      const candidateName = [
        application.candidate?.firstName,
        application.candidate?.lastName,
      ]
        .filter(Boolean)
        .join(" ");
      setRejectionData({
        applicationId,
        candidateName: candidateName || "the candidate",
        jobTitle: application.job?.title || "the position",
      });
    } else if (newStage === "hired") {
      // Intercept: open hire confirmation modal instead of calling API directly
      setHireData({ applicationId, application });
    } else {
      moveApplication(applicationId, newStage);
    }
  };

  const activeApplication = activeId
    ? Object.values(groupedApplications || {})
        .flat()
        .find((app) => app.id === activeId)
    : null;

  return (
    <Box>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <Group justify="flex-end" mb="xs" mih={0}>
          <PipelineMinimap
            viewportRef={viewportRef}
            layoutKey={JSON.stringify({
              collapsedColumns,
              counts: STAGES.map((s) => groupedApplications[s.id]?.length || 0),
            })}
          />
        </Group>
        <ScrollArea offsetScrollbars viewportRef={viewportRef}>
          <Group align="flex-start" wrap="nowrap" gap="sm" pb="xl">
            {STAGES.map((stage) => (
              <PipelineColumn
                key={stage.id}
                id={stage.id}
                title={stage.label}
                count={groupedApplications[stage.id]?.length || 0}
                applications={groupedApplications[stage.id] || []}
                isCollapsed={collapsedColumns?.[stage.id]}
                onToggle={() => onToggleColumn(stage.id)}
                moveApplication={moveApplication}
                isPipelineLocked={isPipelineLocked}
                onHireRequest={(application) =>
                  setHireData({ applicationId: application.id, application })
                }
              />
            ))}
          </Group>
        </ScrollArea>

        <DragOverlay dropAnimation={dropAnimationConfig}>
          {activeApplication ? (
            <ApplicationCard
              application={activeApplication}
              isOverlay
              moveApplication={moveApplication}
              isPipelineLocked={isPipelineLocked}
            />
          ) : null}
        </DragOverlay>
      </DndContext>

      <RejectionModal
        opened={!!rejectionData}
        onClose={() => setRejectionData(null)}
        applicationId={rejectionData?.applicationId}
        candidateName={rejectionData?.candidateName}
        jobTitle={rejectionData?.jobTitle}
        onConfirm={({
          reason,
          comment,
          emailMessage,
          sendEmail,
          emailSubject,
        }) => {
          moveApplication(
            rejectionData.applicationId,
            "rejected",
            reason,
            comment,
            emailMessage,
            sendEmail,
            emailSubject,
          );
          setRejectionData(null);
        }}
      />

      <HireConfirmationModal
        opened={!!hireData}
        onClose={() => setHireData(null)}
        application={hireData?.application}
        onSuccess={() => {
          setHireData(null);
          onRefreshApplications?.();
        }}
      />
    </Box>
  );
}
