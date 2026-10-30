import { FakePrismaService } from "../database/test-prisma.helper";
import { fakeAppConfigService } from "../config/test-config.helper";
import { EventHistoryService } from "../event-history/event-history.service";
import { BusinessRulesService } from "./business-rules.service";
import type { CandidateEventPayload, DocumentProcessCompletedPayload } from "./document-process-completed.payload";

const ACCOUNT_A = "aaaaaaaa-0000-0000-0000-000000000001";

function buildService(overrides: Record<string, unknown> = {}) {
  const prisma = new FakePrismaService();
  const eventHistory = new EventHistoryService(prisma as never);
  const config = fakeAppConfigService({
    CONFIDENCE_AUTO_ACCEPT_MIN: 0.8,
    CONFIDENCE_REVIEW_MIN: 0.4,
    AI_PROMPT_SCHEMA_VERSION: "v1",
    ...overrides,
  } as never);
  const notifications = { notifyDocumentReadyForReview: jest.fn() };
  const service = new BusinessRulesService(prisma as never, eventHistory, config, notifications as never);
  return { service, prisma, notifications };
}

async function seedDocument(prisma: FakePrismaService, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.document.create({
    data: {
      accountId: ACCOUNT_A,
      originalFilename: "circular.pdf",
      mimeType: "application/pdf",
      sizeBytes: 100n,
      contentHash: "hash",
      storageKeyQuarantine: null,
      storageKeyProcessing: "processing/acc/doc.pdf",
      storageKeyCanonical: null,
      status: "PROCESSING",
      rejectionReason: null,
      pageCount: 1,
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

async function seedChild(prisma: FakePrismaService, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.child.create({
    data: {
      accountId: ACCOUNT_A,
      firstName: "Amit",
      lastName: null,
      dateOfBirth: null,
      grade: null,
      schoolId: null,
      status: "ACTIVE",
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

function strongCandidate(overrides: Partial<CandidateEventPayload> = {}): CandidateEventPayload {
  return {
    title: "Maths Exam",
    eventType: "EXAM",
    date: "2026-03-14",
    startTime: "09:00",
    confidence: 0.95,
    ...overrides,
  };
}

function payload(documentId: string, overrides: Partial<DocumentProcessCompletedPayload> = {}): DocumentProcessCompletedPayload {
  return {
    documentId,
    accountId: ACCOUNT_A,
    status: "COMPLETED",
    ocrConfidence: 0.9,
    isAcademicallyRelevant: true,
    events: [strongCandidate()],
    aiModel: "test-model",
    aiPromptVersion: "v1",
    ...overrides,
  };
}

describe("BusinessRulesService.handleProcessCompleted", () => {
  it("creates a PENDING_REVIEW event (AUTO_ACCEPT confidence) and leaves the document REVIEW_REQUIRED for a strong single-child candidate", async () => {
    const { service, prisma, notifications } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id));

    // Push nudge (async Inbox feature) — fires once something was actually created,
    // with the right (accountId, documentId, createdCount).
    expect(notifications.notifyDocumentReadyForReview).toHaveBeenCalledWith(document.accountId, document.id, 1);

    const [event] = prisma.event._all();
    expect(event.title).toBe("Maths Exam");
    expect(event.status).toBe("PENDING_REVIEW");
    expect(event.confidenceOutcome).toBe("AUTO_ACCEPT");
    expect(event.createdBy).toBe("SYSTEM");
    expect(event.inputSource).toBe("DOCUMENT_UPLOAD");
    expect(event.processingMethod).toBe("HYBRID");
    expect(event.sourceDocumentId).toBe(document.id);

    // Every AI-extracted candidate now requires explicit parent review
    // before it's a real event (confirmReview, EventsService) — a document
    // never goes straight to COMPLETED just because the extraction itself
    // was high-confidence.
    const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updatedDoc!.status).toBe("REVIEW_REQUIRED");

    // Per-stage DocumentProcessingJob rows (Phase 3, Part A): a fully
    // successful document now accumulates OCR, AI_EXTRACT, and BUSINESS_RULES
    // rows from this service (SCAN is written separately, by
    // DocumentScanCompletionListener, not exercised here).
    const jobs = prisma.documentProcessingJob._all().filter((j) => j.documentId === document.id);
    expect(jobs.map((j) => j.stage)).toEqual(["OCR", "AI_EXTRACT", "BUSINESS_RULES"]);
    expect(jobs.every((j) => j.status === "COMPLETED")).toBe(true);
    expect(jobs.every((j) => j.errorMessage === null)).toBe(true);
    const ocrJob = jobs.find((j) => j.stage === "OCR")!;
    expect(Number(ocrJob.ocrConfidence)).toBeCloseTo(0.9);
    const aiJob = jobs.find((j) => j.stage === "AI_EXTRACT")!;
    expect(aiJob.aiModel).toBe("test-model");
    expect(aiJob.aiPromptVersion).toBe("v1");
    expect(aiJob.aiSchemaVersion).toBe("v1");
  });

  it("tags a created event with PASTED_TEXT (not DOCUMENT_UPLOAD) when the source document has rawText", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma, {
      mimeType: "text/plain",
      storageKeyProcessing: null,
      rawText: "Sports Day is on 12th March, report by 8am.",
    });
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id));

    const [event] = prisma.event._all();
    expect(event.inputSource).toBe("PASTED_TEXT");
  });

  it("leaves endDateTime null rather than defaulting it to midnight when only a startTime is given", async () => {
    // Regression test: defaulting a missing endTime to date+midnight would
    // put endDateTime *before* a same-day startDateTime that has a real
    // time (e.g. start 09:00 vs end 00:00) — found via live end-to-end
    // verification, not by inspection.
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id, { events: [strongCandidate({ endTime: undefined })] }));

    const [event] = prisma.event._all();
    expect(event.startDateTime).not.toBeNull();
    expect(event.endDateTime).toBeNull();
  });

  it("records one EventChangeHistory CREATE row for the new event (Business Rule 7)", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id));

    const [event] = prisma.event._all();
    const history = prisma.eventChangeHistory._all().filter((h) => h.eventId === event.id);
    expect(history).toHaveLength(1);
    expect(history[0].changeType).toBe("CREATE");
    expect(history[0].changedBy).toBe("SYSTEM");
  });

  it("marks the document REJECTED when the AI found the document not academically relevant", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);

    await service.handleProcessCompleted(payload(document.id, { isAcademicallyRelevant: false, events: [] }));

    expect(prisma.event._all()).toHaveLength(0);
    const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updatedDoc!.status).toBe("REJECTED");
  });

  it("marks the document FAILED when the worker itself reported a pipeline failure", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);

    await service.handleProcessCompleted(payload(document.id, { status: "FAILED", reason: "OCR crashed" }));

    const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updatedDoc!.status).toBe("FAILED");
    expect(updatedDoc!.rejectionReason).toBe("OCR crashed");

    // OCR/AI_EXTRACT both share payload.status's pass/fail verdict (the
    // worker doesn't say which stage actually failed); BUSINESS_RULES is
    // still written last, unchanged, per the plan.
    const jobs = prisma.documentProcessingJob._all().filter((j) => j.documentId === document.id);
    expect(jobs.map((j) => j.stage)).toEqual(["OCR", "AI_EXTRACT", "BUSINESS_RULES"]);
    expect(jobs.find((j) => j.stage === "OCR")!.status).toBe("FAILED");
    expect(jobs.find((j) => j.stage === "OCR")!.errorMessage).toBe("OCR crashed");
    expect(jobs.find((j) => j.stage === "AI_EXTRACT")!.status).toBe("FAILED");
    expect(jobs.find((j) => j.stage === "AI_EXTRACT")!.errorMessage).toBe("OCR crashed");
    expect(jobs.find((j) => j.stage === "BUSINESS_RULES")!.status).toBe("COMPLETED");
  });

  it("does not create an event for a candidate that scores below the FAILED threshold, and sends no push nudge for it", async () => {
    const { service, prisma, notifications } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma); // childMatchConfidence floors at 0.7 (only child) — still not enough alone

    await service.handleProcessCompleted(
      payload(document.id, {
        ocrConfidence: 0.05,
        events: [strongCandidate({ confidence: 0.05, date: "not-a-real-date", startTime: undefined })],
      }),
    );

    expect(prisma.event._all()).toHaveLength(0);
    const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updatedDoc!.status).toBe("REVIEW_REQUIRED");
    // Nothing survived to review — no point nudging the parent about it.
    expect(notifications.notifyDocumentReadyForReview).not.toHaveBeenCalled();
  });

  it("drops a candidate with an unrecognized eventType rather than persisting garbage", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id, { events: [strongCandidate({ eventType: "BIRTHDAY_PARTY" })] }));

    expect(prisma.event._all()).toHaveLength(0);
  });

  it("does not guess a child across multiple children with no resolving clue — creates the event unassigned instead of dropping it", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma, { firstName: "Amit" });
    await seedChild(prisma, { firstName: "Priya" });

    await service.handleProcessCompleted(payload(document.id, { events: [strongCandidate({ childClues: null })] }));

    const [event] = prisma.event._all();
    expect(event).toBeDefined();
    expect(event.childId).toBeNull();
    expect(event.accountId).toBe(document.accountId);
    expect(event.status).toBe("PENDING_REVIEW");
    const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updatedDoc!.status).toBe("REVIEW_REQUIRED");

    // CHILD_MATCH audit tracking (Phase 3, Part A): still recorded even
    // though the candidate is no longer dropped — "SKIPPED" describes the
    // child-match step itself, not the candidate as a whole.
    const childMatchJobs = prisma.documentProcessingJob._all().filter((j) => j.documentId === document.id && j.stage === "CHILD_MATCH");
    expect(childMatchJobs).toHaveLength(1);
    expect(childMatchJobs[0].status).toBe("SKIPPED");
    expect(childMatchJobs[0].errorMessage).toBe("multiple children on the account and no clue identifies which one");
  });

  it("resolves an explicit child name mention among multiple children", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    const amit = await seedChild(prisma, { firstName: "Amit" });
    await seedChild(prisma, { firstName: "Priya" });

    await service.handleProcessCompleted(
      payload(document.id, { events: [strongCandidate({ childClues: "This is for Amit's class" })] }),
    );

    const [event] = prisma.event._all();
    expect(event.childId).toBe(amit.id);
  });

  it("is idempotent: a redelivered completion for an already-processed document creates no second event", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id));
    expect(prisma.event._all()).toHaveLength(1);

    // Redeliver the exact same message (e.g. a queue retry after a crash).
    await service.handleProcessCompleted(payload(document.id));

    expect(prisma.event._all()).toHaveLength(1);
    // OCR + AI_EXTRACT + BUSINESS_RULES from the first (successful) delivery
    // only — the second delivery short-circuits on the BUSINESS_RULES
    // idempotency check before writing anything.
    expect(prisma.documentProcessingJob._all().filter((j) => j.documentId === document.id)).toHaveLength(3);
  });

  it("ignores a completion for a document that has already moved past the process stage", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma, { status: "COMPLETED" });
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id));

    expect(prisma.event._all()).toHaveLength(0);
  });

  // Regression coverage for a real production bug: DocumentsService.reprocess()
  // resets a document back to SCANNING/PROCESSING to force a fresh run, but
  // the OLD idempotency check ("has a BUSINESS_RULES job ever completed for
  // this document") fired regardless of the document's current status,
  // permanently rejecting every reprocess attempt after the first real run —
  // the document got stuck in PROCESSING forever since the completion that
  // should have moved it forward was silently dropped.
  it("accepts a fresh completion for a document reprocessed back into PROCESSING, even though an earlier BUSINESS_RULES job already completed for it", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id));
    expect(prisma.event._all()).toHaveLength(1);
    expect((await prisma.document.findUnique({ where: { id: document.id } }))!.status).not.toBe("PROCESSING");

    // Simulates DocumentsService.reprocess(): puts the document back into
    // PROCESSING so a genuinely new completion is expected again.
    await prisma.document.update({ where: { id: document.id }, data: { status: "PROCESSING", rejectionReason: null } });

    await service.handleProcessCompleted(payload(document.id));

    // The dedup-by-title guard inside processCandidate() means the *same*
    // candidate title doesn't create a second Event row even on a genuine
    // reprocess — this asserts the completion was actually accepted and
    // acted on this time (not silently dropped), which the job-count below
    // confirms directly.
    expect(prisma.event._all()).toHaveLength(1);
    expect(prisma.documentProcessingJob._all().filter((j) => j.documentId === document.id && j.stage === "BUSINESS_RULES")).toHaveLength(2);
  });

  it("ignores a completion for an unknown document id", async () => {
    const { service, prisma } = buildService();

    await service.handleProcessCompleted(payload("does-not-exist"));

    expect(prisma.event._all()).toHaveLength(0);
  });
});
