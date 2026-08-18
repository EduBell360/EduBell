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
  const service = new BusinessRulesService(prisma as never, eventHistory, config);
  return { service, prisma };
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
  it("creates an AUTO_ACCEPT event and marks the document COMPLETED for a strong single-child candidate", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id));

    const [event] = prisma.event._all();
    expect(event.title).toBe("Maths Exam");
    expect(event.confidenceOutcome).toBe("AUTO_ACCEPT");
    expect(event.createdBy).toBe("SYSTEM");
    expect(event.inputSource).toBe("DOCUMENT_UPLOAD");
    expect(event.processingMethod).toBe("HYBRID");
    expect(event.sourceDocumentId).toBe(document.id);

    const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updatedDoc!.status).toBe("COMPLETED");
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
  });

  it("does not create an event for a candidate that scores below the FAILED threshold", async () => {
    const { service, prisma } = buildService();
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
  });

  it("drops a candidate with an unrecognized eventType rather than persisting garbage", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id, { events: [strongCandidate({ eventType: "BIRTHDAY_PARTY" })] }));

    expect(prisma.event._all()).toHaveLength(0);
  });

  it("does not guess a child across multiple children with no resolving clue, and still surfaces REVIEW_REQUIRED", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma);
    await seedChild(prisma, { firstName: "Amit" });
    await seedChild(prisma, { firstName: "Priya" });

    await service.handleProcessCompleted(payload(document.id, { events: [strongCandidate({ childClues: null })] }));

    expect(prisma.event._all()).toHaveLength(0);
    const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updatedDoc!.status).toBe("REVIEW_REQUIRED");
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
    expect(prisma.documentProcessingJob._all().filter((j) => j.documentId === document.id)).toHaveLength(1);
  });

  it("ignores a completion for a document that has already moved past the process stage", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma, { status: "COMPLETED" });
    await seedChild(prisma);

    await service.handleProcessCompleted(payload(document.id));

    expect(prisma.event._all()).toHaveLength(0);
  });

  it("ignores a completion for an unknown document id", async () => {
    const { service, prisma } = buildService();

    await service.handleProcessCompleted(payload("does-not-exist"));

    expect(prisma.event._all()).toHaveLength(0);
  });
});
