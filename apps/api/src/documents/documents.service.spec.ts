import { NotFoundException } from "@nestjs/common";
import { PDFDocument } from "pdf-lib";
import { FakePrismaService } from "../database/test-prisma.helper";
import { fakeAppConfigService } from "../config/test-config.helper";
import { QUEUE_NAMES } from "../providers/queue/queue-provider.interface";
import type { StorageProvider } from "../providers/storage/storage-provider.interface";
import type { QueueProvider } from "../providers/queue/queue-provider.interface";
import { DocumentValidationService } from "./document-validation.service";
import { DocumentsService } from "./documents.service";

const ACCOUNT_A = "aaaaaaaa-0000-0000-0000-000000000001";
const ACCOUNT_B = "bbbbbbbb-0000-0000-0000-000000000002";

async function buildPdf(pageCount = 1): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) doc.addPage();
  return Buffer.from(await doc.save());
}

function buildService() {
  const prisma = new FakePrismaService();
  const validation = new DocumentValidationService(
    fakeAppConfigService({
      UPLOAD_MAX_FILE_SIZE_BYTES: 15_728_640,
      UPLOAD_MAX_PDF_PAGES: 30,
      UPLOAD_MAX_IMAGE_DIMENSION_PX: 8000,
      UPLOAD_ALLOWED_MIME_TYPES: "application/pdf,image/jpeg,image/png,image/heic,image/heif,image/webp",
    } as never),
  );
  const uploads: Array<{ key: string; contentType: string }> = [];
  const storage: StorageProvider = {
    upload: async (params) => {
      uploads.push({ key: params.key, contentType: params.contentType });
      return { key: params.key };
    },
    getSignedUrl: async () => "unused",
    copy: async () => undefined,
    delete: async () => undefined,
    exists: async () => false,
    getObject: async () => Buffer.alloc(0),
  };
  const enqueued: Array<{ queueName: string; payload: unknown }> = [];
  const queue: QueueProvider = {
    enqueue: async (queueName, payload) => {
      enqueued.push({ queueName, payload });
    },
    subscribe: () => undefined,
    ack: async () => undefined,
    nack: async () => undefined,
  };
  const service = new DocumentsService(prisma as never, validation, storage, queue);
  return { service, prisma, uploads, enqueued };
}

describe("DocumentsService", () => {
  it("upload() validates, writes to quarantine storage, enqueues a scan, and moves to SCANNING", async () => {
    const { service, prisma, uploads, enqueued } = buildService();
    const buffer = await buildPdf(2);

    const result = await service.upload(ACCOUNT_A, { buffer, originalname: "circular.pdf" });

    // QUARANTINED is the row's initial state (asserted via prisma below);
    // the response reflects SCANNING, set right after the enqueue succeeds
    // (Part 18) — see documents.service.ts's comment on why.
    expect(result.status).toBe("SCANNING");
    expect(uploads).toHaveLength(1);
    expect(uploads[0].key).toMatch(/^quarantine\//);
    expect(uploads[0].contentType).toBe("application/pdf");

    const [stored] = prisma.document._all();
    expect(stored.accountId).toBe(ACCOUNT_A);
    expect(stored.pageCount).toBe(2);
    expect(stored.status).toBe("SCANNING");

    expect(enqueued).toHaveLength(1);
    expect(enqueued[0].queueName).toBe(QUEUE_NAMES.DOCUMENT_SCAN_REQUESTED);
    expect((enqueued[0].payload as { documentId: string }).documentId).toBe(result.id);
    expect((enqueued[0].payload as { mimeType: string }).mimeType).toBe("application/pdf");
  });

  it("upload() rejects an invalid file before ever touching storage or the database", async () => {
    const { service, prisma, uploads, enqueued } = buildService();
    const buffer = Buffer.from("not a real document");

    await expect(service.upload(ACCOUNT_A, { buffer, originalname: "fake.pdf" })).rejects.toThrow();

    expect(uploads).toHaveLength(0);
    expect(prisma.document._all()).toHaveLength(0);
    expect(enqueued).toHaveLength(0);
  });

  it("upload() is idempotent for the same account re-uploading identical bytes", async () => {
    const { service, uploads, prisma } = buildService();
    const buffer = await buildPdf(1);

    const first = await service.upload(ACCOUNT_A, { buffer, originalname: "circular.pdf" });
    const second = await service.upload(ACCOUNT_A, { buffer, originalname: "circular-again.pdf" });

    expect(second.id).toBe(first.id);
    expect(uploads).toHaveLength(1); // storage written only once
    expect(prisma.document._all()).toHaveLength(1);
  });

  it("upload() does not dedupe across different accounts, even with identical bytes", async () => {
    const { service, uploads } = buildService();
    const buffer = await buildPdf(1);

    const first = await service.upload(ACCOUNT_A, { buffer, originalname: "circular.pdf" });
    const second = await service.upload(ACCOUNT_B, { buffer, originalname: "circular.pdf" });

    expect(second.id).not.toBe(first.id);
    expect(uploads).toHaveLength(2);
  });

  it("findAllForAccount only returns the caller's own documents", async () => {
    const { service } = buildService();
    await service.upload(ACCOUNT_A, { buffer: await buildPdf(1), originalname: "a.pdf" });
    await service.upload(ACCOUNT_B, { buffer: await buildPdf(1), originalname: "b.pdf" });

    const result = await service.findAllForAccount(ACCOUNT_A);
    expect(result).toHaveLength(1);
    expect(result[0].originalFilename).toBe("a.pdf");
  });

  it("findAllForAccount reports pendingReviewCount/activeEventsCount per document (async Inbox feature)", async () => {
    const { service, prisma } = buildService();
    // Different page counts so the two uploads don't collide via
    // upload()'s own content-hash dedup (buildPdf(1) called twice would
    // otherwise produce byte-identical PDFs and resolve to one document).
    const docA = await service.upload(ACCOUNT_A, { buffer: await buildPdf(1), originalname: "a.pdf" });
    const docB = await service.upload(ACCOUNT_A, { buffer: await buildPdf(2), originalname: "b.pdf" });
    const child = await prisma.child.create({
      data: { accountId: ACCOUNT_A, firstName: "Amit", lastName: null, dateOfBirth: null, grade: null, schoolId: null, schoolName: null, status: "ACTIVE", deletedAt: null },
    });
    async function seedEvent(sourceDocumentId: string, status: string) {
      await prisma.event.create({
        data: {
          accountId: ACCOUNT_A,
          childId: child.id,
          title: "Exam",
          eventType: "EXAM",
          startDateTime: null,
          endDateTime: null,
          deadline: null,
          description: null,
          location: null,
          sourceDocumentId,
          sourcePageNumber: null,
          extractionConfidence: null,
          confidenceOutcome: null,
          confidenceReasons: null,
          createdBy: "SYSTEM",
          inputSource: "DOCUMENT_UPLOAD",
          origin: "UNKNOWN",
          processingMethod: "HYBRID",
          updatedBy: "SYSTEM",
          status,
          deletedAt: null,
        },
      });
    }
    // docA: 2 pending, 1 active. docB: 1 active, plus one deleted (excluded).
    await seedEvent(docA.id, "PENDING_REVIEW");
    await seedEvent(docA.id, "PENDING_REVIEW");
    await seedEvent(docA.id, "ACTIVE");
    await seedEvent(docB.id, "ACTIVE");
    const deleted = await prisma.event.create({
      data: {
        accountId: ACCOUNT_A,
        childId: child.id,
        title: "Removed",
        eventType: "EXAM",
        startDateTime: null,
        endDateTime: null,
        deadline: null,
        description: null,
        location: null,
        sourceDocumentId: docB.id,
        sourcePageNumber: null,
        extractionConfidence: null,
        confidenceOutcome: null,
        confidenceReasons: null,
        createdBy: "SYSTEM",
        inputSource: "DOCUMENT_UPLOAD",
        origin: "UNKNOWN",
        processingMethod: "HYBRID",
        updatedBy: "PARENT",
        status: "DELETED",
        deletedAt: new Date(),
      },
    });
    void deleted;

    const result = await service.findAllForAccount(ACCOUNT_A);

    const resultA = result.find((d) => d.id === docA.id)!;
    const resultB = result.find((d) => d.id === docB.id)!;
    expect(resultA).toMatchObject({ pendingReviewCount: 2, activeEventsCount: 1 });
    expect(resultB).toMatchObject({ pendingReviewCount: 0, activeEventsCount: 1 });
  });

  it("findOneForAccount throws NotFoundException for a document belonging to another account", async () => {
    const { service } = buildService();
    const doc = await service.upload(ACCOUNT_B, { buffer: await buildPdf(1), originalname: "not-yours.pdf" });

    await expect(service.findOneForAccount(ACCOUNT_A, doc.id)).rejects.toThrow(NotFoundException);
  });

  describe("reprocess()", () => {
    // Re-uploading the identical bytes just returns the already-terminal
    // document via upload()'s own dedup (confirmed as a real point of
    // confusion testing against a real document) — reprocess() is the
    // actual way to force a fresh run against the same storage object.
    it("re-enqueues a scan for the same storage key without re-validating or re-uploading", async () => {
      const { service, prisma, uploads, enqueued } = buildService();
      const doc = await service.upload(ACCOUNT_A, { buffer: await buildPdf(1), originalname: "circular.pdf" });
      await prisma.document.update({ where: { id: doc.id }, data: { status: "COMPLETED" } });
      enqueued.length = 0; // clear the upload's own enqueue call

      const result = await service.reprocess(ACCOUNT_A, doc.id);

      expect(result.status).toBe("SCANNING");
      expect(uploads).toHaveLength(1); // no second storage write
      expect(enqueued).toHaveLength(1);
      expect(enqueued[0].queueName).toBe(QUEUE_NAMES.DOCUMENT_SCAN_REQUESTED);
      expect((enqueued[0].payload as { documentId: string }).documentId).toBe(doc.id);
    });

    it("clears a prior rejectionReason", async () => {
      const { service, prisma } = buildService();
      const doc = await service.upload(ACCOUNT_A, { buffer: await buildPdf(1), originalname: "circular.pdf" });
      await prisma.document.update({ where: { id: doc.id }, data: { status: "REVIEW_REQUIRED", rejectionReason: "couldn't extract anything" } });

      const result = await service.reprocess(ACCOUNT_A, doc.id);

      expect(result.rejectionReason).toBeNull();
    });

    it("rejects reprocessing a document that's still in-flight", async () => {
      const { service, prisma } = buildService();
      const doc = await service.upload(ACCOUNT_A, { buffer: await buildPdf(1), originalname: "circular.pdf" });
      await prisma.document.update({ where: { id: doc.id }, data: { status: "PROCESSING" } });

      await expect(service.reprocess(ACCOUNT_A, doc.id)).rejects.toThrow(/still being processed/);
    });

    it("throws NotFoundException for a document belonging to another account", async () => {
      const { service } = buildService();
      const doc = await service.upload(ACCOUNT_B, { buffer: await buildPdf(1), originalname: "not-yours.pdf" });

      await expect(service.reprocess(ACCOUNT_A, doc.id)).rejects.toThrow(NotFoundException);
    });

    it("re-enqueues DOCUMENT_PROCESS_REQUESTED (not a scan) for a pasted-text document", async () => {
      const { service, prisma, uploads, enqueued } = buildService();
      const doc = await service.uploadText(ACCOUNT_A, "Sports Day is on 12th March, report by 8am.");
      await prisma.document.update({ where: { id: doc.id }, data: { status: "REVIEW_REQUIRED", rejectionReason: "nothing extracted" } });
      enqueued.length = 0;

      const result = await service.reprocess(ACCOUNT_A, doc.id);

      expect(result.status).toBe("PROCESSING");
      expect(result.rejectionReason).toBeNull();
      expect(uploads).toHaveLength(0); // no file ever existed to write/re-write
      expect(enqueued).toHaveLength(1);
      expect(enqueued[0].queueName).toBe(QUEUE_NAMES.DOCUMENT_PROCESS_REQUESTED);
      expect((enqueued[0].payload as { rawText: string }).rawText).toBe("Sports Day is on 12th March, report by 8am.");
    });
  });

  describe("uploadText()", () => {
    it("creates a document straight at PROCESSING and enqueues DOCUMENT_PROCESS_REQUESTED, skipping the scan stage", async () => {
      const { service, prisma, uploads, enqueued } = buildService();
      await prisma.child.create({ data: { accountId: ACCOUNT_A, firstName: "Vihaan", grade: "3" } as never });

      const result = await service.uploadText(ACCOUNT_A, "Maths exam on 12th March for Grade 3, 9am.");

      expect(result.status).toBe("PROCESSING");
      expect(uploads).toHaveLength(0); // no storage write — there's no file

      const [stored] = prisma.document._all();
      expect(stored.accountId).toBe(ACCOUNT_A);
      expect(stored.mimeType).toBe("text/plain");
      expect(stored.rawText).toBe("Maths exam on 12th March for Grade 3, 9am.");
      expect(stored.storageKeyQuarantine).toBeNull();

      expect(enqueued).toHaveLength(1);
      expect(enqueued[0].queueName).toBe(QUEUE_NAMES.DOCUMENT_PROCESS_REQUESTED);
      const payload = enqueued[0].payload as { documentId: string; rawText: string; children: Array<{ firstName: string; grade: string }> };
      expect(payload.documentId).toBe(result.id);
      expect(payload.rawText).toBe("Maths exam on 12th March for Grade 3, 9am.");
      expect(payload.children).toEqual([{ firstName: "Vihaan", grade: "3" }]);
    });

    it("is idempotent for the same account pasting identical text", async () => {
      const { service, prisma, enqueued } = buildService();
      const first = await service.uploadText(ACCOUNT_A, "Identical pasted text for dedup test.");
      enqueued.length = 0;

      const second = await service.uploadText(ACCOUNT_A, "Identical pasted text for dedup test.");

      expect(second.id).toBe(first.id);
      expect(prisma.document._all()).toHaveLength(1);
      expect(enqueued).toHaveLength(0); // no new work done
    });

    it("does not dedupe across different accounts, even with identical text", async () => {
      const { service } = buildService();
      const first = await service.uploadText(ACCOUNT_A, "Same text, different accounts.");
      const second = await service.uploadText(ACCOUNT_B, "Same text, different accounts.");

      expect(second.id).not.toBe(first.id);
    });

    it("truncates a long paste into the originalFilename shown on the status screen", async () => {
      const { service } = buildService();
      const longText = "A".repeat(100);

      const result = await service.uploadText(ACCOUNT_A, longText);

      expect(result.originalFilename.length).toBeLessThan(longText.length);
      expect(result.originalFilename.endsWith("…")).toBe(true);
    });
  });
});
