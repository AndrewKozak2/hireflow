// The same stage rules as the API (api/src/applications/application-stage-rules.ts),
// so the screens offer only the moves the server accepts.

export const STAGE_ORDER = [
  "new",
  "screening",
  "pre_interview",
  "technical_interview",
  "offer",
  "hired",
];

const LOCKED_JOB_STATUSES = ["closed", "paused"];

const STAGE_LABELS = {
  new: "New",
  screening: "Screening",
  pre_interview: "Pre-interview",
  technical_interview: "Technical Interview",
  offer: "Offer",
  hired: "Hired",
  rejected: "Rejected",
};

export const getStageLabel = (stage) => STAGE_LABELS[stage] || stage;

/** True when the application's job no longer takes stage changes. */
export const isJobLocked = (application) =>
  Boolean(application?.jobId) &&
  LOCKED_JOB_STATUSES.includes(application?.job?.status);

/**
 * The stage a rejected application was in before its latest rejection, from
 * its stage history (`application.events`). Null when unknown.
 */
export function findStageBeforeRejection(events) {
  const rejection = (events || [])
    .filter(
      (event) =>
        event.type === "stage_changed" && event.payload?.to === "rejected",
    )
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
  const from = rejection?.payload?.from;
  return STAGE_ORDER.includes(from) ? from : null;
}

/**
 * Why the application cannot move to `to`, or null when it can.
 * `restoreStage` is the stage before the rejection, for rejected applications.
 */
export function getStageTransitionError(application, to, restoreStage = null) {
  const from = application?.stage;
  if (from === to) return "The application is already at this stage.";
  if (from === "hired") {
    return "A hired candidate cannot be moved to another stage.";
  }
  if (to === "rejected") return null;

  if (!application?.jobId && to !== "new") {
    return "Assign a job to the application before moving it forward.";
  }
  if (isJobLocked(application)) {
    return `The job is ${application.job.status}: applications can only be rejected.`;
  }

  if (from === "rejected") {
    if (!restoreStage) return "The stage before the rejection is unknown.";
    return to === restoreStage
      ? null
      : "A rejected application can only be restored to the stage it was rejected from.";
  }

  if (to === "hired" && from !== "offer") {
    return "A candidate can be hired only from the Offer stage.";
  }
  // An application that got ahead without a job goes straight back to New,
  // where a job can be assigned.
  if (!application?.jobId) return null;
  if (STAGE_ORDER.indexOf(to) < STAGE_ORDER.indexOf(from) - 1) {
    return "An application can be moved back only one stage at a time.";
  }
  return null;
}

/** The next stage in order, if the application may move there. */
export function getNextStage(application) {
  const index = STAGE_ORDER.indexOf(application?.stage);
  const next = index >= 0 ? STAGE_ORDER[index + 1] : undefined;
  if (!next || next === "hired") return null;
  return getStageTransitionError(application, next) ? null : next;
}
