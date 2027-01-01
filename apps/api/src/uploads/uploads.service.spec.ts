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

describe("UploadsService and documents whose events are gone", () => {
  const dto = { contentHash: "h", originalFilename: "a.pdf", mimeType: "application/pdf", sizeBytes: 1 };

  async function setup(status = "REVIEW_REQUIRED") {
    const prisma = new FakePrismaService();
    const storage = { delete: jest.fn().mockResolvedValue(undefined), getSignedUrl: async () => "url" };
    const queue = { enqueue: jest.fn() };
    const service = new UploadsService(prisma as never, { get: () => 1000 } as never, {} as never, {} as never, storage as never, queue as never);
    const upload = await prisma.upload.create({
      data: { accountId: "me", contentHash: "h", groupId: "g", status, storageKeyProcessing: "blob", createdAt: new Date(), deletedAt: null } as never,
    });
    const item = (reviewStatus: string, deletedAt: Date | null = null) =>
      prisma.familyItem.create({ data: { accountId: "me", uploadId: upload.id, reviewStatus, deletedAt } as never });
    const deleted = async (id: string) => Boolean((await prisma.familyItem.findUnique({ where: { id } }))?.deletedAt);
    return { prisma, service, storage, queue, upload, item, deleted };
  }

  it("reads a file again once every event from it was deleted", async () => {
    const { prisma, service, storage, upload, item } = await setup();
    await item("CONFIRMED", new Date());

    const result = await service.requestUpload("me", dto as never);

    expect(result.alreadyUploaded).toBe(false);
    expect(result.uploadId).not.toBe(upload.id);
    expect(storage.delete).toHaveBeenCalledWith("blob");
    // The database's unique (accountId, contentHash) covers deleted rows.
    expect((await prisma.upload.findUnique({ where: { id: upload.id } }))?.contentHash).not.toBe("h");
    expect((await service.findAllForAccount("me")).map((u) => u.id)).toEqual([result.uploadId]);
  });

  it("still reuses a file that has events left, or is still being read", async () => {
    const withEvents = await setup();
    await withEvents.item("CONFIRMED");
    await withEvents.item("CONFIRMED", new Date());
    expect((await withEvents.service.requestUpload("me", dto as never)).uploadId).toBe(withEvents.upload.id);

    const reading = await setup("PROCESSING");
    expect((await reading.service.requestUpload("me", dto as never)).uploadId).toBe(reading.upload.id);
  });

  it("removes a document and its unapproved events, and keeps approved ones", async () => {
    const { service, upload, item, deleted } = await setup();
    const [approved, waiting, rejected] = [await item("CONFIRMED"), await item("PENDING_REVIEW"), await item("REJECTED")];

    await service.remove("me", upload.id);

    expect(await service.findAllForAccount("me")).toEqual([]);
    expect([await deleted(approved.id), await deleted(waiting.id), await deleted(rejected.id)]).toEqual([false, true, true]);
    expect((await service.requestUpload("me", dto as never)).alreadyUploaded).toBe(false);
  });

  it("does not remove another family's document", async () => {
    const { service, upload } = await setup();
    await expect(service.remove("other", upload.id)).rejects.toThrow(NotFoundException);
  });
});
