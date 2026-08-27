import { FakePrismaService } from "../../database/test-prisma.helper";
import { AdminNotificationsService } from "./admin-notifications.service";

const ACCOUNT_A = "aaaaaaaa-0000-0000-0000-000000000001";
const ACCOUNT_B = "bbbbbbbb-0000-0000-0000-000000000002";

function buildService() {
  const prisma = new FakePrismaService();
  const service = new AdminNotificationsService(prisma as never);
  return { service, prisma };
}

async function seedJob(prisma: FakePrismaService, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.notificationJob.create({
    data: {
      accountId: ACCOUNT_A,
      channel: "PUSH",
      relatedEventId: null,
      payloadSnapshot: { title: "Maths Exam", eventId: "event-1" },
      status: "SENT",
      providerMessageId: null,
      scheduledFor: new Date(),
      sentAt: new Date(),
      errorMessage: null,
      ...overrides,
    } as never,
  });
}

async function seedPreference(prisma: FakePrismaService, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.notificationPreference.create({
    data: {
      accountId: ACCOUNT_A,
      channel: "PUSH",
      eventType: null,
      enabled: true,
      frequency: null,
      weeklySummaryOptIn: true,
      ...overrides,
    } as never,
  });
}

describe("AdminNotificationsService", () => {
  describe("getMetrics", () => {
    it("groups sent/failed/scheduled/skipped counts per channel, zero-filling every NotificationChannel", async () => {
      const { service, prisma } = buildService();
      await seedJob(prisma, { channel: "PUSH", status: "SENT" });
      await seedJob(prisma, { channel: "PUSH", status: "SENT" });
      await seedJob(prisma, { channel: "PUSH", status: "FAILED" });
      await seedJob(prisma, { channel: "WHATSAPP", status: "SENT", payloadSnapshot: { text: "Weekly summary", eventCount: 3 } });
      // no EMAIL rows seeded at all

      const metrics = await service.getMetrics({});

      expect(metrics.channels.map((c) => c.channel)).toEqual(expect.arrayContaining(["PUSH", "WHATSAPP", "EMAIL"]));

      const push = metrics.channels.find((c) => c.channel === "PUSH")!;
      expect(push.byStatus).toEqual({ SENT: 2, FAILED: 1 });
      expect(push.total).toBe(3);

      const whatsapp = metrics.channels.find((c) => c.channel === "WHATSAPP")!;
      expect(whatsapp.byStatus).toEqual({ SENT: 1 });
      expect(whatsapp.total).toBe(1);

      const email = metrics.channels.find((c) => c.channel === "EMAIL")!;
      expect(email.byStatus).toEqual({});
      expect(email.total).toBe(0);
    });

    it("applies the from/to date-range filter (gt/lt, exclusive) against createdAt", async () => {
      const { service, prisma } = buildService();
      const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      await seedJob(prisma, { channel: "PUSH", status: "SENT", createdAt: eightDaysAgo } as never);
      await seedJob(prisma, { channel: "PUSH", status: "SENT" });

      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const metrics = await service.getMetrics({ from: sevenDaysAgo });

      const push = metrics.channels.find((c) => c.channel === "PUSH")!;
      expect(push.total).toBe(1);
    });
  });

  describe("findJobs", () => {
    it("filters by channel/status/accountId and paginates", async () => {
      const { service, prisma } = buildService();
      await seedJob(prisma, { accountId: ACCOUNT_A, channel: "PUSH", status: "SENT" });
      await seedJob(prisma, { accountId: ACCOUNT_B, channel: "PUSH", status: "SENT" });
      await seedJob(prisma, { accountId: ACCOUNT_A, channel: "WHATSAPP", status: "SENT" });

      const result = await service.findJobs({ accountId: ACCOUNT_A, channel: "PUSH" } as never);

      expect(result.total).toBe(1);
      expect(result.items[0].accountId).toBe(ACCOUNT_A);
      expect(result.items[0].channel).toBe("PUSH");
    });

    it("derives payloadSummary and never leaks the raw payloadSnapshot", async () => {
      const { service, prisma } = buildService();
      await seedJob(prisma, { payloadSnapshot: { title: "Maths Exam", eventId: "event-1" } });
      await seedJob(prisma, { channel: "WHATSAPP", payloadSnapshot: { text: "This week: Maths Exam, Science Project", eventCount: 2 } });

      const result = await service.findJobs({} as never);

      const pushJob = result.items.find((item) => item.channel === "PUSH")!;
      expect(pushJob.payloadSummary).toEqual({ eventTitle: "Maths Exam", scheduledFor: pushJob.scheduledFor });

      const whatsappJob = result.items.find((item) => item.channel === "WHATSAPP")!;
      expect(whatsappJob.payloadSummary).toEqual({ scheduledFor: whatsappJob.scheduledFor });
      expect((whatsappJob.payloadSummary as { eventTitle?: string }).eventTitle).toBeUndefined();

      // No item anywhere in the response carries a `payloadSnapshot` key, and
      // the raw weekly-summary text never surfaces verbatim.
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain("payloadSnapshot");
      expect(serialized).not.toContain("This week: Maths Exam, Science Project");
    });

    it("filters by scheduledFrom/scheduledTo", async () => {
      const { service, prisma } = buildService();
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await seedJob(prisma, { scheduledFor: yesterday });
      await seedJob(prisma, { scheduledFor: tomorrow });

      const result = await service.findJobs({ scheduledFrom: new Date().toISOString() } as never);

      expect(result.total).toBe(1);
      expect(result.items[0].scheduledFor).toEqual(tomorrow);
    });
  });

  describe("getPreferenceAggregate", () => {
    it("counts enabled/disabled per (channel, eventType) and weeklySummaryOptIn true/false overall", async () => {
      const { service, prisma } = buildService();
      await seedPreference(prisma, { accountId: ACCOUNT_A, channel: "PUSH", eventType: null, enabled: true, weeklySummaryOptIn: true });
      await seedPreference(prisma, { accountId: ACCOUNT_B, channel: "PUSH", eventType: null, enabled: false, weeklySummaryOptIn: false });
      await seedPreference(prisma, { accountId: ACCOUNT_A, channel: "WHATSAPP", eventType: "EXAM", enabled: true, weeklySummaryOptIn: true });

      const result = await service.getPreferenceAggregate();

      const pushAll = result.breakdown.find((row) => row.channel === "PUSH" && row.eventType === null)!;
      expect(pushAll.enabledCount).toBe(1);
      expect(pushAll.disabledCount).toBe(1);

      const whatsappExam = result.breakdown.find((row) => row.channel === "WHATSAPP" && row.eventType === "EXAM")!;
      expect(whatsappExam.enabledCount).toBe(1);
      expect(whatsappExam.disabledCount).toBe(0);

      expect(result.weeklySummaryOptIn).toEqual({ optedIn: 2, optedOut: 1 });
    });

    it("never returns a per-account row — only aggregate counts", async () => {
      const { service, prisma } = buildService();
      await seedPreference(prisma, { accountId: ACCOUNT_A });

      const result = await service.getPreferenceAggregate();

      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(ACCOUNT_A);
      expect(serialized).not.toContain("accountId");
    });
  });
});
