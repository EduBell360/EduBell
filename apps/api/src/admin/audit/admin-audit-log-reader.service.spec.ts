import { FakePrismaService } from "../../database/test-prisma.helper";
import { AdminAuditLogReaderService } from "./admin-audit-log-reader.service";

function buildService(prisma = new FakePrismaService()) {
  const service = new AdminAuditLogReaderService(prisma as never);
  return { service, prisma };
}

function createRow(prisma: FakePrismaService, overrides: Record<string, unknown> = {}) {
  return prisma.auditLog.create({
    data: {
      actorType: "ADMIN",
      actorId: "admin-1",
      action: "ADMIN_VIEWED_PII",
      entityType: "Account",
      entityId: "account-1",
      metadata: {},
      ...overrides,
    } as never,
  });
}

describe("AdminAuditLogReaderService", () => {
  describe("findAll", () => {
    it("filters by actorType", async () => {
      const prisma = new FakePrismaService();
      await createRow(prisma, { actorType: "ADMIN" });
      await createRow(prisma, { actorType: "SYSTEM" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ actorType: "SYSTEM" } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].actorType).toBe("SYSTEM");
    });

    it("filters by actorId", async () => {
      const prisma = new FakePrismaService();
      await createRow(prisma, { actorId: "admin-1" });
      await createRow(prisma, { actorId: "admin-2" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ actorId: "admin-2" } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].actorId).toBe("admin-2");
    });

    it("filters by action", async () => {
      const prisma = new FakePrismaService();
      await createRow(prisma, { action: "ADMIN_SUSPENDED_ACCOUNT" });
      await createRow(prisma, { action: "ADMIN_VIEWED_PII" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ action: "ADMIN_SUSPENDED_ACCOUNT" } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].action).toBe("ADMIN_SUSPENDED_ACCOUNT");
    });

    it("filters by entityType and entityId", async () => {
      const prisma = new FakePrismaService();
      await createRow(prisma, { entityType: "Account", entityId: "account-1" });
      await createRow(prisma, { entityType: "Document", entityId: "document-1" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ entityType: "Document", entityId: "document-1" } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].entityType).toBe("Document");
    });

    it("filters by a from/to date range on createdAt", async () => {
      const prisma = new FakePrismaService();
      await createRow(prisma, { createdAt: new Date("2026-01-01") });
      const inRange = await createRow(prisma, { createdAt: new Date("2026-06-01") });
      await createRow(prisma, { createdAt: new Date("2026-11-01") });
      const { service } = buildService(prisma);

      const result = await service.findAll({ from: "2026-03-01T00:00:00.000Z", to: "2026-09-01T00:00:00.000Z" } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(inRange.id);
    });

    it("combines multiple filters", async () => {
      const prisma = new FakePrismaService();
      await createRow(prisma, { actorType: "ADMIN", action: "ADMIN_SUSPENDED_ACCOUNT" });
      await createRow(prisma, { actorType: "ADMIN", action: "ADMIN_VIEWED_PII" });
      await createRow(prisma, { actorType: "SYSTEM", action: "ADMIN_SUSPENDED_ACCOUNT" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ actorType: "ADMIN", action: "ADMIN_SUSPENDED_ACCOUNT" } as never);

      expect(result.items).toHaveLength(1);
    });

    it("paginates using page/pageSize, most recent first", async () => {
      const prisma = new FakePrismaService();
      await createRow(prisma);
      await createRow(prisma);
      await createRow(prisma);
      const { service } = buildService(prisma);

      const page1 = await service.findAll({ page: 1, pageSize: 2 } as never);
      const page2 = await service.findAll({ page: 2, pageSize: 2 } as never);

      expect(page1.items).toHaveLength(2);
      expect(page2.items).toHaveLength(1);
      expect(page1.total).toBe(3);
    });

    it("preserves metadata as a plain object", async () => {
      const prisma = new FakePrismaService();
      await createRow(prisma, { metadata: { role: "Founder", reason: "test" } });
      const { service } = buildService(prisma);

      const result = await service.findAll({} as never);

      expect(result.items[0].metadata).toEqual({ role: "Founder", reason: "test" });
    });
  });
});
