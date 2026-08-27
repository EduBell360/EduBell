import { NotFoundException } from "@nestjs/common";
import { FakePrismaService } from "../../database/test-prisma.helper";
import type { AuditLogService } from "../../audit/audit-log.service";
import { AdminConfigService } from "./admin-config.service";

const CALLER = { id: "admin-1", email: "admin@edubell.com", role: "Founder" };

function buildService(prisma = new FakePrismaService()) {
  const auditLog = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new AdminConfigService(prisma as never, auditLog as unknown as AuditLogService);
  return { service, prisma, auditLog };
}

function createConfig(prisma: FakePrismaService, overrides: Record<string, unknown> = {}) {
  return prisma.systemConfig.create({
    data: {
      key: "confidence.autoAcceptMin",
      value: 0.85,
      description: "Minimum confidence for auto-accept.",
      updatedBy: "seed@edubell.com",
      ...overrides,
    } as never,
  });
}

describe("AdminConfigService", () => {
  describe("findAll", () => {
    it("returns every SystemConfig row", async () => {
      const prisma = new FakePrismaService();
      await createConfig(prisma, { key: "a" });
      await createConfig(prisma, { key: "b" });
      const { service } = buildService(prisma);

      const result = await service.findAll();

      expect(result).toHaveLength(2);
      expect(result.map((row) => row.key).sort()).toEqual(["a", "b"]);
    });
  });

  describe("findOne", () => {
    it("returns the matching row", async () => {
      const prisma = new FakePrismaService();
      await createConfig(prisma, { key: "confidence.reviewMin", value: 0.5 });
      const { service } = buildService(prisma);

      const result = await service.findOne("confidence.reviewMin");

      expect(result.key).toBe("confidence.reviewMin");
      expect(result.value).toBe(0.5);
    });

    it("throws NotFoundException for an unknown key", async () => {
      const { service } = buildService();

      await expect(service.findOne("does.not.exist")).rejects.toThrow(NotFoundException);
    });
  });

  describe("update", () => {
    it("updates an existing key, sets updatedBy, and audits before/after value", async () => {
      const prisma = new FakePrismaService();
      await createConfig(prisma, { key: "confidence.autoAcceptMin", value: 0.85, updatedBy: "seed@edubell.com" });
      const { service, auditLog } = buildService(prisma);

      const result = await service.update("confidence.autoAcceptMin", { value: 0.9 }, CALLER);

      expect(result.value).toBe(0.9);
      expect(result.updatedBy).toBe(CALLER.email);
      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorType: "ADMIN",
          actorId: CALLER.id,
          action: "ADMIN_UPDATED_SYSTEM_CONFIG",
          entityType: "SystemConfig",
          entityId: "confidence.autoAcceptMin",
          metadata: expect.objectContaining({ role: CALLER.role, previousValue: 0.85, newValue: 0.9 }),
        }),
      );
    });

    it("preserves the existing description when the update omits it", async () => {
      const prisma = new FakePrismaService();
      await createConfig(prisma, { key: "confidence.autoAcceptMin", value: 0.85, description: "Original description." });
      const { service } = buildService(prisma);

      const result = await service.update("confidence.autoAcceptMin", { value: 0.9 }, CALLER);

      expect(result.description).toBe("Original description.");
    });

    it("creates a brand-new key when it doesn't already exist, with previousValue null in the audit metadata", async () => {
      const { service, auditLog, prisma } = buildService();

      const result = await service.update("brand.new.key", { value: { threshold: 42 }, description: "New key." }, CALLER);

      expect(result.key).toBe("brand.new.key");
      expect(result.value).toEqual({ threshold: 42 });
      expect(result.description).toBe("New key.");
      expect(result.updatedBy).toBe(CALLER.email);
      expect(await prisma.systemConfig.findUnique({ where: { key: "brand.new.key" } })).not.toBeNull();
      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "ADMIN_UPDATED_SYSTEM_CONFIG",
          entityId: "brand.new.key",
          metadata: expect.objectContaining({ previousValue: null, newValue: { threshold: 42 } }),
        }),
      );
    });
  });
});
