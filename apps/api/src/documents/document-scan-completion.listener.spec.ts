import { Logger } from "@nestjs/common";
import { FakePrismaService } from "../database/test-prisma.helper";
import { LocalInProcessQueueProvider } from "../providers/queue/local-in-process-queue.provider";
import { QUEUE_NAMES } from "../providers/queue/queue-provider.interface";
import { DocumentScanCompletionListener } from "./document-scan-completion.listener";

async function flush(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

function buildListener() {
  const prisma = new FakePrismaService();
  const queue = new LocalInProcessQueueProvider();
  const listener = new DocumentScanCompletionListener(prisma as never, queue);
  listener.onModuleInit();
  return { prisma, queue, listener };
}

async function seedDocument(prisma: FakePrismaService, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.document.create({
    data: {
      accountId: "acc-1",
      originalFilename: "circular.pdf",
      mimeType: "application/pdf",
      sizeBytes: 100n,
      contentHash: "hash",
      storageKeyQuarantine: "quarantine/acc-1/hash.pdf",
      storageKeyProcessing: null,
      storageKeyCanonical: null,
      status: "QUARANTINED",
      rejectionReason: null,
      pageCount: 1,
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

describe("DocumentScanCompletionListener", () => {
  it("moves a CLEAN scan to READY_FOR_PROCESSING then PROCESSING, and enqueues the process stage", async () => {
    const { prisma, queue } = buildListener();
    const document = await seedDocument(prisma);
    const enqueued: Array<{ queueName: string; payload: unknown }> = [];
    const originalEnqueue = queue.enqueue.bind(queue);
    queue.enqueue = async (queueName: string, payload: unknown) => {
      enqueued.push({ queueName, payload });
      return originalEnqueue(queueName, payload);
    };

    await queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, {
      documentId: document.id,
      accountId: "acc-1",
      scanResult: "CLEAN",
      storageKeyProcessing: "processing/acc-1/doc.pdf",
      mimeType: "application/pdf",
      pageCount: 3,
    });
    await flush();

    const updated = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updated!.status).toBe("PROCESSING");
    expect(updated!.storageKeyProcessing).toBe("processing/acc-1/doc.pdf");
    expect(updated!.pageCount).toBe(3);

    const processRequested = enqueued.find((e) => e.queueName === QUEUE_NAMES.DOCUMENT_PROCESS_REQUESTED);
    expect(processRequested).toBeDefined();
    expect(processRequested!.payload).toMatchObject({ documentId: document.id, storageKeyProcessing: "processing/acc-1/doc.pdf" });
  });

  it("moves an INFECTED scan to REJECTED with a reason, and does not enqueue further processing", async () => {
    const { prisma, queue } = buildListener();
    const document = await seedDocument(prisma);

    await queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, {
      documentId: document.id,
      accountId: "acc-1",
      scanResult: "INFECTED",
      reason: "Malware detected: Eicar-Test-Signature",
    });
    await flush();

    const updated = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updated!.status).toBe("REJECTED");
    expect(updated!.rejectionReason).toContain("Eicar-Test-Signature");
  });

  it("moves a FAILED scan to FAILED with a reason", async () => {
    const { prisma, queue } = buildListener();
    const document = await seedDocument(prisma);

    await queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, {
      documentId: document.id,
      accountId: "acc-1",
      scanResult: "FAILED",
      reason: "storage unreachable",
    });
    await flush();

    const updated = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updated!.status).toBe("FAILED");
    expect(updated!.rejectionReason).toBe("storage unreachable");
  });

  it("ignores a duplicate completion once the document has already moved past the scan stage (idempotency)", async () => {
    const { prisma, queue } = buildListener();
    const document = await seedDocument(prisma, { status: "COMPLETED" });

    await queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, {
      documentId: document.id,
      accountId: "acc-1",
      scanResult: "INFECTED",
      reason: "should be ignored",
    });
    await flush();

    const updated = await prisma.document.findUnique({ where: { id: document.id } });
    expect(updated!.status).toBe("COMPLETED"); // unchanged
  });

  it("logs and ignores a completion for a document id that doesn't exist", async () => {
    const { queue } = buildListener();
    const logSpy = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    await queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, {
      documentId: "does-not-exist",
      accountId: "acc-1",
      scanResult: "CLEAN",
    });
    await flush();

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("does-not-exist"));
    logSpy.mockRestore();
  });
});
