import { NotFoundException } from "@nestjs/common";
import { FakePrismaService } from "../database/test-prisma.helper";
import { FamilyItemsService } from "./family-items.service";

async function setup() {
  const prisma = new FakePrismaService();
  const service = new FamilyItemsService(prisma as never, {} as never);
  const child = await prisma.child.create({ data: { accountId: "me", deletedAt: null } as never });
  const item = (accountId = "me") =>
    prisma.familyItem.create({ data: { accountId, childId: null, canonicalItemId: null, reviewStatus: "PENDING_REVIEW", deletedAt: null } as never });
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
