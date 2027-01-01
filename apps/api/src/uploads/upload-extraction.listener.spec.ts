import { fakeAppConfigService } from "../config/test-config.helper";
import { FakePrismaService } from "../database/test-prisma.helper";
import { EXTRACTION_PROMPT_VERSION } from "../providers/ai/prompts/extraction-prompt";
import { UploadExtractionListener } from "./upload-extraction.listener";

describe("UploadExtractionListener", () => {
  it("reuses the second reading of a document, not the first", async () => {
    const prisma = new FakePrismaService();
    const upload = await prisma.upload.create({ data: { accountId: "me", contentHash: "h", groupId: "g", status: "PROCESSING", childIdHint: null, deletedAt: null } as never });
    const reading = (title: string) => ({
      is_academic: true,
      possibly_cut_off: false,
      items: [{ item_type: "holiday", category: "HOLIDAY", title, title_en: null, audience: { school_section_label: null, grades: [], sections: [] }, date_start: null, date_end: null, time: null, requirements: [], parent_action: null, details: null, source_quote: "q", confidence: 0.95 }],
    });
    const run = (model: string, escalated: boolean, title: string) =>
      prisma.extractionRun.create({ data: { contentHash: "h", promptVersion: EXTRACTION_PROMPT_VERSION, model, escalated, resultJson: reading(title) } as never });
    await run("second", true, "Right");
    await run("first", false, "Wrong");

    const extract = jest.fn();
    let deliver: (message: { body: unknown }) => Promise<void> = async () => {};
    const queue = { subscribe: (_name: string, handler: typeof deliver) => (deliver = handler) };
    new UploadExtractionListener(
      prisma as never,
      fakeAppConfigService({ CLAUDE_MODEL: "first", CLAUDE_ESCALATION_MODEL: "second", DUPLICATE_TITLE_SIMILARITY_MIN: 0.8 }),
      { extract } as never,
      {} as never,
      queue as never,
      { notifyDocumentReadyForReview: jest.fn() } as never,
      {} as never,
      { hasActiveConsent: async () => true } as never,
    ).onModuleInit();
    await deliver({ body: { uploadId: upload.id, accountId: "me" } });

    expect(extract).not.toHaveBeenCalled();
    expect((await prisma.familyItem.findMany({ where: { uploadId: upload.id } })).map((i) => i.title)).toEqual(["Right"]);
  });
});
