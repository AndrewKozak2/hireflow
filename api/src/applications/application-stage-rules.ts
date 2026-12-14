import { ApplicationStage } from "./enums/application-stage.enum";
import { ApplicationEventType } from "./enums/application-event-type.enum";
import { JobStatus } from "../job/enums/job-status.enum";

/** The hiring stages in order. Rejected sits outside this order. */
export const STAGE_ORDER: ApplicationStage[] = [
  ApplicationStage.NEW,
  ApplicationStage.SCREENING,
  ApplicationStage.PRE_INTERVIEW,
  ApplicationStage.TECHNICAL_INTERVIEW,
  ApplicationStage.OFFER,
  ApplicationStage.HIRED,
];

/** Job statuses in which applications can only be rejected. */
const LOCKED_JOB_STATUSES: JobStatus[] = [JobStatus.CLOSED, JobStatus.PAUSED];

export interface StageTransitionInput {
  from: ApplicationStage;
  to: ApplicationStage;
  /** Whether the application is linked to a job. */
  hasJob: boolean;
  jobStatus?: JobStatus | null;
  /** For a rejected application: the stage it was rejected from. */
  restoreStage?: ApplicationStage | null;
}

/**
 * Checks a stage change and returns why it is not allowed, or null when it is.
 *
 * - Rejecting is allowed from any stage except Hired.
 * - Hired is final; a rejected application can only go back to the stage it
 *   was rejected from.
 * - Without a job an application stays in New (or is rejected).
 * - While the job is closed or paused, applications can only be rejected.
 * - Forward moves may skip stages; backward moves go one stage at a time.
 *   Hired is reached only from Offer.
 */
export function getStageTransitionError({
  from,
  to,
  hasJob,
  jobStatus,
  restoreStage,
}: StageTransitionInput): string | null {
  if (from === to) return "The application is already at this stage";
  if (from === ApplicationStage.HIRED) {
    return "A hired candidate cannot be moved to another stage";
  }
  if (to === ApplicationStage.REJECTED) return null;

  if (!hasJob && to !== ApplicationStage.NEW) {
    return "Assign a job to the application before moving it forward";
  }
  if (hasJob && jobStatus && LOCKED_JOB_STATUSES.includes(jobStatus)) {
    return `The job is ${jobStatus}: applications can only be rejected`;
  }

  if (from === ApplicationStage.REJECTED) {
    if (!restoreStage) {
      return "The stage before the rejection is unknown";
    }
    return to === restoreStage
      ? null
      : "A rejected application can only be restored to the stage it was rejected from";
  }

  if (to === ApplicationStage.HIRED && from !== ApplicationStage.OFFER) {
    return "A candidate can be hired only from the Offer stage";
  }

  // An application that got ahead without a job goes straight back to New,
  // where a job can be assigned.
  if (!hasJob) return null;

  const fromIndex = STAGE_ORDER.indexOf(from);
  const toIndex = STAGE_ORDER.indexOf(to);
  if (toIndex < fromIndex - 1) {
    return "An application can be moved back only one stage at a time";
  }
  return null;
}

interface StageEventLike {
  type: ApplicationEventType;
  createdAt: Date | string;
  payload?: Record<string, unknown> | null;
}

/**
 * The stage an application was in before its latest rejection, taken from the
 * stage history. Null when the history has no rejection.
 */
export function findStageBeforeRejection(
  events: StageEventLike[] | undefined,
): ApplicationStage | null {
  const rejection = (events ?? [])
    .filter(
      (event) =>
        event.type === ApplicationEventType.STAGE_CHANGED &&
        event.payload?.to === ApplicationStage.REJECTED,
    )
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )[0];
  const from = rejection?.payload?.from;
  return STAGE_ORDER.includes(from as ApplicationStage)
    ? (from as ApplicationStage)
    : null;
}
