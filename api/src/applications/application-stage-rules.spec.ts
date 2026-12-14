import {
  findStageBeforeRejection,
  getStageTransitionError,
} from "./application-stage-rules";
import { ApplicationStage as S } from "./enums/application-stage.enum";
import { ApplicationEventType } from "./enums/application-event-type.enum";
import { JobStatus } from "../job/enums/job-status.enum";

const withJob = { hasJob: true, jobStatus: JobStatus.ACTIVE };

describe("getStageTransitionError", () => {
  it("allows moving forward and skipping stages", () => {
    expect(
      getStageTransitionError({ from: S.NEW, to: S.SCREENING, ...withJob }),
    ).toBeNull();
    expect(
      getStageTransitionError({
        from: S.NEW,
        to: S.TECHNICAL_INTERVIEW,
        ...withJob,
      }),
    ).toBeNull();
    expect(
      getStageTransitionError({ from: S.SCREENING, to: S.OFFER, ...withJob }),
    ).toBeNull();
  });

  it("allows moving back one stage only", () => {
    expect(
      getStageTransitionError({
        from: S.TECHNICAL_INTERVIEW,
        to: S.PRE_INTERVIEW,
        ...withJob,
      }),
    ).toBeNull();
    expect(
      getStageTransitionError({
        from: S.TECHNICAL_INTERVIEW,
        to: S.SCREENING,
        ...withJob,
      }),
    ).toMatch(/back only one stage/);
    expect(
      getStageTransitionError({ from: S.OFFER, to: S.NEW, ...withJob }),
    ).toMatch(/back only one stage/);
  });

  it("allows Hired only from Offer", () => {
    expect(
      getStageTransitionError({ from: S.OFFER, to: S.HIRED, ...withJob }),
    ).toBeNull();
    expect(
      getStageTransitionError({
        from: S.TECHNICAL_INTERVIEW,
        to: S.HIRED,
        ...withJob,
      }),
    ).toMatch(/only from the Offer/);
  });

  it("keeps Hired final, rejection included", () => {
    expect(
      getStageTransitionError({ from: S.HIRED, to: S.OFFER, ...withJob }),
    ).toMatch(/hired candidate/);
    expect(
      getStageTransitionError({ from: S.HIRED, to: S.REJECTED, ...withJob }),
    ).toMatch(/hired candidate/);
  });

  it("rejects a move to the current stage", () => {
    expect(
      getStageTransitionError({
        from: S.SCREENING,
        to: S.SCREENING,
        ...withJob,
      }),
    ).toMatch(/already at this stage/);
  });

  it("keeps an application without a job in New, but allows rejecting it", () => {
    const noJob = { hasJob: false };
    expect(
      getStageTransitionError({ from: S.NEW, to: S.SCREENING, ...noJob }),
    ).toMatch(/Assign a job/);
    expect(
      getStageTransitionError({ from: S.NEW, to: S.REJECTED, ...noJob }),
    ).toBeNull();
    // An older record that got ahead without a job can still go back to New.
    expect(
      getStageTransitionError({ from: S.PRE_INTERVIEW, to: S.NEW, ...noJob }),
    ).toBeNull();
    expect(
      getStageTransitionError({
        from: S.PRE_INTERVIEW,
        to: S.SCREENING,
        ...noJob,
      }),
    ).toMatch(/Assign a job/);
    expect(
      getStageTransitionError({ from: S.SCREENING, to: S.NEW, ...noJob }),
    ).toBeNull();
  });

  it.each([JobStatus.CLOSED, JobStatus.PAUSED])(
    "allows only rejection while the job is %s",
    (jobStatus) => {
      const job = { hasJob: true, jobStatus };
      expect(
        getStageTransitionError({ from: S.NEW, to: S.SCREENING, ...job }),
      ).toMatch(/can only be rejected/);
      expect(
        getStageTransitionError({ from: S.SCREENING, to: S.NEW, ...job }),
      ).toMatch(/can only be rejected/);
      expect(
        getStageTransitionError({ from: S.SCREENING, to: S.REJECTED, ...job }),
      ).toBeNull();
    },
  );

  it("restores a rejected application only to the stage it was rejected from", () => {
    const rejected = {
      from: S.REJECTED,
      ...withJob,
      restoreStage: S.PRE_INTERVIEW,
    };
    expect(
      getStageTransitionError({ ...rejected, to: S.PRE_INTERVIEW }),
    ).toBeNull();
    expect(getStageTransitionError({ ...rejected, to: S.OFFER })).toMatch(
      /restored to the stage it was rejected from/,
    );
    expect(
      getStageTransitionError({
        from: S.REJECTED,
        to: S.SCREENING,
        ...withJob,
        restoreStage: null,
      }),
    ).toMatch(/before the rejection is unknown/);
  });

  it("does not restore while the job is closed", () => {
    expect(
      getStageTransitionError({
        from: S.REJECTED,
        to: S.SCREENING,
        hasJob: true,
        jobStatus: JobStatus.CLOSED,
        restoreStage: S.SCREENING,
      }),
    ).toMatch(/can only be rejected/);
  });
});

describe("findStageBeforeRejection", () => {
  const event = (createdAt: string, from: S, to: S) => ({
    type: ApplicationEventType.STAGE_CHANGED,
    createdAt,
    payload: { from, to },
  });

  it("returns the stage of the latest rejection", () => {
    expect(
      findStageBeforeRejection([
        event("2026-10-01T10:00:00Z", S.NEW, S.REJECTED),
        event("2026-10-02T10:00:00Z", S.REJECTED, S.NEW),
        event("2026-10-03T10:00:00Z", S.NEW, S.SCREENING),
        event("2026-10-04T10:00:00Z", S.SCREENING, S.REJECTED),
        {
          type: ApplicationEventType.COMMENT_ADDED,
          createdAt: "2026-10-05T10:00:00Z",
        },
      ]),
    ).toBe(S.SCREENING);
  });

  it("returns null without a rejection in the history", () => {
    expect(findStageBeforeRejection(undefined)).toBeNull();
    expect(
      findStageBeforeRejection([
        event("2026-10-01T10:00:00Z", S.NEW, S.SCREENING),
      ]),
    ).toBeNull();
  });
});
