import { NotFoundException } from "@nestjs/common";
import { UploadStatus } from "@edubell/shared-types";
import { FakePrismaService } from "../../database/test-prisma.helper";
import type { AuditLogService } from "../../audit/audit-log.service";
import type { StorageProvider } from "../../providers/storage/storage-provider.interface";
import { AdminUploadsService } from "./admin-uploads.service";

const CALLER = { id: "admin-1", email: "admin@edubell.com", role: "Founder" };

function buildService(prisma = new FakePrismaService()) {
  const auditLog = { record: jest.fn().mockResolvedValue(undefined) };
  const storage = {
    upload: jest.fn(),
    getSignedUrl: jest.fn().mockResolvedValue("https://signed.example.com/processing/1?sig=abc"),
    copy: jest.fn(),
    delete: jest.fn(),
    exists: jest.fn(),
    getObject: jest.fn(),
  };
  const service = new AdminUploadsService(
    prisma as never,
    auditLog as unknown as AuditLogService,
    storage as unknown as StorageProvider,
  );
  return { service, prisma, auditLog, storage };
}

function createUpload(prisma: FakePrismaService, overrides: Record<string, unknown> = {}) {
  return prisma.upload.create({
    data: {
      accountId: "acct-1",
      originalFilename: "circular.pdf",
      mimeType: "application/pdf",
      sizeBytes: BigInt(1000),
      contentHash: `hash-${Math.random()}`,
      storageKeyQuarantine: null,
      storageKeyProcessing: "processing/1",
      status: "COMPLETED",
      rejectionReason: null,
      pageCount: 2,
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

describe("AdminUploadsService", () => {
  describe("findAll", () => {
    it("filters by status", async () => {
      const prisma = new FakePrismaService();
      await createUpload(prisma, { status: "COMPLETED" });
      const failed = await createUpload(prisma, { status: "FAILED" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ status: UploadStatus.FAILED } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(failed.id);
    });

    it("filters by accountId", async () => {
      const prisma = new FakePrismaService();
      await createUpload(prisma, { accountId: "acct-1" });
      const upload2 = await createUpload(prisma, { accountId: "acct-2" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ accountId: "acct-2" } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(upload2.id);
    });

    it("filters by createdFrom/createdTo", async () => {
      const prisma = new FakePrismaService();
      await createUpload(prisma, { createdAt: new Date("2026-01-01") });
      const inRange = await createUpload(prisma, { createdAt: new Date("2026-06-01") });
      await createUpload(prisma, { createdAt: new Date("2026-11-01") });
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
      await createUpload(prisma, { status: "COMPLETED", accountId: "acct-1" });
      const matching = await createUpload(prisma, { status: "FAILED", accountId: "acct-1" });
      await createUpload(prisma, { status: "FAILED", accountId: "acct-2" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ status: UploadStatus.FAILED, accountId: "acct-1" } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(matching.id);
    });

    it("excludes soft-deleted uploads", async () => {
      const prisma = new FakePrismaService();
      await createUpload(prisma, { deletedAt: new Date() });
      const { service } = buildService(prisma);

      const result = await service.findAll({} as never);

      expect(result.items).toHaveLength(0);
    });
  });

  describe("findReviewQueue", () => {
    it("hardcodes the status IN (REVIEW_REQUIRED, FAILED) filter regardless of query", async () => {
      const prisma = new FakePrismaService();
      await createUpload(prisma, { status: "COMPLETED" });
      const reviewRequired = await createUpload(prisma, { status: "REVIEW_REQUIRED" });
      const failed = await createUpload(prisma, { status: "FAILED" });
      await createUpload(prisma, { status: "PROCESSING" });
      const { service } = buildService(prisma);

      const result = await service.findReviewQueue({} as never);

      expect(result.items.map((item) => item.id).sort()).toEqual([reviewRequired.id, failed.id].sort());
      expect(result.total).toBe(2);
    });

    it("paginates the review queue", async () => {
      const prisma = new FakePrismaService();
      await createUpload(prisma, { status: "REVIEW_REQUIRED" });
      await createUpload(prisma, { status: "REVIEW_REQUIRED" });
      await createUpload(prisma, { status: "FAILED" });
      const { service } = buildService(prisma);

      const page1 = await service.findReviewQueue({ page: 1, pageSize: 2 } as never);

      expect(page1.items).toHaveLength(2);
      expect(page1.total).toBe(3);
    });
  });

  describe("findSuspiciousUploads", () => {
    it("hardcodes the status IN (REJECTED) filter regardless of query", async () => {
      const prisma = new FakePrismaService();
      await createUpload(prisma, { status: "COMPLETED" });
      const rejected = await createUpload(prisma, { status: "REJECTED" });
      const { service } = buildService(prisma);

      const result = await service.findSuspiciousUploads({} as never);

      expect(result.items.map((item) => item.id)).toEqual([rejected.id]);
    });
  });

  describe("findOne", () => {
    it("nests extractionRuns and linkedFamilyItems", async () => {
      const prisma = new FakePrismaService();
      const upload = await createUpload(prisma);
      await prisma.extractionRun.create({
        data: {
          uploadId: upload.id,
          contentHash: upload.contentHash,
          model: "claude-haiku-5-5",
          promptVersion: "doc-engine-v1",
          inputTokens: 1200,
          outputTokens: 300,
          cachedTokens: 900,
          latencyMs: 2100,
          escalated: false,
          resultJson: {},
        } as never,
      });
      const child = await prisma.child.create({
        data: {
          accountId: upload.accountId,
          firstName: "Riya",
          lastName: null,
          dateOfBirth: null,
          grade: "5",
          schoolId: null,
          status: "ACTIVE",
          deletedAt: null,
        } as never,
      });
      await prisma.familyItem.create({
        data: {
          accountId: upload.accountId,
          uploadId: upload.id,
          childId: child.id,
          itemType: "exam",
          title: "Mathematics Examination",
          grades: [],
          sections: [],
          requirements: [],
          sourceQuote: "Mathematics Examination on 3rd Sept",
          confidence: 0.95,
          possiblyCutOff: false,
          reviewStatus: "CONFIRMED",
          deletedAt: null,
        } as never,
      });
      const { service } = buildService(prisma);

      const result = await service.findOne(upload.id);

      expect(result.extractionRuns).toHaveLength(1);
      expect(result.extractionRuns[0].model).toBe("claude-haiku-5-5");
      expect(result.extractionRuns[0].escalated).toBe(false);
      expect(result.linkedFamilyItems).toHaveLength(1);
      expect(result.linkedFamilyItems[0].title).toBe("Mathematics Examination");
      expect(result.linkedFamilyItems[0].reviewStatus).toBe("CONFIRMED");
    });

    it("throws NotFoundException for an unknown upload", async () => {
      const { service } = buildService();
      await expect(service.findOne("missing-id")).rejects.toBeInstanceOf(NotFoundException);
    });

    it("throws NotFoundException for a soft-deleted upload", async () => {
      const prisma = new FakePrismaService();
      const upload = await createUpload(prisma, { deletedAt: new Date() });
      const { service } = buildService(prisma);

      await expect(service.findOne(upload.id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("getOriginalSignedUrl", () => {
    it("audits ADMIN_VIEWED_DOCUMENT_ORIGINAL before calling the storage provider, then returns the URL", async () => {
      const prisma = new FakePrismaService();
      const upload = await createUpload(prisma, { storageKeyProcessing: "processing/1" });
      const { service, auditLog, storage } = buildService(prisma);
      const callOrder: string[] = [];
      auditLog.record.mockImplementation(async () => {
        callOrder.push("audit");
      });
      storage.getSignedUrl.mockImplementation(async () => {
        callOrder.push("signedUrl");
        return "https://signed.example.com/processing/1?sig=abc";
      });

      const result = await service.getOriginalSignedUrl(upload.id, CALLER);

      expect(callOrder).toEqual(["audit", "signedUrl"]);
      expect(auditLog.record).toHaveBeenCalledWith({
        actorType: "ADMIN",
        actorId: CALLER.id,
        action: "ADMIN_VIEWED_DOCUMENT_ORIGINAL",
        entityType: "Upload",
        entityId: upload.id,
        metadata: { role: CALLER.role },
      });
      expect(storage.getSignedUrl).toHaveBeenCalledWith({
        key: "processing/1",
        operation: "GET",
        expiresInSeconds: 300,
      });
      expect(result).toEqual({ url: "https://signed.example.com/processing/1?sig=abc", expiresInSeconds: 300 });
    });

    it("throws NotFoundException and never audits or calls storage when no storage key is present", async () => {
      const prisma = new FakePrismaService();
      const upload = await createUpload(prisma, { storageKeyProcessing: null });
      const { service, auditLog, storage } = buildService(prisma);

      await expect(service.getOriginalSignedUrl(upload.id, CALLER)).rejects.toBeInstanceOf(NotFoundException);
      expect(auditLog.record).not.toHaveBeenCalled();
      expect(storage.getSignedUrl).not.toHaveBeenCalled();
    });

    it("throws NotFoundException for an unknown upload", async () => {
      const { service, auditLog } = buildService();
      await expect(service.getOriginalSignedUrl("missing-id", CALLER)).rejects.toBeInstanceOf(NotFoundException);
      expect(auditLog.record).not.toHaveBeenCalled();
    });
  });
});
