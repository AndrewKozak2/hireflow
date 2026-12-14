import {
  BadRequestException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { UserRole } from "../auth/enums/userRole.enum";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import * as mammoth from "mammoth";
import { Readable } from "stream";
import { DataSource } from "typeorm";
import { ApplicationStage } from "./enums/application-stage.enum";
import { ApplicationEventType } from "./enums/application-event-type.enum";
import { JobStatus } from "../job/enums/job-status.enum";
import { ApplicationsService } from "./applications.service";
import { Application } from "./entities/application.entity";
import { ApplicationEvent } from "./entities/application-event.entity";
import { ScoreCard } from "./entities/score-card.entity";
import { ApplicationComment } from "./entities/application-comment.entity";
import { CandidateCv } from "../candidate/entities/candidate-cv.entity";
import { Candidate } from "../candidate/entities/candidate.entity";
import { RecruitmentCost } from "../recruitment-costs/entity/recruitment-cost.entity";
import { StorageService } from "../storage/storage.service";
import { MailService } from "../shared/services/mail.service";
import { GenerateRejectionLetterService } from "../llm/tasks/generate-rejection-letter/generate-rejection-letter.service";
import { NotificationsService } from "../notifications/notifications.service";
import { LlmClientService } from "../llm/llm-client.service";
import { AiScreeningService } from "../llm/tasks/ai-screening/ai-screening.service";
import { GenerateScoreCardService } from "../llm/tasks/generate-score-card/generate-score-card.service";

jest.mock("pdf-parse", () => jest.fn());
jest.mock("mammoth", () => ({ extractRawText: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mockPdf = require("pdf-parse") as jest.Mock;
const mockExtractRawText = mammoth.extractRawText as jest.Mock;

describe("ApplicationsService", () => {
  let service: ApplicationsService;

  const mockApplicationRepository = {
    update: jest.fn(),
    save: jest.fn(),
    preload: jest.fn(),
  };
  const mockCandidateCvRepository = { find: jest.fn() };
  const mockStorageService = { download: jest.fn() };
  const mockLlmClientService = { runTask: jest.fn() };
  const mockAiScreeningService = { evaluateCandidate: jest.fn() };
  const mockCandidateRepository = { update: jest.fn() };

  const application = {
    id: "application-1",
    candidateId: "candidate-1",
    job: { title: "Backend Developer", requirements: "NestJS\nPostgreSQL" },
  } as unknown as Application;

  const storedCv = (
    originalFilename: string,
    fileUrl = `cvs/${originalFilename}`,
  ) => ({ originalFilename, fileUrl }) as CandidateCv;

  const filesByKey = (files: Record<string, Buffer>) =>
    mockStorageService.download.mockImplementation((key: string) =>
      Promise.resolve(Readable.from([files[key]])),
    );

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

    mockLlmClientService.runTask.mockResolvedValue({ skills: ["NestJS"] });
    mockAiScreeningService.evaluateCandidate.mockResolvedValue({
      matchPercentage: 82,
      recommendation: "proceed",
      summary: "Strong backend match",
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        {
          provide: getRepositoryToken(Application),
          useValue: mockApplicationRepository,
        },
        { provide: getRepositoryToken(ApplicationEvent), useValue: {} },
        { provide: getRepositoryToken(ScoreCard), useValue: {} },
        { provide: getRepositoryToken(ApplicationComment), useValue: {} },
        {
          provide: getRepositoryToken(CandidateCv),
          useValue: mockCandidateCvRepository,
        },
        { provide: getRepositoryToken(RecruitmentCost), useValue: {} },
        {
          provide: getRepositoryToken(Candidate),
          useValue: mockCandidateRepository,
        },
        { provide: StorageService, useValue: mockStorageService },
        { provide: MailService, useValue: {} },
        { provide: GenerateRejectionLetterService, useValue: {} },
        { provide: NotificationsService, useValue: {} },
        { provide: DataSource, useValue: {} },
        { provide: LlmClientService, useValue: mockLlmClientService },
        { provide: AiScreeningService, useValue: mockAiScreeningService },
        { provide: GenerateScoreCardService, useValue: {} },
      ],
    }).compile();

    service = module.get<ApplicationsService>(ApplicationsService);
    jest.spyOn(service, "findOne").mockResolvedValue(application);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe("runScreeningFromExistingCv — candidate skills", () => {
    const withCandidate = (
      job: { title: string; requirements: string } | null,
    ) =>
      jest.spyOn(service, "findOne").mockResolvedValue({
        ...application,
        job,
        candidate: { skills: ["Go"], phone: "", linkedinUrl: "" },
      } as unknown as Application);

    beforeEach(() => {
      mockCandidateCvRepository.find.mockResolvedValue([storedCv("cv.docx")]);
      filesByKey({ "cvs/cv.docx": Buffer.from("PK\x03\x04docx") });
      mockExtractRawText.mockResolvedValue({ value: "DOCX CV text" });
      mockLlmClientService.runTask.mockResolvedValue({
        skills: ["NestJS"],
        phone: null,
        links: [],
      });
    });

    it("should save the CV skills and the skills the screening extracted", async () => {
      withCandidate({
        title: "Backend Developer",
        requirements: "NestJS\nPostgreSQL",
      });
      mockAiScreeningService.evaluateCandidate.mockResolvedValue({
        matchPercentage: 82,
        recommendation: "proceed",
        summary: "Strong backend match",
        extractedSkills: ["PostgreSQL", "NestJS"],
      });

      await service.runScreeningFromExistingCv(application.id);

      expect(mockCandidateRepository.update).toHaveBeenCalledWith(
        "candidate-1",
        { skills: ["Go", "NestJS", "PostgreSQL"] },
      );
    });

    it("should save the CV skills even when the job has no requirements to screen against", async () => {
      withCandidate({ title: "Junior FrontEnd", requirements: "" });

      await service.runScreeningFromExistingCv(application.id);

      expect(mockAiScreeningService.evaluateCandidate).not.toHaveBeenCalled();
      expect(mockApplicationRepository.update).not.toHaveBeenCalled();
      expect(mockCandidateRepository.update).toHaveBeenCalledWith(
        "candidate-1",
        { skills: ["Go", "NestJS"] },
      );
    });
  });

  describe("runScreeningFromExistingCv", () => {
    it("should screen a candidate whose latest CV is a DOCX", async () => {
      mockCandidateCvRepository.find.mockResolvedValue([storedCv("cv.docx")]);
      filesByKey({ "cvs/cv.docx": Buffer.from("PK\x03\x04docx") });
      mockExtractRawText.mockResolvedValue({ value: "DOCX CV text" });

      await service.runScreeningFromExistingCv(application.id);

      expect(mockPdf).not.toHaveBeenCalled();
      expect(mockLlmClientService.runTask).toHaveBeenCalledWith(
        expect.anything(),
        { extractedText: "DOCX CV text" },
      );
      expect(mockApplicationRepository.update).toHaveBeenCalledWith(
        application.id,
        expect.objectContaining({ aiScore: 82 }),
      );
    });

    it("should skip non-CV attachments without downloading them", async () => {
      mockCandidateCvRepository.find.mockResolvedValue([
        storedCv("contact.vcf"),
        storedCv("logo.png"),
        storedCv("cv.pdf"),
      ]);
      filesByKey({ "cvs/cv.pdf": Buffer.from("%PDF-1.7") });
      mockPdf.mockResolvedValue({ text: "PDF CV text" });

      await service.runScreeningFromExistingCv(application.id);

      expect(mockStorageService.download).toHaveBeenCalledTimes(1);
      expect(mockStorageService.download).toHaveBeenCalledWith("cvs/cv.pdf");
      expect(mockLlmClientService.runTask).toHaveBeenCalledWith(
        expect.anything(),
        { extractedText: "PDF CV text" },
      );
    });

    it("should detect a nameless stored CV by its bytes", async () => {
      mockCandidateCvRepository.find.mockResolvedValue([
        storedCv("view", "email-ingestion/msg/view"),
      ]);
      filesByKey({
        "email-ingestion/msg/view": Buffer.from("PK\x03\x04docx"),
      });
      mockExtractRawText.mockResolvedValue({ value: "DOCX CV text" });

      await service.runScreeningFromExistingCv(application.id);

      expect(mockExtractRawText).toHaveBeenCalled();
      expect(mockApplicationRepository.update).toHaveBeenCalled();
    });

    it("should re-screen a PDF stored under a name with an unknown extension", async () => {
      mockCandidateCvRepository.find.mockResolvedValue([storedCv("cv.bin")]);
      filesByKey({ "cvs/cv.bin": Buffer.from("%PDF-1.7") });
      mockPdf.mockResolvedValue({ text: "PDF CV text" });

      await service.runScreeningFromExistingCv(application.id);

      expect(mockStorageService.download).toHaveBeenCalledWith("cvs/cv.bin");
      expect(mockLlmClientService.runTask).toHaveBeenCalledWith(
        expect.anything(),
        { extractedText: "PDF CV text" },
      );
    });

    it("should move on to an older CV when the newest one cannot be read", async () => {
      mockCandidateCvRepository.find.mockResolvedValue([
        storedCv("broken.pdf"),
        storedCv("cv.docx"),
      ]);
      filesByKey({
        "cvs/broken.pdf": Buffer.from([0x00, 0xff]),
        "cvs/cv.docx": Buffer.from("PK\x03\x04docx"),
      });
      mockPdf.mockRejectedValue(new Error("Invalid PDF structure"));
      mockExtractRawText.mockResolvedValue({ value: "DOCX CV text" });

      await service.runScreeningFromExistingCv(application.id);

      expect(mockLlmClientService.runTask).toHaveBeenCalledWith(
        expect.anything(),
        { extractedText: "DOCX CV text" },
      );
    });

    it.each([
      ["only a legacy .doc", [storedCv("cv.doc")], {}],
      [
        "a CV with no text",
        [storedCv("empty.docx")],
        { "cvs/empty.docx": Buffer.from("PK\x03\x04") },
      ],
    ])(
      "should reject with 422 and not call the LLM when there is %s",
      async (_label, cvs, files) => {
        mockCandidateCvRepository.find.mockResolvedValue(cvs);
        filesByKey(files);
        mockExtractRawText.mockResolvedValue({ value: "   " });

        await expect(
          service.runScreeningFromExistingCv(application.id),
        ).rejects.toBeInstanceOf(UnprocessableEntityException);
        expect(mockLlmClientService.runTask).not.toHaveBeenCalled();
        expect(mockApplicationRepository.update).not.toHaveBeenCalled();
      },
    );

    it("should return the application quietly when the candidate has no CV", async () => {
      mockCandidateCvRepository.find.mockResolvedValue([]);

      await expect(
        service.runScreeningFromExistingCv(application.id),
      ).resolves.toBe(application);
      expect(mockStorageService.download).not.toHaveBeenCalled();
      expect(mockLlmClientService.runTask).not.toHaveBeenCalled();
    });
  });

  describe("findOneForUser", () => {
    const managedApplication = {
      id: "application-1",
      job: { hiringManagerId: "hm-1" },
    } as unknown as Application;
    const user = (role: UserRole, sub: string) =>
      ({ role, sub }) as unknown as JwtPayload;

    beforeEach(() => {
      jest.spyOn(service, "findOne").mockResolvedValue(managedApplication);
    });

    it("gives a hiring manager an application for a job they manage", async () => {
      await expect(
        service.findOneForUser(
          "application-1",
          user(UserRole.HIRING_MANAGER, "hm-1"),
        ),
      ).resolves.toBe(managedApplication);
    });

    it("hides an application for another manager's job behind a 404", async () => {
      await expect(
        service.findOneForUser(
          "application-1",
          user(UserRole.HIRING_MANAGER, "hm-2"),
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("hides an application without a job from a hiring manager", async () => {
      jest.spyOn(service, "findOne").mockResolvedValue({
        id: "application-2",
        job: null,
      } as unknown as Application);

      await expect(
        service.findOneForUser(
          "application-2",
          user(UserRole.HIRING_MANAGER, "hm-1"),
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([UserRole.ADMIN, UserRole.RECRUITER])(
      "lets %s open any application",
      async (role) => {
        await expect(
          service.findOneForUser("application-1", user(role, "someone")),
        ).resolves.toBe(managedApplication);
      },
    );
  });
  describe("changeStage", () => {
    const stagedApplication = (overrides: Partial<Application> = {}) =>
      ({
        id: "application-1",
        stage: ApplicationStage.NEW,
        jobId: "job-1",
        job: { title: "Backend Developer", status: JobStatus.ACTIVE },
        candidate: null,
        events: [],
        ...overrides,
      }) as unknown as Application;

    let createEvent: jest.SpyInstance;

    beforeEach(() => {
      mockApplicationRepository.save.mockImplementation((app: Application) =>
        Promise.resolve(app),
      );

      createEvent = jest.spyOn(service as any, "createEvent");
      createEvent.mockResolvedValue(undefined);
    });

    it("moves an application to a later stage and records it", async () => {
      jest.spyOn(service, "findOne").mockResolvedValue(stagedApplication());

      const saved = await service.changeStage(
        "application-1",
        { stage: ApplicationStage.TECHNICAL_INTERVIEW },
        "user-1",
      );

      expect(saved.stage).toBe(ApplicationStage.TECHNICAL_INTERVIEW);
      expect(createEvent).toHaveBeenCalledWith(
        "application-1",
        "user-1",
        ApplicationEventType.STAGE_CHANGED,
        {
          from: ApplicationStage.NEW,
          to: ApplicationStage.TECHNICAL_INTERVIEW,
        },
      );
    });

    it("refuses to move an application without a job past New", async () => {
      jest
        .spyOn(service, "findOne")
        .mockResolvedValue(
          stagedApplication({ jobId: null as never, job: null as never }),
        );

      await expect(
        service.changeStage(
          "application-1",
          { stage: ApplicationStage.SCREENING },
          "user-1",
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockApplicationRepository.save).not.toHaveBeenCalled();
    });

    it("still requires a reason to reject", async () => {
      jest.spyOn(service, "findOne").mockResolvedValue(stagedApplication());

      await expect(
        service.changeStage(
          "application-1",
          { stage: ApplicationStage.REJECTED },
          "user-1",
        ),
      ).rejects.toThrow("Rejection reason is required");
    });

    it("restores a rejected application and clears the old rejection", async () => {
      jest.spyOn(service, "findOne").mockResolvedValue(
        stagedApplication({
          stage: ApplicationStage.REJECTED,
          rejectionReason: "not_qualified" as never,
          rejectionComment: "Too junior",
          events: [
            {
              type: ApplicationEventType.STAGE_CHANGED,
              createdAt: new Date("2026-10-04T10:00:00Z"),
              payload: {
                from: ApplicationStage.PRE_INTERVIEW,
                to: ApplicationStage.REJECTED,
              },
            },
          ] as never,
        }),
      );

      const saved = await service.changeStage(
        "application-1",
        { stage: ApplicationStage.PRE_INTERVIEW },
        "user-1",
      );

      expect(saved.stage).toBe(ApplicationStage.PRE_INTERVIEW);
      expect(saved.rejectionReason).toBeNull();
      expect(saved.rejectionComment).toBeNull();
    });
  });

  describe("update", () => {
    it("refuses to change the stage outside changeStage", async () => {
      jest.spyOn(service, "findOne").mockResolvedValue({
        id: "application-1",
        stage: ApplicationStage.NEW,
      } as unknown as Application);

      await expect(
        service.update("application-1", { stage: ApplicationStage.SCREENING }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockApplicationRepository.preload).not.toHaveBeenCalled();
    });

    it("refuses to remove the job or change it after New", async () => {
      jest.spyOn(service, "findOne").mockResolvedValue({
        id: "application-1",
        stage: ApplicationStage.TECHNICAL_INTERVIEW,
        jobId: "job-1",
      } as unknown as Application);

      await expect(
        service.update("application-1", { jobId: null as never }),
      ).rejects.toThrow("cannot be removed");
      await expect(
        service.update("application-1", { jobId: "job-2" }),
      ).rejects.toThrow("only while the application is in New");
      expect(mockApplicationRepository.preload).not.toHaveBeenCalled();
    });
  });
});
