import { NotFoundException } from "@nestjs/common";
import { FakePrismaService } from "../database/test-prisma.helper";
import { FamilyItemsService } from "./family-items.service";

async function setup() {
  const prisma = new FakePrismaService();
  const service = new FamilyItemsService(prisma as never, {} as never);
  const child = await prisma.child.create({ data: { accountId: "me", deletedAt: null } as never });
  const item = (accountId = "me", reviewStatus = "PENDING_REVIEW") =>
    prisma.familyItem.create({ data: { accountId, childId: null, canonicalItemId: null, mergedIntoId: null, reviewStatus, deletedAt: null } as never });
  const ask = (familyItemId: string, questionType: string) =>
    prisma.reviewQuestion.create({ data: { familyItemId, questionType, status: "OPEN" } as never });
  return { prisma, service, child, item, ask };
}

describe("FamilyItemsService.assignChild", () => {
  it("sets the child on every item and settles only the child and section questions", async () => {
    const { service, child, item, ask } = await setup();
    const [a, b, c] = [await item(), await item(), await item()];
    await ask(a.id, "CHILD");
    await ask(b.id, "SECTION_LABEL");
    await ask(c.id, "DATE");

    const result = await service.assignChild("me", [a.id, b.id, c.id], child.id);

    expect(result.map((i) => i.childId)).toEqual([child.id, child.id, child.id]);
    expect(result.map((i) => i.hasOpenQuestions)).toEqual([false, false, true]);
  });

  it("changes nothing when one item belongs to another family", async () => {
    const { prisma, service, child, item } = await setup();
    const [mine, theirs] = [await item(), await item("other")];

    await expect(service.assignChild("me", [mine.id, theirs.id], child.id)).rejects.toThrow(NotFoundException);
    expect((await prisma.familyItem.findUnique({ where: { id: mine.id } }))?.childId).toBeNull();
  });

  it("rejects a child from another family", async () => {
    const { prisma, service, item } = await setup();
    const stranger = await prisma.child.create({ data: { accountId: "other", deletedAt: null } as never });
    await expect(service.assignChild("me", [(await item()).id], stranger.id)).rejects.toThrow(NotFoundException);
  });
});

describe("FamilyItemsService.review", () => {
  it("approves waiting and rejected items, but not one with an open question", async () => {
    const { service, item, ask } = await setup();
    const [waiting, rejected, questioned] = [await item(), await item("me", "REJECTED"), await item()];
    await ask(questioned.id, "DATE");

    const result = await service.review("me", [waiting.id, rejected.id, questioned.id], "approve");
    expect(result.map((i) => i.reviewStatus)).toEqual(["CONFIRMED", "CONFIRMED", "PENDING_REVIEW"]);
  });

  it("rejects waiting items, never an approved one", async () => {
    const { service, item } = await setup();
    const [waiting, approved] = [await item(), await item("me", "CONFIRMED")];
    const result = await service.review("me", [waiting.id, approved.id], "reject");
    expect(result.map((i) => i.reviewStatus)).toEqual(["REJECTED", "CONFIRMED"]);
  });

  it("changes nothing when one item belongs to another family", async () => {
    const { prisma, service, item } = await setup();
    const [mine, theirs] = [await item(), await item("other")];
    await expect(service.review("me", [mine.id, theirs.id], "approve")).rejects.toThrow(NotFoundException);
    expect((await prisma.familyItem.findUnique({ where: { id: mine.id } }))?.reviewStatus).toBe("PENDING_REVIEW");
  });
});

describe("FamilyItemsService.create", () => {
  it("keeps what to bring and what the parent must do", async () => {
    const { service } = await setup();
    const created = await service.create("me", { itemType: "event", title: "Trip", requirements: ["Water bottle"], parentAction: "Sign the form" });
    expect(created).toMatchObject({ requirements: ["Water bottle"], parentAction: "Sign the form", reviewStatus: "CONFIRMED", uploadId: null });
  });
});
