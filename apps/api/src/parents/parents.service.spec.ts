import { BadRequestException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { FakePrismaService } from "../database/test-prisma.helper";
import { ChildrenService } from "../children/children.service";
import type { UploadsService } from "../uploads/uploads.service";
import { AuditLogService } from "../audit/audit-log.service";
import { ParentsService } from "./parents.service";

function buildService() {
  const prisma = new FakePrismaService();
  // ChildrenService has no external deps beyond PrismaService, so it's
  // cheap to construct for real here and get genuine cross-service
  // behavior; UploadsService needs a storage/queue provider it has no
  // reason to exercise in this file, so it's stubbed to just the one
  // method ParentsService actually calls.
  const children = new ChildrenService(prisma as never);
  const uploads = { removeAllForAccount: jest.fn().mockResolvedValue(0) } as unknown as UploadsService;
  const auditLog = new AuditLogService(prisma as never);
  const otpChallenges = {
    requestEmailChallenge: jest.fn(),
    verifyEmailChallenge: jest.fn(async (_email: string, code: string) => {
      if (code !== "123456") throw new UnauthorizedException();
    }),
  };
  const service = new ParentsService(prisma as never, children, uploads, auditLog, otpChallenges as never);
  return { service, prisma, uploads, auditLog };
}

async function seedAccount(prisma: FakePrismaService, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.account.create({
    data: {
      auth0UserId: "local|test-user",
      phoneNumber: "+919876543210",
      displayName: "Priya Sharma",
      status: "ACTIVE",
      deletedAt: null,
      ...overrides,
    },
  });
}

describe("ParentsService", () => {
  it("getSelf returns the account's own profile, scoped strictly to the given accountId", async () => {
    const { service, prisma } = buildService();
    const account = await seedAccount(prisma);
    await seedAccount(prisma, { auth0UserId: "local|other-user", phoneNumber: "+919999999999" });

    const profile = await service.getSelf(account.id);

    expect(profile).toEqual({
      id: account.id,
      phoneNumber: "+919876543210",
      displayName: "Priya Sharma",
      relation: null,
      status: "ACTIVE",
      createdAt: account.createdAt,
    });
  });

  it("getSelf never leaks auth0UserId (spec §51 — no raw entity fields)", async () => {
    const { service, prisma } = buildService();
    const account = await seedAccount(prisma);

    const profile = await service.getSelf(account.id);

    expect(profile).not.toHaveProperty("auth0UserId");
  });

  it("getSelf throws NotFoundException for a soft-deleted account", async () => {
    const { service, prisma } = buildService();
    const account = await seedAccount(prisma, { deletedAt: new Date() });

    await expect(service.getSelf(account.id)).rejects.toThrow(NotFoundException);
  });

  it("getSelf throws NotFoundException for an unknown accountId", async () => {
    const { service } = buildService();
    await expect(service.getSelf("00000000-0000-0000-0000-000000000000")).rejects.toThrow(NotFoundException);
  });

  it("updateSelf updates only displayName and returns the refreshed profile", async () => {
    const { service, prisma } = buildService();
    const account = await seedAccount(prisma);

    const updated = await service.updateSelf(account.id, { displayName: "Priya S." });

    expect(updated.displayName).toBe("Priya S.");
    expect(updated.phoneNumber).toBe("+919876543210"); // untouched
    const [stored] = prisma.account._all();
    expect(stored.displayName).toBe("Priya S.");
  });

  it("changes the email only with the code sent to it, and only if no other account has it", async () => {
    const { service, prisma } = buildService();
    const account = await seedAccount(prisma, { email: "old@example.com" });
    await seedAccount(prisma, { auth0UserId: "local|other", phoneNumber: "+919999999999", email: "taken@example.com" });

    await expect(service.updateSelf(account.id, { email: "new@example.com" })).rejects.toThrow(BadRequestException);
    await expect(service.confirmEmailChange(account.id, "new@example.com", "000000")).rejects.toThrow(BadRequestException);
    await expect(service.confirmEmailChange(account.id, "taken@example.com", "123456")).rejects.toThrow(BadRequestException);
    expect((await service.getSelf(account.id)).email).toBe("old@example.com");

    // Older app versions send the unchanged email with every save.
    await expect(service.updateSelf(account.id, { displayName: "P", email: "old@example.com" })).resolves.toMatchObject({ displayName: "P" });
    await expect(service.confirmEmailChange(account.id, "new@example.com", "123456")).resolves.toMatchObject({ email: "new@example.com" });
  });

  it("updateSelf leaves displayName untouched when the DTO omits it", async () => {
    const { service, prisma } = buildService();
    const account = await seedAccount(prisma);

    const updated = await service.updateSelf(account.id, {});

    expect(updated.displayName).toBe("Priya Sharma");
  });

  it("updateSelf throws NotFoundException for a soft-deleted account rather than resurrecting it", async () => {
    const { service, prisma } = buildService();
    const account = await seedAccount(prisma, { deletedAt: new Date() });

    await expect(service.updateSelf(account.id, { displayName: "New Name" })).rejects.toThrow(NotFoundException);
  });

  describe("deleteSelf (spec §47 — account/data deletion architecture)", () => {
    it("soft-deletes the account (status DELETED + deletedAt set), never a hard delete", async () => {
      const { service, prisma } = buildService();
      const account = await seedAccount(prisma);

      await service.deleteSelf(account.id);

      const [stored] = prisma.account._all();
      expect(stored.status).toBe("DELETED");
      expect(stored.deletedAt).not.toBeNull();
    });

    it("cascades to soft-delete every active child on the account", async () => {
      const { service, prisma } = buildService();
      const account = await seedAccount(prisma);
      await prisma.child.create({ data: { accountId: account.id, firstName: "Amit", lastName: null, dateOfBirth: null, grade: null, schoolId: null, status: "ACTIVE", deletedAt: null } as never });
      await prisma.child.create({ data: { accountId: account.id, firstName: "Priya", lastName: null, dateOfBirth: null, grade: null, schoolId: null, status: "ACTIVE", deletedAt: null } as never });

      await service.deleteSelf(account.id);

      const children = prisma.child._all().filter((c) => c.accountId === account.id);
      expect(children.every((c) => c.status === "ARCHIVED" && c.deletedAt !== null)).toBe(true);
    });

    it("delegates upload cleanup to UploadsService.removeAllForAccount", async () => {
      const { service, prisma, uploads } = buildService();
      const account = await seedAccount(prisma);

      await service.deleteSelf(account.id);

      expect(uploads.removeAllForAccount).toHaveBeenCalledWith(account.id);
    });

    it("writes an ACCOUNT_DELETED audit log row", async () => {
      const { service, prisma } = buildService();
      const account = await seedAccount(prisma);

      await service.deleteSelf(account.id);

      const [row] = prisma.auditLog._all();
      expect(row.action).toBe("ACCOUNT_DELETED");
      expect(row.actorType).toBe("PARENT");
      expect(row.actorId).toBe(account.id);
      expect(row.entityId).toBe(account.id);
    });

    it("throws NotFoundException for an already-deleted account rather than re-running deletion", async () => {
      const { service, prisma } = buildService();
      const account = await seedAccount(prisma, { deletedAt: new Date() });

      await expect(service.deleteSelf(account.id)).rejects.toThrow(NotFoundException);
    });

    it("does not touch another account's children", async () => {
      const { service, prisma } = buildService();
      const account = await seedAccount(prisma);
      const other = await seedAccount(prisma, { auth0UserId: "local|other", phoneNumber: "+919999999998" });
      await prisma.child.create({ data: { accountId: other.id, firstName: "NotMine", lastName: null, dateOfBirth: null, grade: null, schoolId: null, status: "ACTIVE", deletedAt: null } as never });

      await service.deleteSelf(account.id);

      const [otherChild] = prisma.child._all().filter((c) => c.accountId === other.id);
      expect(otherChild.status).toBe("ACTIVE");
      expect(otherChild.deletedAt).toBeNull();
    });
  });
});
