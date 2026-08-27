import { NotFoundException } from "@nestjs/common";
import { EventStatus, EventType } from "@edubell/shared-types";
import { FakePrismaService } from "../../database/test-prisma.helper";
import { AdminEventHistoryService } from "./admin-event-history.service";
import { AdminEventsService } from "./admin-events.service";

function buildService(prisma = new FakePrismaService()) {
  const eventHistory = new AdminEventHistoryService(prisma as never);
  const service = new AdminEventsService(prisma as never, eventHistory);
  return { service, prisma, eventHistory };
}

async function createAccount(prisma: FakePrismaService, overrides: Record<string, unknown> = {}) {
  return prisma.account.create({
    data: {
      auth0UserId: `auth0|${Math.random()}`,
      phoneNumber: "+919812345678",
      email: `${Math.random()}@example.com`,
      displayName: "Priya Sharma",
      status: "ACTIVE",
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

async function createChild(prisma: FakePrismaService, accountId: string, overrides: Record<string, unknown> = {}) {
  return prisma.child.create({
    data: {
      accountId,
      firstName: "Riya",
      lastName: "Sharma",
      dateOfBirth: new Date("2015-01-01"),
      grade: "5",
      schoolId: null,
      status: "ACTIVE",
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

async function createEvent(prisma: FakePrismaService, childId: string, overrides: Record<string, unknown> = {}) {
  return prisma.event.create({
    data: {
      childId,
      title: "Mathematics Examination",
      eventType: "EXAM",
      startDateTime: null,
      endDateTime: null,
      deadline: null,
      description: null,
      location: null,
      sourceDocumentId: null,
      sourcePageNumber: null,
      extractionConfidence: null,
      confidenceOutcome: null,
      confidenceReasons: null,
      createdBy: "PARENT",
      inputSource: "MANUAL_ENTRY",
      origin: "PARENT",
      processingMethod: "MANUAL",
      updatedBy: "PARENT",
      status: "ACTIVE",
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

describe("AdminEventsService", () => {
  describe("findAll", () => {
    it("filters by eventType", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      await createEvent(prisma, child.id, { eventType: "EXAM" });
      const homework = await createEvent(prisma, child.id, { eventType: "HOMEWORK" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ eventType: EventType.HOMEWORK } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(homework.id);
    });

    it("filters by childId", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const childA = await createChild(prisma, account.id, { firstName: "A" });
      const childB = await createChild(prisma, account.id, { firstName: "B" });
      await createEvent(prisma, childA.id);
      const eventB = await createEvent(prisma, childB.id);
      const { service } = buildService(prisma);

      const result = await service.findAll({ childId: childB.id } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(eventB.id);
    });

    it("filters by accountId via the child relation", async () => {
      const prisma = new FakePrismaService();
      const accountA = await createAccount(prisma);
      const accountB = await createAccount(prisma);
      const childA = await createChild(prisma, accountA.id);
      const childB = await createChild(prisma, accountB.id);
      await createEvent(prisma, childA.id);
      const eventB = await createEvent(prisma, childB.id);
      const { service } = buildService(prisma);

      const result = await service.findAll({ accountId: accountB.id } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(eventB.id);
    });

    it("returns an empty page when accountId matches no children at all", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      await createEvent(prisma, child.id);
      const { service } = buildService(prisma);

      const result = await service.findAll({ accountId: "99999999-9999-9999-9999-999999999999" } as never);

      expect(result).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
    });

    it("filters by inputSource, origin, confidenceOutcome, and status together", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      await createEvent(prisma, child.id, {
        inputSource: "MANUAL_ENTRY",
        origin: "PARENT",
        confidenceOutcome: null,
        status: "ACTIVE",
      });
      const matching = await createEvent(prisma, child.id, {
        inputSource: "DOCUMENT_UPLOAD",
        origin: "SCHOOL",
        confidenceOutcome: "AUTO_ACCEPT",
        status: "ACTIVE",
        createdBy: "SYSTEM",
        updatedBy: "SYSTEM",
      });
      const { service } = buildService(prisma);

      const result = await service.findAll({
        inputSource: "DOCUMENT_UPLOAD",
        origin: "SCHOOL",
        confidenceOutcome: "AUTO_ACCEPT",
        status: EventStatus.ACTIVE,
      } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(matching.id);
    });

    it("excludes soft-deleted events", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      await createEvent(prisma, child.id, { deletedAt: new Date() });
      const { service } = buildService(prisma);

      const result = await service.findAll({} as never);

      expect(result.items).toHaveLength(0);
    });

    it("paginates using page/pageSize and reports the correct total", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      await createEvent(prisma, child.id);
      await createEvent(prisma, child.id);
      await createEvent(prisma, child.id);
      const { service } = buildService(prisma);

      const page1 = await service.findAll({ page: 1, pageSize: 2 } as never);
      const page2 = await service.findAll({ page: 2, pageSize: 2 } as never);

      expect(page1.items).toHaveLength(2);
      expect(page2.items).toHaveLength(1);
      expect(page1.total).toBe(3);
    });

    it("never includes child PII (no name field anywhere) — only childId", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id, { firstName: "SecretName" });
      await createEvent(prisma, child.id);
      const { service } = buildService(prisma);

      const result = await service.findAll({} as never);

      expect(JSON.stringify(result)).not.toContain("SecretName");
      expect(result.items[0].childId).toBe(child.id);
    });
  });

  describe("findOne", () => {
    it("derives isParentCorrected=true when createdBy=SYSTEM and updatedBy=PARENT", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      const event = await createEvent(prisma, child.id, { createdBy: "SYSTEM", updatedBy: "PARENT" });
      const { service } = buildService(prisma);

      const result = await service.findOne(event.id);

      expect(result.isParentCorrected).toBe(true);
    });

    it("derives isParentCorrected=false when createdBy=SYSTEM and updatedBy=SYSTEM (untouched)", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      const event = await createEvent(prisma, child.id, { createdBy: "SYSTEM", updatedBy: "SYSTEM" });
      const { service } = buildService(prisma);

      const result = await service.findOne(event.id);

      expect(result.isParentCorrected).toBe(false);
    });

    it("derives isParentCorrected=false when createdBy=PARENT regardless of updatedBy", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      const event = await createEvent(prisma, child.id, { createdBy: "PARENT", updatedBy: "PARENT" });
      const { service } = buildService(prisma);

      const result = await service.findOne(event.id);

      expect(result.isParentCorrected).toBe(false);
    });

    it("nests the provenance quartet, extractionConfidence, and confidenceReasons", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      const event = await createEvent(prisma, child.id, {
        createdBy: "SYSTEM",
        inputSource: "DOCUMENT_UPLOAD",
        origin: "SCHOOL",
        processingMethod: "AI",
        updatedBy: "SYSTEM",
        extractionConfidence: 0.842,
        confidenceReasons: ["low OCR confidence"],
      });
      const { service } = buildService(prisma);

      const result = await service.findOne(event.id);

      expect(result.createdBy).toBe("SYSTEM");
      expect(result.inputSource).toBe("DOCUMENT_UPLOAD");
      expect(result.origin).toBe("SCHOOL");
      expect(result.processingMethod).toBe("AI");
      expect(result.updatedBy).toBe("SYSTEM");
      expect(result.extractionConfidence).toBeCloseTo(0.842);
      expect(result.confidenceReasons).toEqual(["low OCR confidence"]);
    });

    it("nests a minimal sourceDocument projection when sourceDocumentId is set", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      const document = await prisma.document.create({
        data: {
          accountId: account.id,
          originalFilename: "circular.pdf",
          mimeType: "application/pdf",
          sizeBytes: BigInt(100),
          contentHash: "hash1",
          storageKeyQuarantine: null,
          storageKeyProcessing: null,
          storageKeyCanonical: "canonical/1",
          status: "COMPLETED",
          rejectionReason: null,
          pageCount: 1,
          deletedAt: null,
        } as never,
      });
      const event = await createEvent(prisma, child.id, { sourceDocumentId: document.id });
      const { service } = buildService(prisma);

      const result = await service.findOne(event.id);

      expect(result.sourceDocumentId).toBe(document.id);
      expect(result.sourceDocument).toEqual({ id: document.id, status: "COMPLETED" });
    });

    it("nests changeHistory via AdminEventHistoryService", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      const event = await createEvent(prisma, child.id);
      await prisma.eventChangeHistory.create({
        data: { eventId: event.id, changedBy: "PARENT", changeType: "CREATE", fieldName: null, oldValue: null, newValue: null } as never,
      });
      const { service } = buildService(prisma);

      const result = await service.findOne(event.id);

      expect(result.changeHistory).toHaveLength(1);
      expect(result.changeHistory[0].eventId).toBe(event.id);
    });

    it("throws NotFoundException for an unknown event", async () => {
      const { service } = buildService();
      await expect(service.findOne("missing-id")).rejects.toBeInstanceOf(NotFoundException);
    });

    it("throws NotFoundException for a soft-deleted event", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      const child = await createChild(prisma, account.id);
      const event = await createEvent(prisma, child.id, { deletedAt: new Date() });
      const { service } = buildService(prisma);

      await expect(service.findOne(event.id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
