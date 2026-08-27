import { NotFoundException } from "@nestjs/common";
import { DocumentStatus } from "@edubell/shared-types";
import { FakePrismaService } from "../../database/test-prisma.helper";
import type { AuditLogService } from "../../audit/audit-log.service";
import type { StorageProvider } from "../../providers/storage/storage-provider.interface";
import { AdminDocumentsService } from "./admin-documents.service";

const CALLER = { id: "admin-1", email: "admin@edubell.com", role: "Founder" };

function buildService(prisma = new FakePrismaService()) {
  const auditLog = { record: jest.fn().mockResolvedValue(undefined) };
  const storage = {
    upload: jest.fn(),
    getSignedUrl: jest.fn().mockResolvedValue("https://signed.example.com/canonical/1?sig=abc"),
    copy: jest.fn(),
    delete: jest.fn(),
    exists: jest.fn(),
    getObject: jest.fn(),
  };
  const service = new AdminDocumentsService(
    prisma as never,
    auditLog as unknown as AuditLogService,
    storage as unknown as StorageProvider,
  );
  return { service, prisma, auditLog, storage };
}

function createDocument(prisma: FakePrismaService, overrides: Record<string, unknown> = {}) {
  return prisma.document.create({
    data: {
      accountId: "acct-1",
      originalFilename: "circular.pdf",
      mimeType: "application/pdf",
      sizeBytes: BigInt(1000),
      contentHash: `hash-${Math.random()}`,
      storageKeyQuarantine: null,
      storageKeyProcessing: null,
      storageKeyCanonical: "canonical/1",
      status: "COMPLETED",
      rejectionReason: null,
      pageCount: 2,
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

describe("AdminDocumentsService", () => {
  describe("findAll", () => {
    it("filters by status", async () => {
      const prisma = new FakePrismaService();
      await createDocument(prisma, { status: "COMPLETED" });
      const failed = await createDocument(prisma, { status: "FAILED" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ status: DocumentStatus.FAILED } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(failed.id);
    });

    it("filters by accountId", async () => {
      const prisma = new FakePrismaService();
      await createDocument(prisma, { accountId: "acct-1" });
      const doc2 = await createDocument(prisma, { accountId: "acct-2" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ accountId: "acct-2" } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(doc2.id);
    });

    it("filters by createdFrom/createdTo", async () => {
      const prisma = new FakePrismaService();
      await createDocument(prisma, { createdAt: new Date("2026-01-01") });
      const inRange = await createDocument(prisma, { createdAt: new Date("2026-06-01") });
      await createDocument(prisma, { createdAt: new Date("2026-11-01") });
      const { service } = buildService(prisma);

      const result = await service.findAll({
        createdFrom: "2026-03-01T00:00:00.000Z",
        createdTo: "2026-09-01T00:00:00.000Z",
      } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(inRange.id);
    });

    it("filters by status + accountId combined", async () => {
      const prisma = new FakePrismaService();
      await createDocument(prisma, { status: "COMPLETED", accountId: "acct-1" });
      const matching = await createDocument(prisma, { status: "FAILED", accountId: "acct-1" });
      await createDocument(prisma, { status: "FAILED", accountId: "acct-2" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ status: DocumentStatus.FAILED, accountId: "acct-1" } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(matching.id);
    });

    it("excludes soft-deleted documents", async () => {
      const prisma = new FakePrismaService();
      await createDocument(prisma, { deletedAt: new Date() });
      const { service } = buildService(prisma);

      const result = await service.findAll({} as never);

      expect(result.items).toHaveLength(0);
    });
  });

  describe("findReviewQueue", () => {
    it("hardcodes the status IN (REVIEW_REQUIRED, FAILED) filter regardless of query", async () => {
      const prisma = new FakePrismaService();
      await createDocument(prisma, { status: "COMPLETED" });
      const reviewRequired = await createDocument(prisma, { status: "REVIEW_REQUIRED" });
      const failed = await createDocument(prisma, { status: "FAILED" });
      await createDocument(prisma, { status: "PROCESSING" });
      const { service } = buildService(prisma);

      const result = await service.findReviewQueue({} as never);

      expect(result.items.map((item) => item.id).sort()).toEqual([reviewRequired.id, failed.id].sort());
      expect(result.total).toBe(2);
    });

    it("paginates the review queue", async () => {
      const prisma = new FakePrismaService();
      await createDocument(prisma, { status: "REVIEW_REQUIRED" });
      await createDocument(prisma, { status: "REVIEW_REQUIRED" });
      await createDocument(prisma, { status: "FAILED" });
      const { service } = buildService(prisma);

      const page1 = await service.findReviewQueue({ page: 1, pageSize: 2 } as never);

      expect(page1.items).toHaveLength(2);
      expect(page1.total).toBe(3);
    });
  });

  describe("findOne", () => {
    it("nests processingJobs and linkedEvents", async () => {
      const prisma = new FakePrismaService();
      const document = await createDocument(prisma);
      await prisma.documentProcessingJob.create({
        data: {
          documentId: document.id,
          stage: "BUSINESS_RULES",
          attemptCount: 1,
          status: "COMPLETED",
          errorMessage: null,
          ocrConfidence: 0.91,
          aiModel: "claude-x",
          aiPromptVersion: "v1",
          aiSchemaVersion: "v1",
          startedAt: new Date("2026-01-01T00:00:00Z"),
          completedAt: new Date("2026-01-01T00:01:00Z"),
        } as never,
      });
      const child = await prisma.child.create({
        data: {
          accountId: document.accountId,
          firstName: "Riya",
          lastName: null,
          dateOfBirth: null,
          grade: "5",
          schoolId: null,
          status: "ACTIVE",
          deletedAt: null,
        } as never,
      });
      await prisma.event.create({
        data: {
          childId: child.id,
          title: "Mathematics Examination",
          eventType: "EXAM",
          startDateTime: null,
          endDateTime: null,
          deadline: null,
          description: null,
          location: null,
          sourceDocumentId: document.id,
          sourcePageNumber: null,
          extractionConfidence: null,
          confidenceOutcome: "AUTO_ACCEPT",
          confidenceReasons: null,
          createdBy: "SYSTEM",
          inputSource: "DOCUMENT_UPLOAD",
          origin: "SCHOOL",
          processingMethod: "AI",
          updatedBy: "SYSTEM",
          status: "ACTIVE",
          deletedAt: null,
        } as never,
      });
      const { service } = buildService(prisma);

      const result = await service.findOne(document.id);

      expect(result.processingJobs).toHaveLength(1);
      expect(result.processingJobs[0].stage).toBe("BUSINESS_RULES");
      expect(result.processingJobs[0].ocrConfidence).toBeCloseTo(0.91);
      expect(result.linkedEvents).toHaveLength(1);
      expect(result.linkedEvents[0].title).toBe("Mathematics Examination");
      expect(result.linkedEvents[0].confidenceOutcome).toBe("AUTO_ACCEPT");
    });

    it("throws NotFoundException for an unknown document", async () => {
      const { service } = buildService();
      await expect(service.findOne("missing-id")).rejects.toBeInstanceOf(NotFoundException);
    });

    it("throws NotFoundException for a soft-deleted document", async () => {
      const prisma = new FakePrismaService();
      const document = await createDocument(prisma, { deletedAt: new Date() });
      const { service } = buildService(prisma);

      await expect(service.findOne(document.id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("getOriginalSignedUrl", () => {
    it("audits ADMIN_VIEWED_DOCUMENT_ORIGINAL before calling the storage provider, then returns the URL", async () => {
      const prisma = new FakePrismaService();
      const document = await createDocument(prisma, { storageKeyCanonical: "canonical/1" });
      const { service, auditLog, storage } = buildService(prisma);
      const callOrder: string[] = [];
      auditLog.record.mockImplementation(async () => {
        callOrder.push("audit");
      });
      storage.getSignedUrl.mockImplementation(async () => {
        callOrder.push("signedUrl");
        return "https://signed.example.com/canonical/1?sig=abc";
      });

      const result = await service.getOriginalSignedUrl(document.id, CALLER);

      expect(callOrder).toEqual(["audit", "signedUrl"]);
      expect(auditLog.record).toHaveBeenCalledWith({
        actorType: "ADMIN",
        actorId: CALLER.id,
        action: "ADMIN_VIEWED_DOCUMENT_ORIGINAL",
        entityType: "Document",
        entityId: document.id,
        metadata: { role: CALLER.role },
      });
      expect(storage.getSignedUrl).toHaveBeenCalledWith({
        key: "canonical/1",
        operation: "GET",
        expiresInSeconds: 300,
      });
      expect(result).toEqual({ url: "https://signed.example.com/canonical/1?sig=abc", expiresInSeconds: 300 });
    });

    it("falls back to storageKeyProcessing when storageKeyCanonical is null", async () => {
      const prisma = new FakePrismaService();
      const document = await createDocument(prisma, { storageKeyCanonical: null, storageKeyProcessing: "processing/1" });
      const { service, storage } = buildService(prisma);

      await service.getOriginalSignedUrl(document.id, CALLER);

      expect(storage.getSignedUrl).toHaveBeenCalledWith({
        key: "processing/1",
        operation: "GET",
        expiresInSeconds: 300,
      });
    });

    it("throws NotFoundException and never audits or calls storage when neither storage key is present", async () => {
      const prisma = new FakePrismaService();
      const document = await createDocument(prisma, { storageKeyCanonical: null, storageKeyProcessing: null });
      const { service, auditLog, storage } = buildService(prisma);

      await expect(service.getOriginalSignedUrl(document.id, CALLER)).rejects.toBeInstanceOf(NotFoundException);
      expect(auditLog.record).not.toHaveBeenCalled();
      expect(storage.getSignedUrl).not.toHaveBeenCalled();
    });

    it("throws NotFoundException for an unknown document", async () => {
      const { service, auditLog } = buildService();
      await expect(service.getOriginalSignedUrl("missing-id", CALLER)).rejects.toBeInstanceOf(NotFoundException);
      expect(auditLog.record).not.toHaveBeenCalled();
    });
  });
});
