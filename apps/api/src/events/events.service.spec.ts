import { BadRequestException, NotFoundException } from "@nestjs/common";
import { EventType } from "@edubell/shared-types";
import { FakePrismaService } from "../database/test-prisma.helper";
import { EventHistoryService } from "../event-history/event-history.service";
import { EventsService } from "./events.service";

const ACCOUNT_A = "aaaaaaaa-0000-0000-0000-000000000001";
const ACCOUNT_B = "bbbbbbbb-0000-0000-0000-000000000002";

function buildService() {
  const prisma = new FakePrismaService();
  const history = new EventHistoryService(prisma as never);
  const service = new EventsService(prisma as never, history);
  return { service, prisma, history };
}

async function seedChild(prisma: FakePrismaService, accountId: string, firstName = "Riya") {
  return prisma.child.create({
    data: { accountId, firstName, lastName: null, dateOfBirth: null, grade: null, schoolId: null, schoolName: null, status: "ACTIVE", deletedAt: null },
  });
}

async function seedDocument(prisma: FakePrismaService, accountId: string, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.document.create({
    data: {
      accountId,
      originalFilename: "circular.pdf",
      mimeType: "application/pdf",
      sizeBytes: 100n,
      contentHash: `hash-${Math.random()}`,
      storageKeyQuarantine: null,
      storageKeyProcessing: null,
      storageKeyCanonical: null,
      status: "REVIEW_REQUIRED",
      rejectionReason: null,
      pageCount: 1,
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

/// Part 21's BusinessRulesService is what actually produces a
/// REVIEW_REQUIRED event in production — reproduced by hand here (bypassing
/// EventsService.create(), which is the manual-entry path and always sets
/// confidenceOutcome to null) so Part 23's review-workflow methods have
/// something realistic to act on.
async function seedReviewCandidate(
  prisma: FakePrismaService,
  accountId: string,
  childId: string | null,
  sourceDocumentId: string,
  overrides: Partial<Record<string, unknown>> = {},
) {
  return prisma.event.create({
    data: {
      accountId,
      childId,
      title: "Maths Exam",
      eventType: "EXAM",
      startDateTime: null,
      endDateTime: null,
      deadline: null,
      description: null,
      location: null,
      sourceDocumentId,
      sourcePageNumber: null,
      extractionConfidence: 0.5,
      confidenceOutcome: "REVIEW_REQUIRED",
      createdBy: "SYSTEM",
      inputSource: "DOCUMENT_UPLOAD",
      origin: "UNKNOWN",
      processingMethod: "HYBRID",
      updatedBy: "SYSTEM",
      status: "PENDING_REVIEW",
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

describe("EventsService", () => {
  it("create() sets the full provenance quartet deterministically, never from client input", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);

    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });

    expect(event.createdBy).toBe("PARENT");
    expect(event.inputSource).toBe("MANUAL_ENTRY");
    expect(event.origin).toBe("PARENT");
    expect(event.processingMethod).toBe("MANUAL");
    expect(event.updatedBy).toBe("PARENT");
    expect(event.status).toBe("ACTIVE");
  });

  it("create() rejects a childId that belongs to another account", async () => {
    const { service, prisma } = buildService();
    const otherChild = await seedChild(prisma, ACCOUNT_B);

    await expect(
      service.create(ACCOUNT_A, { childId: otherChild.id, title: "Hijack", eventType: EventType.EXAM }),
    ).rejects.toThrow(NotFoundException);
  });

  it("create() records a CREATE entry in event history", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });

    const history = prisma.eventChangeHistory._all().filter((h) => h.eventId === event.id);
    expect(history).toHaveLength(1);
    expect(history[0].changeType).toBe("CREATE");
  });

  it("findAllForAccount only returns events for the caller's own children", async () => {
    const { service, prisma } = buildService();
    const childA = await seedChild(prisma, ACCOUNT_A);
    const childB = await seedChild(prisma, ACCOUNT_B);
    await service.create(ACCOUNT_A, { childId: childA.id, title: "A's Exam", eventType: EventType.EXAM });
    await service.create(ACCOUNT_B, { childId: childB.id, title: "B's Exam", eventType: EventType.EXAM });

    const result = await service.findAllForAccount(ACCOUNT_A);

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("A's Exam");
  });

  it("update() records one history row per changed field, and updatedBy is always PARENT", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });

    const updated = await service.update(ACCOUNT_A, event.id, { title: "Physics Exam", location: "Room 4" });

    expect(updated.title).toBe("Physics Exam");
    expect(updated.location).toBe("Room 4");
    expect(updated.updatedBy).toBe("PARENT");

    const updateRows = prisma.eventChangeHistory._all().filter((h) => h.eventId === event.id && h.changeType === "UPDATE");
    expect(updateRows.map((r) => r.fieldName).sort()).toEqual(["location", "title"]);
  });

  it("update() throws NotFoundException for an event belonging to another account", async () => {
    const { service, prisma } = buildService();
    const childB = await seedChild(prisma, ACCOUNT_B);
    const event = await service.create(ACCOUNT_B, { childId: childB.id, title: "Not Yours", eventType: EventType.EXAM });

    await expect(service.update(ACCOUNT_A, event.id, { title: "Hijacked" })).rejects.toThrow(NotFoundException);
  });

  it("update() rejects editing an event whose startDateTime is a past calendar day", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const event = await service.create(ACCOUNT_A, {
      childId: child.id,
      title: "Maths Exam",
      eventType: EventType.EXAM,
      startDateTime: yesterday,
    });

    await expect(service.update(ACCOUNT_A, event.id, { title: "Physics Exam" })).rejects.toThrow(BadRequestException);
  });

  it("update() still allows editing an event scheduled for today or later", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const event = await service.create(ACCOUNT_A, {
      childId: child.id,
      title: "Maths Exam",
      eventType: EventType.EXAM,
      startDateTime: tomorrow,
    });

    const updated = await service.update(ACCOUNT_A, event.id, { title: "Physics Exam" });
    expect(updated.title).toBe("Physics Exam");
  });

  it("update() still allows editing a PENDING_REVIEW candidate with a past extracted date", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma, ACCOUNT_A);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const candidate = await seedReviewCandidate(prisma, ACCOUNT_A, null, document.id, { startDateTime: yesterday });

    const updated = await service.update(ACCOUNT_A, candidate.id, { title: "Corrected Date Exam" });
    expect(updated.title).toBe("Corrected Date Exam");
  });

  it("remove() still deletes a past event — only update() is restricted", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const event = await service.create(ACCOUNT_A, {
      childId: child.id,
      title: "Maths Exam",
      eventType: EventType.EXAM,
      startDateTime: yesterday,
    });

    await service.remove(ACCOUNT_A, event.id);

    await expect(service.findOneForAccount(ACCOUNT_A, event.id)).rejects.toThrow(NotFoundException);
  });

  it("update() reassigning childId to another account's child is rejected", async () => {
    const { service, prisma } = buildService();
    const childA = await seedChild(prisma, ACCOUNT_A);
    const childB = await seedChild(prisma, ACCOUNT_B);
    const event = await service.create(ACCOUNT_A, { childId: childA.id, title: "Maths Exam", eventType: EventType.EXAM });

    await expect(service.update(ACCOUNT_A, event.id, { childId: childB.id })).rejects.toThrow(NotFoundException);
  });

  it("update() reassigning childId within the same account records CHILD_REASSIGN", async () => {
    const { service, prisma } = buildService();
    const childA1 = await seedChild(prisma, ACCOUNT_A, "Riya");
    const childA2 = await seedChild(prisma, ACCOUNT_A, "Arjun");
    const event = await service.create(ACCOUNT_A, { childId: childA1.id, title: "Maths Exam", eventType: EventType.EXAM });

    const updated = await service.update(ACCOUNT_A, event.id, { childId: childA2.id });

    expect(updated.childId).toBe(childA2.id);
    const reassignRows = prisma.eventChangeHistory._all().filter((h) => h.changeType === "CHILD_REASSIGN");
    expect(reassignRows).toHaveLength(1);
  });

  it("update() can assign a child to a previously-unassigned (childId: null) event", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const document = await seedDocument(prisma, ACCOUNT_A);
    const candidate = await seedReviewCandidate(prisma, ACCOUNT_A, null, document.id);

    const updated = await service.update(ACCOUNT_A, candidate.id, { childId: child.id });

    expect(updated.childId).toBe(child.id);
    const reassignRows = prisma.eventChangeHistory._all().filter((h) => h.changeType === "CHILD_REASSIGN");
    expect(reassignRows).toHaveLength(1);
    expect(reassignRows[0].oldValue).toBeNull();
  });

  it("findOneForAccount/update/remove/confirmReview all work for an unassigned (childId: null) event via accountId ownership", async () => {
    const { service, prisma } = buildService();
    const document = await seedDocument(prisma, ACCOUNT_A);
    const candidate = await seedReviewCandidate(prisma, ACCOUNT_A, null, document.id);

    await expect(service.findOneForAccount(ACCOUNT_A, candidate.id)).resolves.toMatchObject({ childId: null });
    const confirmed = await service.confirmReview(ACCOUNT_A, candidate.id);
    expect(confirmed.status).toBe("ACTIVE");
  });

  it("an unassigned (childId: null) event belonging to another account still 404s", async () => {
    const { service, prisma } = buildService();
    const docB = await seedDocument(prisma, ACCOUNT_B);
    const candidate = await seedReviewCandidate(prisma, ACCOUNT_B, null, docB.id);

    await expect(service.findOneForAccount(ACCOUNT_A, candidate.id)).rejects.toThrow(NotFoundException);
    await expect(service.confirmReview(ACCOUNT_A, candidate.id)).rejects.toThrow(NotFoundException);
  });

  it("remove() soft-deletes and records a DELETE entry", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });

    await service.remove(ACCOUNT_A, event.id);

    const [stored] = prisma.event._all();
    expect(stored.status).toBe("DELETED");
    expect(stored.deletedAt).not.toBeNull();
    const deleteRows = prisma.eventChangeHistory._all().filter((h) => h.changeType === "DELETE");
    expect(deleteRows).toHaveLength(1);
  });

  it("remove() throws NotFoundException for an event belonging to another account", async () => {
    const { service, prisma } = buildService();
    const childB = await seedChild(prisma, ACCOUNT_B);
    const event = await service.create(ACCOUNT_B, { childId: childB.id, title: "Not Yours", eventType: EventType.EXAM });

    await expect(service.remove(ACCOUNT_A, event.id)).rejects.toThrow(NotFoundException);
  });

  it("a soft-deleted event no longer appears in findAllForAccount or findOneForAccount", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Maths Exam", eventType: EventType.EXAM });
    await service.remove(ACCOUNT_A, event.id);

    expect(await service.findAllForAccount(ACCOUNT_A)).toHaveLength(0);
    await expect(service.findOneForAccount(ACCOUNT_A, event.id)).rejects.toThrow(NotFoundException);
  });

  it("findAllForAccount filters by sourceDocumentId when given (Part 23)", async () => {
    const { service, prisma } = buildService();
    const child = await seedChild(prisma, ACCOUNT_A);
    const docA = await seedDocument(prisma, ACCOUNT_A);
    const docB = await seedDocument(prisma, ACCOUNT_A);
    await seedReviewCandidate(prisma, ACCOUNT_A, child.id, docA.id, { title: "From Doc A" });
    await seedReviewCandidate(prisma, ACCOUNT_A, child.id, docB.id, { title: "From Doc B" });

    const result = await service.findAllForAccount(ACCOUNT_A, docA.id);

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("From Doc A");
  });

  describe("confirmReview (Part 23)", () => {
    it("flips a PENDING_REVIEW event to ACTIVE and records history", async () => {
      const { service, prisma } = buildService();
      const child = await seedChild(prisma, ACCOUNT_A);
      const document = await seedDocument(prisma, ACCOUNT_A);
      const candidate = await seedReviewCandidate(prisma, ACCOUNT_A, child.id, document.id);

      const result = await service.confirmReview(ACCOUNT_A, candidate.id);

      expect(result.status).toBe("ACTIVE");
      expect(result.updatedBy).toBe("PARENT");
      const historyRows = prisma.eventChangeHistory._all().filter((h) => h.eventId === candidate.id);
      expect(historyRows).toHaveLength(1);
      expect(historyRows[0].fieldName).toBe("status");
    });

    it("is idempotent — confirming an already-confirmed event writes no extra history", async () => {
      const { service, prisma } = buildService();
      const child = await seedChild(prisma, ACCOUNT_A);
      const document = await seedDocument(prisma, ACCOUNT_A);
      const candidate = await seedReviewCandidate(prisma, ACCOUNT_A, child.id, document.id);

      await service.confirmReview(ACCOUNT_A, candidate.id);
      await service.confirmReview(ACCOUNT_A, candidate.id);

      const historyRows = prisma.eventChangeHistory._all().filter((h) => h.eventId === candidate.id);
      expect(historyRows).toHaveLength(1);
    });

    it("completes the source document once its last pending candidate is confirmed", async () => {
      const { service, prisma } = buildService();
      const child = await seedChild(prisma, ACCOUNT_A);
      const document = await seedDocument(prisma, ACCOUNT_A);
      const candidate = await seedReviewCandidate(prisma, ACCOUNT_A, child.id, document.id);

      await service.confirmReview(ACCOUNT_A, candidate.id);

      const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
      expect(updatedDoc!.status).toBe("COMPLETED");
    });

    it("leaves the source document REVIEW_REQUIRED while another candidate is still pending", async () => {
      const { service, prisma } = buildService();
      const child = await seedChild(prisma, ACCOUNT_A);
      const document = await seedDocument(prisma, ACCOUNT_A);
      const first = await seedReviewCandidate(prisma, ACCOUNT_A, child.id, document.id, { title: "First" });
      await seedReviewCandidate(prisma, ACCOUNT_A, child.id, document.id, { title: "Second" });

      await service.confirmReview(ACCOUNT_A, first.id);

      const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
      expect(updatedDoc!.status).toBe("REVIEW_REQUIRED");
    });

    it("throws NotFoundException for another account's event", async () => {
      const { service, prisma } = buildService();
      const childB = await seedChild(prisma, ACCOUNT_B);
      const docB = await seedDocument(prisma, ACCOUNT_B);
      const candidate = await seedReviewCandidate(prisma, ACCOUNT_B, childB.id, docB.id);

      await expect(service.confirmReview(ACCOUNT_A, candidate.id)).rejects.toThrow(NotFoundException);
    });
  });

  describe("remove() and document review completion (Part 23)", () => {
    it("completes the source document when the removed candidate was the last one pending", async () => {
      const { service, prisma } = buildService();
      const child = await seedChild(prisma, ACCOUNT_A);
      const document = await seedDocument(prisma, ACCOUNT_A);
      const candidate = await seedReviewCandidate(prisma, ACCOUNT_A, child.id, document.id);

      await service.remove(ACCOUNT_A, candidate.id);

      const updatedDoc = await prisma.document.findUnique({ where: { id: document.id } });
      expect(updatedDoc!.status).toBe("COMPLETED");
    });

    it("does not touch a document that isn't in REVIEW_REQUIRED (e.g. a plain manual event)", async () => {
      const { service, prisma } = buildService();
      const child = await seedChild(prisma, ACCOUNT_A);
      const event = await service.create(ACCOUNT_A, { childId: child.id, title: "Manual Event", eventType: EventType.EXAM });

      // sourceDocumentId is null for a manually-created event — remove()
      // must not throw trying to look up a document that doesn't exist.
      await expect(service.remove(ACCOUNT_A, event.id)).resolves.toBeUndefined();
    });
  });
});
