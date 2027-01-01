import { NotFoundException } from "@nestjs/common";
import { FakePrismaService } from "../database/test-prisma.helper";
import { UploadsService } from "./uploads.service";

describe("UploadsService.requestUpload with a picked child", () => {
  const dto = { contentHash: "h", originalFilename: "a.pdf", mimeType: "application/pdf", sizeBytes: 1 };

  async function setup() {
    const prisma = new FakePrismaService();
    const config = { get: () => 1000 };
    const service = new UploadsService(prisma as never, config as never, {} as never, {} as never, {} as never, {} as never);
    const child = await prisma.child.create({ data: { accountId: "me", deletedAt: null } as never });
    const upload = await prisma.upload.create({ data: { accountId: "me", contentHash: "h", groupId: "g", deletedAt: null } as never });
    const item = (reviewStatus: string) =>
      prisma.familyItem.create({ data: { accountId: "me", uploadId: upload.id, childId: null, reviewStatus, deletedAt: null } as never });
    return { prisma, service, child, item };
  }

  it("applies the pick to a re-sent file's waiting items, not to confirmed or questioned ones", async () => {
    const { prisma, service, child, item } = await setup();
    const [waiting, confirmed, questioned] = [await item("PENDING_REVIEW"), await item("CONFIRMED"), await item("PENDING_REVIEW")];
    await prisma.reviewQuestion.create({ data: { familyItemId: questioned.id, questionType: "CHILD", status: "OPEN" } as never });

    const result = await service.requestUpload("me", { ...dto, childIdHint: child.id } as never);

    expect(result.alreadyUploaded).toBe(true);
    const childOf = async (id: string) => (await prisma.familyItem.findUnique({ where: { id } }))?.childId;
    expect(await childOf(waiting.id)).toBe(child.id);
    expect(await childOf(confirmed.id)).toBeNull();
    expect(await childOf(questioned.id)).toBeNull();
  });

  it("rejects a child from another family", async () => {
    const { prisma, service } = await setup();
    const stranger = await prisma.child.create({ data: { accountId: "other", deletedAt: null } as never });
    await expect(service.requestUpload("me", { ...dto, childIdHint: stranger.id } as never)).rejects.toThrow(NotFoundException);
  });
});
