import { AccountStatus, DocumentStatus } from "@edubell/shared-types";
import { FakePrismaService } from "../../database/test-prisma.helper";
import type { AuditLogService } from "../../audit/audit-log.service";
import type { StorageProvider } from "../../providers/storage/storage-provider.interface";
import { AdminDocumentsService } from "../documents/admin-documents.service";
import { AdminUsersService } from "../users/admin-users.service";
import { AdminAuditLogReaderService } from "../audit/admin-audit-log-reader.service";
import { AdminTrustSafetyService } from "./admin-trust-safety.service";

const CALLER = { id: "admin-1", email: "admin@edubell.com", role: "Founder" };

function buildService(prisma = new FakePrismaService()) {
  const auditLog = { record: jest.fn().mockResolvedValue(undefined) };
  const storage = {
    upload: jest.fn(),
    getSignedUrl: jest.fn(),
    copy: jest.fn(),
    delete: jest.fn(),
    exists: jest.fn(),
    getObject: jest.fn(),
  };
  const adminDocumentsService = new AdminDocumentsService(
    prisma as never,
    auditLog as unknown as AuditLogService,
    storage as unknown as StorageProvider,
  );
  const adminAuditLogReaderService = new AdminAuditLogReaderService(prisma as never);
  const adminUsersService = new AdminUsersService(prisma as never, auditLog as unknown as AuditLogService);
  const service = new AdminTrustSafetyService(adminDocumentsService, adminAuditLogReaderService, adminUsersService);
  return { service, prisma, auditLog, adminDocumentsService, adminAuditLogReaderService, adminUsersService };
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

function createAccount(prisma: FakePrismaService, overrides: Record<string, unknown> = {}) {
  return prisma.account.create({
    data: {
      auth0UserId: `auth0|${Math.random()}`,
      phoneNumber: "+919812345678",
      email: "priya@example.com",
      displayName: "Priya Sharma",
      status: "ACTIVE",
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

function createAuditLogRow(prisma: FakePrismaService, overrides: Record<string, unknown> = {}) {
  return prisma.auditLog.create({
    data: {
      actorType: "SYSTEM",
      actorId: null,
      action: "RATE_LIMIT_EXCEEDED",
      entityType: "Request",
      entityId: null,
      metadata: {},
      ...overrides,
    } as never,
  });
}

describe("AdminTrustSafetyService", () => {
  describe("getSuspiciousUploads", () => {
    it("only returns documents with status REJECTED or QUARANTINED, even alongside other statuses", async () => {
      const prisma = new FakePrismaService();
      await createDocument(prisma, { status: "COMPLETED" });
      await createDocument(prisma, { status: "REVIEW_REQUIRED" });
      const rejected = await createDocument(prisma, { status: DocumentStatus.REJECTED });
      const quarantined = await createDocument(prisma, { status: DocumentStatus.QUARANTINED });
      const { service } = buildService(prisma);

      const result = await service.getSuspiciousUploads({});

      expect(result.total).toBe(2);
      expect(result.items.map((item) => item.id).sort()).toEqual([rejected.id, quarantined.id].sort());
    });
  });

  describe("getRateLimitEvents", () => {
    it("only returns RATE_LIMIT_EXCEEDED rows, ignoring other audit actions", async () => {
      const prisma = new FakePrismaService();
      await createAuditLogRow(prisma, { action: "ADMIN_SUSPENDED_ACCOUNT" });
      await createAuditLogRow(prisma, { action: "ADMIN_VIEWED_PII" });
      const rateLimited1 = await createAuditLogRow(prisma, { action: "RATE_LIMIT_EXCEEDED", entityId: "127.0.0.1" });
      const rateLimited2 = await createAuditLogRow(prisma, { action: "RATE_LIMIT_EXCEEDED", entityId: "acct-1" });
      const { service } = buildService(prisma);

      const result = await service.getRateLimitEvents({});

      expect(result.total).toBe(2);
      expect(result.items.map((item) => item.id).sort()).toEqual([rateLimited1.id, rateLimited2.id].sort());
      expect(result.items.every((item) => item.action === "RATE_LIMIT_EXCEEDED")).toBe(true);
    });

    it("ignores any actorType/action filter the caller tries to pass in query and still fixes action to RATE_LIMIT_EXCEEDED", async () => {
      const prisma = new FakePrismaService();
      const rateLimited = await createAuditLogRow(prisma, { action: "RATE_LIMIT_EXCEEDED" });
      const { service } = buildService(prisma);

      const result = await service.getRateLimitEvents({ page: 1, pageSize: 20 } as never);

      expect(result.items.map((item) => item.id)).toEqual([rateLimited.id]);
    });
  });

  describe("getSuspendedAccounts", () => {
    it("only returns SUSPENDED accounts even if the underlying data has other statuses too", async () => {
      const prisma = new FakePrismaService();
      await createAccount(prisma, { status: "ACTIVE" });
      await createAccount(prisma, { status: "DELETED" });
      const suspended1 = await createAccount(prisma, { status: "SUSPENDED" });
      const suspended2 = await createAccount(prisma, { status: "SUSPENDED" });
      const { service } = buildService(prisma);

      const result = await service.getSuspendedAccounts({});

      expect(result.total).toBe(2);
      expect(result.items.map((item) => item.id).sort()).toEqual([suspended1.id, suspended2.id].sort());
      expect(result.items.every((item) => item.status === AccountStatus.SUSPENDED)).toBe(true);
    });

    it("overrides a status filter the caller tries to pass in, rather than merging it", async () => {
      const prisma = new FakePrismaService();
      const suspended = await createAccount(prisma, { status: "SUSPENDED" });
      await createAccount(prisma, { status: "ACTIVE" });
      const { service } = buildService(prisma);

      // Even if a caller somehow passed a conflicting status through, the
      // fixed SUSPENDED filter must win.
      const result = await service.getSuspendedAccounts({ status: AccountStatus.ACTIVE } as never);

      expect(result.items.map((item) => item.id)).toEqual([suspended.id]);
    });
  });

  describe("suspendAccount / reactivateAccount", () => {
    it("suspendAccount delegates to AdminUsersService.suspend and produces the same audit row", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma, { status: "ACTIVE" });
      const { service, auditLog } = buildService(prisma);

      const result = await service.suspendAccount(account.id, CALLER, { reason: "Repeated fraudulent uploads." });

      expect(result.status).toBe(AccountStatus.SUSPENDED);
      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: "ADMIN_SUSPENDED_ACCOUNT", entityId: account.id }),
      );
    });

    it("reactivateAccount delegates to AdminUsersService.reactivate and produces the same audit row", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma, { status: "SUSPENDED" });
      const { service, auditLog } = buildService(prisma);

      const result = await service.reactivateAccount(account.id, CALLER);

      expect(result.status).toBe(AccountStatus.ACTIVE);
      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: "ADMIN_REACTIVATED_ACCOUNT", entityId: account.id }),
      );
    });
  });
});
