import { describe, expect, it } from "vitest";
import {
  findStageBeforeRejection,
  getNextStage,
  getStageTransitionError,
} from "./stageRules";

const app = (stage, extra = {}) => ({
  stage,
  jobId: "job-1",
  job: { status: "active" },
  ...extra,
});

describe("getStageTransitionError", () => {
  it("lets an application move forward, skipping stages", () => {
    expect(getStageTransitionError(app("new"), "technical_interview")).toBe(
      null,
    );
  });

  it("lets an application move back one stage only", () => {
    expect(getStageTransitionError(app("offer"), "technical_interview")).toBe(
      null,
    );
    expect(getStageTransitionError(app("offer"), "screening")).toMatch(
      /back only one stage/,
    );
  });

  it("keeps an application without a job in New but lets it be rejected", () => {
    const noJob = app("new", { jobId: null, job: null });
    expect(getStageTransitionError(noJob, "screening")).toMatch(/Assign a job/);
    expect(getStageTransitionError(noJob, "rejected")).toBe(null);
    // An older record that got ahead without a job goes straight back to New.
    const stuck = app("pre_interview", { jobId: null, job: null });
    expect(getStageTransitionError(stuck, "new")).toBe(null);
    expect(getStageTransitionError(stuck, "screening")).toMatch(/Assign a job/);
  });

  it("allows only rejection on a closed or paused job", () => {
    const paused = app("screening", { job: { status: "paused" } });
    expect(getStageTransitionError(paused, "pre_interview")).toMatch(
      /only be rejected/,
    );
    expect(getStageTransitionError(paused, "rejected")).toBe(null);
  });

  it("keeps Hired final and hires only from Offer", () => {
    expect(getStageTransitionError(app("hired"), "rejected")).toMatch(
      /hired candidate/,
    );
    expect(
      getStageTransitionError(app("technical_interview"), "hired"),
    ).toMatch(/only from the Offer/);
  });

  it("restores a rejected application only to its previous stage", () => {
    const rejected = app("rejected");
    expect(getStageTransitionError(rejected, "screening", "screening")).toBe(
      null,
    );
    expect(getStageTransitionError(rejected, "offer", "screening")).toMatch(
      /rejected from/,
    );
  });
});

describe("getNextStage", () => {
  it("gives the next stage, but not for an application without a job", () => {
    expect(getNextStage(app("screening"))).toBe("pre_interview");
    expect(getNextStage(app("new", { jobId: null, job: null }))).toBe(null);
  });

  it("does not offer Hired or anything after a final stage", () => {
    expect(getNextStage(app("offer"))).toBe(null);
    expect(getNextStage(app("rejected"))).toBe(null);
    expect(getNextStage(app("hired"))).toBe(null);
  });
});

describe("findStageBeforeRejection", () => {
  it("takes the stage from the latest rejection in the history", () => {
    const events = [
      {
        type: "stage_changed",
        createdAt: "2026-10-01T10:00:00Z",
        payload: { from: "new", to: "rejected" },
      },
      {
        type: "stage_changed",
        createdAt: "2026-10-03T10:00:00Z",
        payload: { from: "pre_interview", to: "rejected" },
      },
    ];
    expect(findStageBeforeRejection(events)).toBe("pre_interview");
    expect(findStageBeforeRejection([])).toBe(null);
  });
});
