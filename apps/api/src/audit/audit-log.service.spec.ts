import { FakePrismaService } from "../database/test-prisma.helper";
import { AuditLogService } from "./audit-log.service";

describe("AuditLogService", () => {
  it("records an audit row with the given fields", async () => {
    const prisma = new FakePrismaService();
    const service = new AuditLogService(prisma as never);

    await service.record({
      actorType: "PARENT",
      actorId: "account-1",
      action: "ACCOUNT_DELETED",
      entityType: "Account",
      entityId: "account-1",
      metadata: { childrenArchived: 2 },
    });

    const [row] = prisma.auditLog._all();
    expect(row.actorType).toBe("PARENT");
    expect(row.actorId).toBe("account-1");
    expect(row.action).toBe("ACCOUNT_DELETED");
    expect(row.entityType).toBe("Account");
    expect(row.entityId).toBe("account-1");
    expect(row.metadata).toEqual({ childrenArchived: 2 });
  });

  it("defaults actorId/entityId/metadata when omitted", async () => {
    const prisma = new FakePrismaService();
    const service = new AuditLogService(prisma as never);

    await service.record({ actorType: "SYSTEM", action: "SOMETHING_HAPPENED", entityType: "Document" });

    const [row] = prisma.auditLog._all();
    expect(row.actorId).toBeNull();
    expect(row.entityId).toBeNull();
    expect(row.metadata).toEqual({});
  });

  it("swallows a write failure rather than throwing (the audited operation must not fail because of it)", async () => {
    const prisma = new FakePrismaService();
    prisma.auditLog.create = jest.fn().mockRejectedValue(new Error("db is down"));
    const service = new AuditLogService(prisma as never);

    await expect(service.record({ actorType: "SYSTEM", action: "X", entityType: "Y" })).resolves.toBeUndefined();
  });
});
