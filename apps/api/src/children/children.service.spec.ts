import { BadRequestException, NotFoundException } from "@nestjs/common";
import { FakePrismaService } from "../database/test-prisma.helper";
import { ChildrenService } from "./children.service";

const ACCOUNT_A = "aaaaaaaa-0000-0000-0000-000000000001";
const ACCOUNT_B = "bbbbbbbb-0000-0000-0000-000000000002";

function buildService() {
  const prisma = new FakePrismaService();
  const service = new ChildrenService(prisma as never);
  return { service, prisma };
}

describe("ChildrenService", () => {
  it("create() persists a child scoped to the given account", async () => {
    const { service } = buildService();
    const child = await service.create(ACCOUNT_A, { firstName: "Riya", lastName: "Sharma" });

    expect(child.firstName).toBe("Riya");
    expect(child.status).toBe("ACTIVE");
    expect(child).not.toHaveProperty("accountId");
  });

  it("create() rejects a schoolId that doesn't exist", async () => {
    const { service } = buildService();
    await expect(
      service.create(ACCOUNT_A, { firstName: "Riya", schoolId: "00000000-0000-0000-0000-000000000000" }),
    ).rejects.toThrow(BadRequestException);
  });

  it("create() accepts a schoolId that does exist", async () => {
    const { service, prisma } = buildService();
    const school = await prisma.school.create({
      data: { name: "DPS", address: null, city: null, state: null, board: null, metadata: {} },
    });

    const child = await service.create(ACCOUNT_A, { firstName: "Riya", schoolId: school.id });
    expect(child.schoolId).toBe(school.id);
  });

  it("findAllForAccount only returns the caller's own, non-deleted children", async () => {
    const { service, prisma } = buildService();
    await service.create(ACCOUNT_A, { firstName: "Riya" });
    await service.create(ACCOUNT_A, { firstName: "Arjun" });
    await service.create(ACCOUNT_B, { firstName: "Someone Else's Kid" });
    const [toArchive] = await prisma.child.findMany({ where: { accountId: ACCOUNT_A } });
    await service.remove(ACCOUNT_A, toArchive.id);

    const result = await service.findAllForAccount(ACCOUNT_A);

    expect(result).toHaveLength(1);
    expect(result[0].firstName).toBe("Arjun");
  });

  it("update() throws NotFoundException for a child belonging to another account (never leaks existence)", async () => {
    const { service } = buildService();
    const child = await service.create(ACCOUNT_B, { firstName: "Not Yours" });

    await expect(service.update(ACCOUNT_A, child.id, { firstName: "Hijacked" })).rejects.toThrow(NotFoundException);
  });

  it("update() throws NotFoundException for an unknown id", async () => {
    const { service } = buildService();
    await expect(
      service.update(ACCOUNT_A, "00000000-0000-0000-0000-000000000000", { firstName: "X" }),
    ).rejects.toThrow(NotFoundException);
  });

  it("update() applies only the fields supplied, leaving others untouched", async () => {
    const { service } = buildService();
    const child = await service.create(ACCOUNT_A, { firstName: "Riya", grade: "Grade 4" });

    const updated = await service.update(ACCOUNT_A, child.id, { grade: "Grade 5" });

    expect(updated.grade).toBe("Grade 5");
    expect(updated.firstName).toBe("Riya");
  });

  it("remove() soft-deletes (status=ARCHIVED + deletedAt set) rather than hard-deleting", async () => {
    const { service, prisma } = buildService();
    const child = await service.create(ACCOUNT_A, { firstName: "Riya" });

    await service.remove(ACCOUNT_A, child.id);

    const [stored] = prisma.child._all();
    expect(stored.status).toBe("ARCHIVED");
    expect(stored.deletedAt).not.toBeNull();
  });

  it("remove() throws NotFoundException for a child belonging to another account", async () => {
    const { service } = buildService();
    const child = await service.create(ACCOUNT_B, { firstName: "Not Yours" });

    await expect(service.remove(ACCOUNT_A, child.id)).rejects.toThrow(NotFoundException);
  });
});
