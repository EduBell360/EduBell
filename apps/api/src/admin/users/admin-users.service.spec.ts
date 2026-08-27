import { NotFoundException } from "@nestjs/common";
import { AccountStatus } from "@edubell/shared-types";
import { FakePrismaService } from "../../database/test-prisma.helper";
import type { AuditLogService } from "../../audit/audit-log.service";
import { maskEmail, maskPhone } from "../common/pii-mask.util";
import { AdminUsersService } from "./admin-users.service";

const CALLER = { id: "admin-1", email: "admin@edubell.com", role: "Founder" };

function buildService(prisma = new FakePrismaService()) {
  const auditLog = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new AdminUsersService(prisma as never, auditLog as unknown as AuditLogService);
  return { service, prisma, auditLog };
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

function createChild(prisma: FakePrismaService, accountId: string, overrides: Record<string, unknown> = {}) {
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

describe("AdminUsersService", () => {
  describe("findAll", () => {
    it("filters by status", async () => {
      const prisma = new FakePrismaService();
      await createAccount(prisma, { status: "ACTIVE" });
      const suspended = await createAccount(prisma, { status: "SUSPENDED" });
      const { service } = buildService(prisma);

      const result = await service.findAll({ status: AccountStatus.SUSPENDED } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(suspended.id);
      expect(result.items[0].status).toBe("SUSPENDED");
    });

    it("filters by createdFrom/createdTo", async () => {
      const prisma = new FakePrismaService();
      await createAccount(prisma, { createdAt: new Date("2026-01-01") });
      const inRange = await createAccount(prisma, { createdAt: new Date("2026-06-01") });
      await createAccount(prisma, { createdAt: new Date("2026-11-01") });
      const { service } = buildService(prisma);

      const result = await service.findAll({
        createdFrom: "2026-03-01T00:00:00.000Z",
        createdTo: "2026-09-01T00:00:00.000Z",
      } as never);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(inRange.id);
    });

    it("paginates using page/pageSize and reports the correct total", async () => {
      const prisma = new FakePrismaService();
      await createAccount(prisma);
      await createAccount(prisma);
      await createAccount(prisma);
      const { service } = buildService(prisma);

      const page1 = await service.findAll({ page: 1, pageSize: 2 } as never);
      const page2 = await service.findAll({ page: 2, pageSize: 2 } as never);

      expect(page1.items).toHaveLength(2);
      expect(page2.items).toHaveLength(1);
      expect(page1.total).toBe(3);
      expect(page2.total).toBe(3);
    });

    it("never includes a raw phone/email in the summary DTO — only masked fields", async () => {
      const prisma = new FakePrismaService();
      await createAccount(prisma, { phoneNumber: "+919812345678", email: "priya@example.com" });
      const { service } = buildService(prisma);

      const result = await service.findAll({} as never);

      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain("+919812345678");
      expect(serialized).not.toContain("priya@example.com");
      expect(result.items[0].maskedPhone).toBe(maskPhone("+919812345678"));
      expect(result.items[0].maskedEmail).toBe(maskEmail("priya@example.com"));
    });

    it("aggregates childCount per account via groupBy", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      await createChild(prisma, account.id);
      await createChild(prisma, account.id, { firstName: "Second" });
      const { service } = buildService(prisma);

      const result = await service.findAll({} as never);

      expect(result.items[0].childCount).toBe(2);
    });

    it("runs a raw-SQL name search and filters accounts down to the matching ids", async () => {
      const prisma = new FakePrismaService();
      const matching = await createAccount(prisma, { displayName: "Priya Sharma" });
      await createAccount(prisma, { displayName: "Amit Kumar" });
      const queryRaw = jest.fn().mockResolvedValue([{ id: matching.id }]);
      Object.assign(prisma, { $queryRaw: queryRaw });
      const { service } = buildService(prisma);

      const result = await service.findAll({ search: "Priya" } as never);

      expect(queryRaw).toHaveBeenCalledTimes(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(matching.id);
    });

    it("returns an empty page without querying accounts when the search matches nothing", async () => {
      const prisma = new FakePrismaService();
      await createAccount(prisma);
      const queryRaw = jest.fn().mockResolvedValue([]);
      Object.assign(prisma, { $queryRaw: queryRaw });
      const findManySpy = jest.spyOn(prisma.account, "findMany");
      const { service } = buildService(prisma);

      const result = await service.findAll({ search: "Nobody" } as never);

      expect(result).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
      expect(findManySpy).not.toHaveBeenCalled();
    });
  });

  describe("findOne", () => {
    it("returns account detail including statusReason/statusUpdatedAt", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma, {
        status: "SUSPENDED",
        statusReason: "Fraudulent uploads",
        statusUpdatedAt: new Date("2026-02-01"),
        statusUpdatedBy: "admin@edubell.com",
      });
      const { service } = buildService(prisma);

      const result = await service.findOne(account.id);

      expect(result.statusReason).toBe("Fraudulent uploads");
      expect(result.statusUpdatedAt).toEqual(new Date("2026-02-01"));
    });

    it("throws NotFoundException for an unknown account", async () => {
      const { service } = buildService();
      await expect(service.findOne("missing-id")).rejects.toBeInstanceOf(NotFoundException);
    });

    it("throws NotFoundException for a soft-deleted account", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma, { deletedAt: new Date() });
      const { service } = buildService(prisma);

      await expect(service.findOne(account.id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("findChildren", () => {
    it("returns child summaries without a dateOfBirth field", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma);
      await createChild(prisma, account.id);
      const { service } = buildService(prisma);

      const result = await service.findChildren(account.id);

      expect(result).toHaveLength(1);
      expect(result[0]).not.toHaveProperty("dateOfBirth");
      expect(result[0].firstName).toBe("Riya");
    });

    it("throws NotFoundException for an unknown account", async () => {
      const { service } = buildService();
      await expect(service.findChildren("missing-id")).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("revealPii", () => {
    it("returns raw phone/email/displayName and writes exactly one ADMIN_VIEWED_PII audit row", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma, { phoneNumber: "+919812345678", email: "priya@example.com", displayName: "Priya Sharma" });
      const { service, auditLog } = buildService(prisma);

      const result = await service.revealPii(account.id, CALLER);

      expect(result).toEqual({ phoneNumber: "+919812345678", email: "priya@example.com", displayName: "Priya Sharma" });
      expect(auditLog.record).toHaveBeenCalledTimes(1);
      expect(auditLog.record).toHaveBeenCalledWith({
        actorType: "ADMIN",
        actorId: CALLER.id,
        action: "ADMIN_VIEWED_PII",
        entityType: "Account",
        entityId: account.id,
        metadata: { role: CALLER.role },
      });
    });

    it("throws NotFoundException and never audits when the account is missing", async () => {
      const { service, auditLog } = buildService();

      await expect(service.revealPii("missing-id", CALLER)).rejects.toBeInstanceOf(NotFoundException);
      expect(auditLog.record).not.toHaveBeenCalled();
    });
  });

  describe("suspend", () => {
    it("sets status to SUSPENDED, stamps the reason/updatedAt/updatedBy, and audits before/after status", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma, { status: "ACTIVE" });
      const { service, auditLog } = buildService(prisma);

      const result = await service.suspend(account.id, CALLER, { reason: "Repeated fraudulent uploads" });

      expect(result.status).toBe(AccountStatus.SUSPENDED);
      expect(result.statusReason).toBe("Repeated fraudulent uploads");
      expect(auditLog.record).toHaveBeenCalledTimes(1);
      expect(auditLog.record).toHaveBeenCalledWith({
        actorType: "ADMIN",
        actorId: CALLER.id,
        action: "ADMIN_SUSPENDED_ACCOUNT",
        entityType: "Account",
        entityId: account.id,
        metadata: { role: CALLER.role, reason: "Repeated fraudulent uploads", previousStatus: "ACTIVE", newStatus: AccountStatus.SUSPENDED },
      });
    });

    it("throws NotFoundException for an unknown account and never audits", async () => {
      const { service, auditLog } = buildService();
      await expect(service.suspend("missing-id", CALLER, { reason: "Some real reason" })).rejects.toBeInstanceOf(NotFoundException);
      expect(auditLog.record).not.toHaveBeenCalled();
    });
  });

  describe("reactivate", () => {
    it("sets status back to ACTIVE, clears the cached statusReason, and audits before/after status", async () => {
      const prisma = new FakePrismaService();
      const account = await createAccount(prisma, { status: "SUSPENDED", statusReason: "Old reason" });
      const { service, auditLog } = buildService(prisma);

      const result = await service.reactivate(account.id, CALLER);

      expect(result.status).toBe(AccountStatus.ACTIVE);
      expect(result.statusReason).toBeNull();
      expect(auditLog.record).toHaveBeenCalledTimes(1);
      expect(auditLog.record).toHaveBeenCalledWith({
        actorType: "ADMIN",
        actorId: CALLER.id,
        action: "ADMIN_REACTIVATED_ACCOUNT",
        entityType: "Account",
        entityId: account.id,
        metadata: { role: CALLER.role, reason: null, previousStatus: "SUSPENDED", newStatus: AccountStatus.ACTIVE },
      });
    });

    it("throws NotFoundException for an unknown account and never audits", async () => {
      const { service, auditLog } = buildService();
      await expect(service.reactivate("missing-id", CALLER)).rejects.toBeInstanceOf(NotFoundException);
      expect(auditLog.record).not.toHaveBeenCalled();
    });
  });
});
