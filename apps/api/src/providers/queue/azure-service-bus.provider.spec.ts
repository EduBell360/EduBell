import { fakeAppConfigService } from "../../config/test-config.helper";
import { AzureServiceBusProvider } from "./azure-service-bus.provider";
import type { QueueMessage } from "./queue-provider.interface";

// Real @azure/service-bus needs a live namespace — everything below is a
// hand-rolled fake standing in for ServiceBusClient/Sender/Receiver, mirroring
// the shape the provider actually calls (sendMessages/scheduleMessages on a
// sender; subscribe/completeMessage/abandonMessage/close on a receiver).
const sentMessages: unknown[] = [];
const scheduledMessages: { message: unknown; date: Date }[] = [];
let processMessageCallback: ((message: FakeServiceBusMessage) => Promise<void>) | undefined;
let processErrorCallback: ((args: { error: Error }) => Promise<void>) | undefined;
const completedMessages: FakeServiceBusMessage[] = [];
const abandonedMessages: FakeServiceBusMessage[] = [];
let receiverCloseCalls = 0;
let clientCloseCalls = 0;

interface FakeServiceBusMessage {
  messageId: string;
  body: unknown;
  deliveryCount?: number;
  enqueuedTimeUtc?: Date;
}

jest.mock("@azure/service-bus", () => ({
  ServiceBusClient: jest.fn().mockImplementation(() => ({
    createSender: () => ({
      sendMessages: jest.fn(async (message: unknown) => {
        sentMessages.push(message);
      }),
      scheduleMessages: jest.fn(async (message: unknown, date: Date) => {
        scheduledMessages.push({ message, date });
      }),
      close: jest.fn(async () => undefined),
    }),
    createReceiver: () => ({
      subscribe: (handlers: {
        processMessage: (message: FakeServiceBusMessage) => Promise<void>;
        processError: (args: { error: Error }) => Promise<void>;
      }) => {
        processMessageCallback = handlers.processMessage;
        processErrorCallback = handlers.processError;
      },
      completeMessage: jest.fn(async (message: FakeServiceBusMessage) => {
        completedMessages.push(message);
      }),
      abandonMessage: jest.fn(async (message: FakeServiceBusMessage) => {
        abandonedMessages.push(message);
      }),
      close: jest.fn(async () => {
        receiverCloseCalls += 1;
      }),
    }),
    close: jest.fn(async () => {
      clientCloseCalls += 1;
    }),
  })),
}));

describe("AzureServiceBusProvider", () => {
  beforeEach(() => {
    sentMessages.length = 0;
    scheduledMessages.length = 0;
    completedMessages.length = 0;
    abandonedMessages.length = 0;
    processMessageCallback = undefined;
    processErrorCallback = undefined;
    receiverCloseCalls = 0;
    clientCloseCalls = 0;
  });

  function buildProvider(): AzureServiceBusProvider {
    return new AzureServiceBusProvider(fakeAppConfigService({ AZURE_SERVICE_BUS_CONNECTION_STRING: "Endpoint=sb://fake" }));
  }

  it("throws a readable error when the connection string is missing", async () => {
    const provider = new AzureServiceBusProvider(fakeAppConfigService({}));
    await expect(provider.enqueue("q", { a: 1 })).rejects.toThrow("AZURE_SERVICE_BUS_CONNECTION_STRING is not set");
  });

  it("sends a message via sendMessages when no delay is given, as a Buffer of the JSON payload", async () => {
    const provider = buildProvider();
    await provider.enqueue("document.scan.requested", { documentId: "doc-1" });

    expect(sentMessages).toHaveLength(1);
    // Buffer, not a plain string — @azure/service-bus double-JSON-encodes a
    // string body instead of sending it as raw Data bytes (confirmed live
    // against a real namespace: the Python worker received
    // '"{\\"documentId\\":...}"', not '{"documentId":...}"', and
    // json.loads() on that returns a str, not a dict). Buffer.from() forces
    // the SDK to send raw Data bytes instead.
    const sentBody = (sentMessages[0] as FakeServiceBusMessage).body;
    expect(Buffer.isBuffer(sentBody)).toBe(true);
    expect((sentBody as Buffer).toString("utf-8")).toBe(JSON.stringify({ documentId: "doc-1" }));
    expect(scheduledMessages).toHaveLength(0);
  });

  it("schedules a message via scheduleMessages when delaySeconds is given, as a Buffer of the JSON payload", async () => {
    const provider = buildProvider();
    await provider.enqueue("document.scan.requested", { documentId: "doc-1" }, { delaySeconds: 30 });

    expect(scheduledMessages).toHaveLength(1);
    const scheduledBody = (scheduledMessages[0]?.message as FakeServiceBusMessage).body;
    expect(Buffer.isBuffer(scheduledBody)).toBe(true);
    expect((scheduledBody as Buffer).toString("utf-8")).toBe(JSON.stringify({ documentId: "doc-1" }));
    expect(sentMessages).toHaveLength(0);
  });

  it("forwards deduplicationKey as the Service Bus messageId", async () => {
    const provider = buildProvider();
    await provider.enqueue("document.scan.requested", { documentId: "doc-1" }, { deduplicationKey: "dedupe-1" });

    expect(sentMessages[0]).toMatchObject({ messageId: "dedupe-1" });
  });

  it("completes the message when the handler resolves", async () => {
    const provider = buildProvider();
    const received: QueueMessage[] = [];
    provider.subscribe("document.scan.completed", async (message) => {
      received.push(message);
    });

    const sbMessage: FakeServiceBusMessage = {
      messageId: "msg-1",
      body: JSON.stringify({ documentId: "doc-1" }),
      deliveryCount: 1,
    };
    await processMessageCallback?.(sbMessage);

    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ id: "msg-1", body: { documentId: "doc-1" }, attemptCount: 1 });
    expect(completedMessages).toEqual([sbMessage]);
    expect(abandonedMessages).toHaveLength(0);
  });

  it("handles an already-parsed object body without re-JSON-parsing it", async () => {
    // The real-world shape for anything the Python worker publishes:
    // @azure/service-bus auto-deserializes JSON-looking Data content on
    // receive, so `body` is already an object here, not a string — a bug
    // confirmed live in staging (every document.scan.completed message
    // silently dead-lettered because JSON.parse() was called on it
    // unconditionally, coercing the object to "[object Object]" first).
    const provider = buildProvider();
    const received: QueueMessage[] = [];
    provider.subscribe("document.scan.completed", async (message) => {
      received.push(message);
    });

    const sbMessage: FakeServiceBusMessage = {
      messageId: "msg-1b",
      body: { documentId: "doc-1", scanResult: "CLEAN" },
      deliveryCount: 1,
    };
    await processMessageCallback?.(sbMessage);

    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ id: "msg-1b", body: { documentId: "doc-1", scanResult: "CLEAN" } });
    expect(completedMessages).toEqual([sbMessage]);
  });

  it("abandons the message (letting Service Bus's own maxDeliveryCount drive retry/dead-letter) when the handler throws", async () => {
    const provider = buildProvider();
    provider.subscribe("document.scan.completed", async () => {
      throw new Error("boom");
    });

    const sbMessage: FakeServiceBusMessage = { messageId: "msg-2", body: "{}", deliveryCount: 2 };
    await processMessageCallback?.(sbMessage);

    expect(abandonedMessages).toEqual([sbMessage]);
    expect(completedMessages).toHaveLength(0);
  });

  it("logs a receiver error via processError without throwing", async () => {
    const provider = buildProvider();
    provider.subscribe("document.scan.completed", async () => undefined);

    await expect(processErrorCallback?.({ error: new Error("connection dropped") })).resolves.toBeUndefined();
  });

  it("does not start a second receiver for a queue that's already subscribed", async () => {
    const provider = buildProvider();
    provider.subscribe("document.scan.completed", async () => undefined);
    const firstCallback = processMessageCallback;

    provider.subscribe("document.scan.completed", async () => undefined);

    // Still the same callback reference — a second createReceiver()/subscribe()
    // never happened for this queue.
    expect(processMessageCallback).toBe(firstCallback);
  });

  it("closes every open receiver and the client on module destroy", async () => {
    const provider = buildProvider();
    provider.subscribe("document.scan.completed", async () => undefined);
    provider.subscribe("document.process.completed", async () => undefined);

    await provider.onModuleDestroy();

    expect(receiverCloseCalls).toBe(2);
    expect(clientCloseCalls).toBe(1);
  });

  it("ack/nack are no-ops that resolve (real completion happens inside subscribe's own callback)", async () => {
    const provider = buildProvider();
    await expect(provider.ack("q", "msg-1")).resolves.toBeUndefined();
    await expect(provider.nack("q", "msg-1", { retry: true })).resolves.toBeUndefined();
  });
});
