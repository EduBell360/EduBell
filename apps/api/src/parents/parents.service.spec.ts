import { NotFoundException } from "@nestjs/common";
import { FakePrismaService } from "../database/test-prisma.helper";
import { ParentsService } from "./parents.service";

function buildService() {
  const prisma = new FakePrismaService();
  const service = new ParentsService(prisma as never);
  return { service, prisma };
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
});
