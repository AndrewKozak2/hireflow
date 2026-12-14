import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Select, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconLock,
  IconMail,
  IconUpload,
} from "@tabler/icons-react";
import { useOfferOutcome } from "../../../../hooks/useOfferOutcome";
import { ApplicationsService } from "../../../../services/ApplicationsService";
import { JobsService } from "../../../../services/JobsService";
import {
  findStageBeforeRejection,
  getNextStage,
  getStageLabel,
  getStageTransitionError,
  isJobLocked,
} from "../../../../utils/stageRules";
import { assignJobAndRunScreening } from "../../utils/assignJobAndRunScreening";
import { RejectionModal } from "../../../JobsPage/components/PipelineTab/RejectionModal";
import { HireConfirmationModal } from "../../../JobsPage/components/PipelineTab/HireConfirmationModal";
import { SendEmailModal } from "../SendEmailModal/SendEmailModal";

export function QuickActionsCard({ application, onRefresh }) {
  const [rejectionModalOpen, setRejectionModalOpen] = useState(false);
  const [sendEmailModalOpen, setSendEmailModalOpen] = useState(false);
  const [hireModalOpen, setHireModalOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isUploadingCv, setIsUploadingCv] = useState(false);
  const [isAssigningJob, setIsAssigningJob] = useState(false);
  const [activeJobs, setActiveJobs] = useState([]);
  const cvInputRef = useRef(null);

  const { handleAccept, isLoading: isAccepting } = useOfferOutcome(
    application,
    onRefresh,
    () => setHireModalOpen(true),
  );

  const currentStage = application?.stage;
  const isOffer = currentStage === "offer";
  const isTerminal = currentStage === "hired" || currentStage === "rejected";
  const hasJob = Boolean(application?.jobId);
  const jobLocked = isJobLocked(application);
  const hasCv = (application?.candidate?.cvs?.length ?? 0) > 0;
  const nextStage = getNextStage(application);
  const restoreStage =
    currentStage === "rejected"
      ? findStageBeforeRejection(application?.events)
      : null;
  const canRestore =
    Boolean(restoreStage) &&
    !getStageTransitionError(application, restoreStage, restoreStage);
  const needsJob = !hasJob && !isTerminal;
  // A job is assigned in New; an older record that got ahead without one is
  // first moved back there.
  const canPickJob = needsJob && currentStage === "new";

  // Active jobs for the "assign a job" picker, loaded only when needed.
  useEffect(() => {
    if (!canPickJob) return undefined;
    let isMounted = true;
    JobsService.getAll({ status: "active" })
      .then((response) => {
        const jobs = response?.data || response || [];
        if (isMounted) setActiveJobs(Array.isArray(jobs) ? jobs : []);
      })
      .catch((error) => console.error("Error fetching active jobs:", error));
    return () => {
      isMounted = false;
    };
  }, [canPickJob]);

  const changeStage = async (stage, errorMessage) => {
    if (!application?.id) return;
    try {
      await ApplicationsService.changeStage(application.id, stage);
      onRefresh?.();
    } catch (error) {
      notifications.show({
        title: "Error",
        message: error?.response?.data?.message || errorMessage,
        color: "red",
      });
    }
  };

  const handleMoveStage = () =>
    changeStage(nextStage, "Failed to move application stage");

  const handleRestore = () =>
    changeStage(restoreStage, "Failed to restore the application");

  const handleAssignJob = async (jobId) => {
    if (!application?.id || !jobId) return;
    setIsAssigningJob(true);
    try {
      const { screening } = await assignJobAndRunScreening(
        application.id,
        jobId,
      );
      onRefresh?.();
      // Screening needs a CV; without one it simply does not run.
      screening.then(() => onRefresh?.());
    } catch {
      notifications.show({
        title: "Error",
        message: "Couldn't assign the job. Try again in a moment.",
        color: "red",
      });
    } finally {
      setIsAssigningJob(false);
    }
  };

  const handleCvChange = async (event) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !application?.id) return;
    setIsUploadingCv(true);
    try {
      await ApplicationsService.uploadCv(application.id, file);
      onRefresh?.();
    } catch {
      notifications.show({
        title: "Error",
        message: "Failed to upload the CV",
        color: "red",
      });
    } finally {
      setIsUploadingCv(false);
    }
  };

  const handleSendEmail = async ({ to, subject, body }) => {
    if (!application?.id) return;
    setIsSending(true);
    try {
      await ApplicationsService.sendEmail(application.id, {
        to,
        subject,
        body,
      });
      setSendEmailModalOpen(false);
      notifications.show({
        title: "Email sent",
        message: `Email sent to ${to}`,
        color: "green",
      });
    } catch {
      notifications.show({
        title: "Error",
        message: "Failed to send email",
        color: "red",
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleRejectConfirm = async ({
    reason,
    comment,
    emailMessage,
    sendEmail,
    emailSubject,
  }) => {
    if (!application?.id) return;
    try {
      await ApplicationsService.changeStage(
        application.id,
        "rejected",
        reason,
        comment,
        emailMessage,
        sendEmail,
        emailSubject,
      );
      setRejectionModalOpen(false);
      onRefresh?.();
    } catch {
      notifications.show({
        title: "Error",
        message: "Failed to reject application",
        color: "red",
      });
    }
  };

  return (
    <Card withBorder radius="md" p="lg">
      <Stack gap="md">
        <Text size="xs" fw={600} c="dimmed" tt="uppercase" lts={0.5}>
          Quick Actions
        </Text>

        <Stack gap="sm">
          {canPickJob && (
            <Stack gap={6}>
              <Text size="sm" c="dimmed">
                Assign a job first: until then the application stays in New.
              </Text>
              <Select
                placeholder="Choose a job"
                data={activeJobs.map((job) => ({
                  value: job.id,
                  label: job.title,
                }))}
                searchable
                value={null}
                disabled={isAssigningJob}
                onChange={handleAssignJob}
                aria-label="Assign a job"
              />
            </Stack>
          )}

          {needsJob && !canPickJob && (
            <Stack gap={6}>
              <Text size="sm" c="dimmed">
                This application has no job. Move it back to New to assign one.
              </Text>
              <Button
                fullWidth
                variant="light"
                leftSection={<IconArrowBackUp size={16} />}
                onClick={() =>
                  changeStage("new", "Failed to move the application to New")
                }
              >
                Move back to New
              </Button>
            </Stack>
          )}

          {jobLocked && !isTerminal && (
            <Alert
              color="gray"
              variant="light"
              icon={<IconLock size={16} />}
              p="xs"
            >
              The job is {application.job.status}: the application can only be
              rejected.
            </Alert>
          )}

          {!hasCv && !isTerminal && (
            <Alert
              color="yellow"
              variant="light"
              icon={<IconAlertTriangle size={16} />}
              p="xs"
            >
              <Stack gap={6} align="flex-start">
                <Text size="sm">No CV: AI screening is not possible.</Text>
                <Button
                  size="compact-xs"
                  variant="light"
                  color="yellow"
                  leftSection={<IconUpload size={12} />}
                  loading={isUploadingCv}
                  onClick={() => cvInputRef.current?.click()}
                >
                  Upload CV
                </Button>
              </Stack>
              <input
                ref={cvInputRef}
                type="file"
                accept="application/pdf"
                hidden
                onChange={handleCvChange}
              />
            </Alert>
          )}

          {nextStage && (
            <Button fullWidth color="blue" onClick={handleMoveStage}>
              Move to {getStageLabel(nextStage)}
            </Button>
          )}

          {canRestore && (
            <Button
              fullWidth
              variant="light"
              leftSection={<IconArrowBackUp size={16} />}
              onClick={handleRestore}
            >
              Restore to {getStageLabel(restoreStage)}
            </Button>
          )}

          {isOffer && !jobLocked && (
            <Button
              fullWidth
              color="green"
              onClick={handleAccept}
              loading={isAccepting}
            >
              Accept Offer
            </Button>
          )}

          <Button
            fullWidth
            variant="default"
            leftSection={<IconMail size={16} />}
            onClick={() => setSendEmailModalOpen(true)}
          >
            Send email
          </Button>

          {!isTerminal && (
            <Button
              fullWidth
              variant="subtle"
              color="red"
              onClick={() => setRejectionModalOpen(true)}
            >
              Reject
            </Button>
          )}
        </Stack>
      </Stack>

      <RejectionModal
        opened={rejectionModalOpen}
        onClose={() => setRejectionModalOpen(false)}
        applicationId={application?.id}
        onConfirm={handleRejectConfirm}
        candidateName={
          [application?.candidate?.firstName, application?.candidate?.lastName]
            .filter(Boolean)
            .join(" ") || "the candidate"
        }
        jobTitle={application?.job?.title || "the position"}
      />

      <HireConfirmationModal
        opened={hireModalOpen}
        onClose={() => setHireModalOpen(false)}
        application={application}
        onSuccess={() => {
          setHireModalOpen(false);
          onRefresh?.();
        }}
      />

      <SendEmailModal
        key={application?.id}
        opened={sendEmailModalOpen}
        onClose={() => setSendEmailModalOpen(false)}
        onSend={handleSendEmail}
        candidateEmail={application?.candidate?.email || ""}
        candidateName={
          [application?.candidate?.firstName, application?.candidate?.lastName]
            .filter(Boolean)
            .join(" ") || "the candidate"
        }
        jobTitle={application?.job?.title || "the position"}
        isSending={isSending}
      />
    </Card>
  );
}
