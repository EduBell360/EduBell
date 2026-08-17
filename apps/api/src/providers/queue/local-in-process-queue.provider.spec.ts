import { LocalInProcessQueueProvider } from "./local-in-process-queue.provider";
import type { QueueMessage } from "./queue-provider.interface";

describe("LocalInProcessQueueProvider", () => {
  let provider: LocalInProcessQueueProvider;

  beforeEach(() => {
    provider = new LocalInProcessQueueProvider();
  });

  it("delivers an enqueued message to a subscriber asynchronously (never blocks the caller)", async () => {
    const received: QueueMessage<{ documentId: string }>[] = [];
    let delivered: () => void;
    const deliveredPromise = new Promise<void>((resolve) => (delivered = resolve));

    provider.subscribe<{ documentId: string }>("document.scan.requested", async (message) => {
      received.push(message);
      delivered();
    });

    const enqueueReturned = provider.enqueue("document.scan.requested", { documentId: "doc-1" });
    // enqueue() must resolve without waiting for the handler to run — this
    // is what keeps an HTTP request from blocking on processing (spec §23).
    await expect(enqueueReturned).resolves.toBeUndefined();

    await deliveredPromise;
    expect(received).toHaveLength(1);
    expect(received[0].body).toEqual({ documentId: "doc-1" });
    expect(received[0].id).toBeTruthy();
    expect(received[0].attemptCount).toBe(1);
  });

  it("delivers to every subscriber of the same queue", async () => {
    const seenBy: string[] = [];
    provider.subscribe("topic.a", async () => {
      seenBy.push("first");
    });
    provider.subscribe("topic.a", async () => {
      seenBy.push("second");
    });

    provider.enqueue("topic.a", {});
    await new Promise((resolve) => setImmediate(resolve));

    expect(seenBy.sort()).toEqual(["first", "second"]);
  });

  it("does not throw when a message is enqueued with no subscriber (just drops it)", async () => {
    await expect(provider.enqueue("nobody.listening", { x: 1 })).resolves.toBeUndefined();
  });

  it("respects delaySeconds by not delivering immediately", async () => {
    const received: unknown[] = [];
    provider.subscribe("delayed.topic", async (message) => {
      received.push(message);
    });

    provider.enqueue("delayed.topic", { late: true }, { delaySeconds: 0.05 });

    // Immediately after enqueue, nothing has arrived yet.
    expect(received).toHaveLength(0);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(received).toHaveLength(1);
  });

  it("ack/nack do not throw (dev queue has no real broker acknowledgement)", async () => {
    await expect(provider.ack("some.queue", "msg-1")).resolves.toBeUndefined();
    await expect(provider.nack("some.queue", "msg-1", { retry: true })).resolves.toBeUndefined();
  });
});
