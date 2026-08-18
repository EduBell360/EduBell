import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { fakeAppConfigService } from "../../config/test-config.helper";
import { FileSystemQueueProvider } from "./filesystem-queue.provider";
import type { QueueMessage } from "./queue-provider.interface";

async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 3000, intervalMs = 25): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error("waitFor timed out");
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/// The dev queue used to prove a genuine cross-process Node <-> Python round
/// trip (Part 17) — unlike LocalInProcessQueueProvider, delivery here goes
/// through real files on disk, so these tests use a real temp directory
/// rather than mocking fs.
describe("FileSystemQueueProvider", () => {
  let root: string;
  let provider: FileSystemQueueProvider;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "edubell-queue-test-"));
    provider = new FileSystemQueueProvider(fakeAppConfigService({ LOCAL_QUEUE_ROOT: root }));
  });

  afterEach(async () => {
    provider.onModuleDestroy();
    await fs.rm(root, { recursive: true, force: true });
  });

  it("delivers an enqueued message to a subscriber via the filesystem", async () => {
    const received: QueueMessage[] = [];
    provider.subscribe("document.scan.requested", async (message) => {
      received.push(message);
    });

    await provider.enqueue("document.scan.requested", { documentId: "doc-1" });

    await waitFor(() => received.length === 1);
    expect(received[0].body).toEqual({ documentId: "doc-1" });
    expect(received[0].id).toBeTruthy();
    expect(received[0].attemptCount).toBe(1);
  });

  it("delivers a message that was enqueued before any subscriber existed (persisted, not just live-broadcast)", async () => {
    await provider.enqueue("late.subscriber", { hello: "world" });

    const received: unknown[] = [];
    provider.subscribe("late.subscriber", async (message) => {
      received.push(message.body);
    });

    await waitFor(() => received.length === 1);
    expect(received[0]).toEqual({ hello: "world" });
  });

  it("deletes the message file once its handler succeeds (no redelivery)", async () => {
    let callCount = 0;
    provider.subscribe("once.only", async () => {
      callCount += 1;
    });

    await provider.enqueue("once.only", { x: 1 });
    await waitFor(() => callCount === 1);

    // Give a couple more poll ticks a chance to (wrongly) redeliver.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(callCount).toBe(1);

    const remaining = await fs.readdir(path.join(root, "once.only"));
    expect(remaining.filter((name) => name.endsWith(".json"))).toHaveLength(0);
  });

  it("moves a message to .failed when its handler throws, instead of redelivering it forever", async () => {
    provider.subscribe("always.fails", async () => {
      throw new Error("boom");
    });

    await provider.enqueue("always.fails", { x: 1 });

    await waitFor(async () => {
      try {
        const failed = await fs.readdir(path.join(root, "always.fails", ".failed"));
        return failed.length === 1;
      } catch {
        return false;
      }
    });

    const pending = (await fs.readdir(path.join(root, "always.fails"))).filter((name) => name.endsWith(".json"));
    expect(pending).toHaveLength(0);
  });

  it("delivers to every subscriber of the same queue", async () => {
    const seenBy: string[] = [];
    provider.subscribe("topic.a", async () => {
      seenBy.push("first");
    });
    provider.subscribe("topic.a", async () => {
      seenBy.push("second");
    });

    await provider.enqueue("topic.a", {});

    await waitFor(() => seenBy.length === 2);
    expect(seenBy.sort()).toEqual(["first", "second"]);
  });

  it("ack/nack do not throw (the poll loop already handles the file, not a manual ack step)", async () => {
    await expect(provider.ack("some.queue", "msg-1")).resolves.toBeUndefined();
    await expect(provider.nack("some.queue", "msg-1", { retry: true })).resolves.toBeUndefined();
  });
});
