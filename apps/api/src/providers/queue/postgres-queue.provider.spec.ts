import { fakeAppConfigService } from "../../config/test-config.helper";
import { FakePrismaService } from "../../database/test-prisma.helper";
import { PostgresQueueProvider } from "./postgres-queue.provider";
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

/// The production queue (cost-reduction cutover off Azure Service Bus) —
/// backed by FakePrismaService rather than a real Postgres, same as every
/// other Prisma-backed service's tests in this repo.
describe("PostgresQueueProvider", () => {
  let prisma: FakePrismaService;
  let provider: PostgresQueueProvider;

  beforeEach(() => {
    prisma = new FakePrismaService();
    // Document Engine brief §14: poison queue after 3 attempts, not the
    // old hardcoded 5 — this test now asserts against that real default.
    provider = new PostgresQueueProvider(prisma as never, fakeAppConfigService({ QUEUE_MAX_DELIVERY_COUNT: 3 }));
  });

  afterEach(() => {
    provider.onModuleDestroy();
  });

  it("delivers an enqueued message to a subscriber", async () => {
    const received: QueueMessage[] = [];
    provider.subscribe("document.scan.completed", async (message) => {
      received.push(message);
    });

    await provider.enqueue("document.scan.completed", { documentId: "doc-1" });

    await waitFor(() => received.length === 1);
    expect(received[0].body).toEqual({ documentId: "doc-1" });
    expect(received[0].id).toBeTruthy();
    expect(received[0].attemptCount).toBe(1);
  });

  it("delivers a message that was enqueued before any subscriber existed", async () => {
    await provider.enqueue("late.subscriber", { hello: "world" });

    const received: unknown[] = [];
    provider.subscribe("late.subscriber", async (message) => {
      received.push(message.body);
    });

    await waitFor(() => received.length === 1);
    expect(received[0]).toEqual({ hello: "world" });
  });

  it("deletes the message row once its handler succeeds (no redelivery)", async () => {
    let callCount = 0;
    provider.subscribe("once.only", async () => {
      callCount += 1;
    });

    await provider.enqueue("once.only", { x: 1 });
    await waitFor(() => callCount === 1);

    // Give a couple more poll ticks a chance to (wrongly) redeliver.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(callCount).toBe(1);
    expect(prisma.queueMessage._all()).toHaveLength(0);
  });

  it("retries a failing handler up to maxDeliveryCount, then dead-letters (status: FAILED)", async () => {
    let callCount = 0;
    provider.subscribe("always.fails", async () => {
      callCount += 1;
      throw new Error("boom");
    });

    await provider.enqueue("always.fails", { x: 1 });

    await waitFor(() => callCount === 3, 5000);
    // A couple more ticks shouldn't push it past 3 — it's dead-lettered.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(callCount).toBe(3);

    const rows = prisma.queueMessage._all();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("FAILED");
    expect(rows[0].attemptCount).toBe(3);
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

  it("honors delaySeconds — a delayed message isn't claimable before its availableAt", async () => {
    await provider.enqueue("delayed.queue", { x: 1 }, { delaySeconds: 1 });

    const tooEarly = await provider.claimNext("delayed.queue");
    expect(tooEarly).toBeNull();

    await new Promise((resolve) => setTimeout(resolve, 1100));
    const claimed = await provider.claimNext("delayed.queue");
    expect(claimed?.payload).toEqual({ x: 1 });
  });

  it("reclaims a message whose visibility timeout expired without being completed (crashed claimant)", async () => {
    const claimed = await provider.enqueue("stale.claim", { x: 1 }).then(() => provider.claimNext("stale.claim"));
    expect(claimed).not.toBeNull();

    // Simulate the visibility timeout already having expired.
    const row = prisma.queueMessage._all()[0];
    row.lockedUntil = new Date(Date.now() - 1000);

    const reclaimed = await provider.claimNext("stale.claim");
    expect(reclaimed?.id).toBe(claimed?.id);
    expect(reclaimed?.attemptCount).toBe(2);
  });

  it("returns null when two claimers race for the same row (only one wins)", async () => {
    await provider.enqueue("race.queue", { x: 1 });

    const [first, second] = await Promise.all([provider.claimNext("race.queue"), provider.claimNext("race.queue")]);
    const winners = [first, second].filter((claim) => claim !== null);
    expect(winners).toHaveLength(1);
  });

  it("ack/nack do not throw (the poll loop already handles the row, not a manual ack step)", async () => {
    await expect(provider.ack("some.queue", "msg-1")).resolves.toBeUndefined();
    await expect(provider.nack("some.queue", "msg-1", { retry: true })).resolves.toBeUndefined();
  });
});
