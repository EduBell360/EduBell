import { Logger } from "@nestjs/common";
import { LocalInProcessQueueProvider } from "../providers/queue/local-in-process-queue.provider";
import { QUEUE_NAMES } from "../providers/queue/queue-provider.interface";
import { DocumentScanCompletionListener } from "./document-scan-completion.listener";

describe("DocumentScanCompletionListener", () => {
  it("logs receipt of a document.scan.completed message (Part 17 round-trip proof)", async () => {
    const queue = new LocalInProcessQueueProvider();
    const listener = new DocumentScanCompletionListener(queue);
    const logSpy = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);

    listener.onModuleInit();
    await queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, { documentId: "doc-1", scanResult: "not_yet_implemented" });

    // LocalInProcessQueueProvider delivers via setImmediate — flush it.
    await new Promise((resolve) => setImmediate(resolve));

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("doc-1"));
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("not_yet_implemented"));

    logSpy.mockRestore();
  });
});
