import { SchedulerRegistry } from "@nestjs/schedule";
import { FakePrismaService } from "../database/test-prisma.helper";
import { fakeAppConfigService } from "../config/test-config.helper";
import { AnalyticsService } from "./analytics.service";

function buildService() {
  const prisma = new FakePrismaService();
  const config = fakeAppConfigService({ ANALYTICS_SNAPSHOT_CRON: "0 0 * * *" } as never);
  const scheduler = { addCronJob: jest.fn() } as unknown as SchedulerRegistry;
  const service = new AnalyticsService(prisma as never, config, scheduler);
  return { service, prisma, scheduler };
}

describe("AnalyticsService", () => {
  describe("computeCurrentMetrics", () => {
    it("counts accounts by status and never returns a name/phone/email field", async () => {
      const { service, prisma } = buildService();
      await prisma.account.create({ data: { auth0UserId: "a", phoneNumber: "+91111", email: "a@x.com", displayName: "Amit", status: "ACTIVE", deletedAt: null } as never });
      await prisma.account.create({ data: { auth0UserId: "b", phoneNumber: "+91222", email: "b@x.com", displayName: "Priya", status: "DELETED", deletedAt: new Date() } as never });

      const metrics = await service.computeCurrentMetrics();

      expect(metrics.accounts.total).toBe(2);
      expect(metrics.accounts.active).toBe(1);
      expect(metrics.accounts.deletedLast30Days).toBe(1);
      expect(JSON.stringify(metrics)).not.toMatch(/Amit|Priya|\+91111|\+91222|a@x\.com|b@x\.com/);
    });

    it("counts children by status", async () => {
      const { service, prisma } = buildService();
      await prisma.child.create({ data: { accountId: "acc-1", firstName: "Amit", lastName: null, dateOfBirth: null, grade: null, schoolId: null, status: "ACTIVE", deletedAt: null } as never });
      await prisma.child.create({ data: { accountId: "acc-1", firstName: "Old", lastName: null, dateOfBirth: null, grade: null, schoolId: null, status: "ARCHIVED", deletedAt: new Date() } as never });

      const metrics = await service.computeCurrentMetrics();

      expect(metrics.children.total).toBe(2);
      expect(metrics.children.active).toBe(1);
    });

    it("buckets documents by status and events by type/confidenceOutcome, zero-filling every enum value", async () => {
      const { service, prisma } = buildService();
      await prisma.document.create({
        data: { accountId: "acc-1", originalFilename: "f.pdf", mimeType: "application/pdf", sizeBytes: 1n, contentHash: "h", storageKeyQuarantine: null, storageKeyProcessing: null, storageKeyCanonical: null, status: "COMPLETED", rejectionReason: null, pageCount: 1, deletedAt: null } as never,
      });
      await prisma.event.create({
        data: { childId: "child-1", title: "Exam", eventType: "EXAM", startDateTime: null, endDateTime: null, deadline: null, description: null, location: null, sourceDocumentId: null, sourcePageNumber: null, extractionConfidence: null, confidenceOutcome: "AUTO_ACCEPT", confidenceReasons: [], createdBy: "PARENT", inputSource: "MANUAL_ENTRY", origin: "UNKNOWN", processingMethod: "RULE", updatedBy: "PARENT", status: "ACTIVE", deletedAt: null } as never,
      });

      const metrics = await service.computeCurrentMetrics();

      expect(metrics.documentsByStatus.COMPLETED).toBe(1);
      expect(metrics.documentsByStatus.UPLOADED).toBe(0); // zero-filled, not omitted
      expect(metrics.eventsByType.EXAM).toBe(1);
      expect(metrics.eventsByType.HOMEWORK).toBe(0);
      expect(metrics.eventsByConfidenceOutcome.AUTO_ACCEPT).toBe(1);
      expect(metrics.eventsByConfidenceOutcome.FAILED).toBe(0);
    });

    it("counts notifications sent/failed within the last 7 days only", async () => {
      const { service, prisma } = buildService();
      const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      await prisma.notificationJob.create({ data: { accountId: "acc-1", channel: "PUSH", relatedEventId: null, payloadSnapshot: {}, status: "SENT", providerMessageId: null, scheduledFor: new Date(), sentAt: new Date(), errorMessage: null, createdAt: new Date() } as never });
      await prisma.notificationJob.create({ data: { accountId: "acc-1", channel: "PUSH", relatedEventId: null, payloadSnapshot: {}, status: "SENT", providerMessageId: null, scheduledFor: new Date(), sentAt: new Date(), errorMessage: null, createdAt: eightDaysAgo } as never });
      await prisma.notificationJob.create({ data: { accountId: "acc-1", channel: "WHATSAPP", relatedEventId: null, payloadSnapshot: {}, status: "FAILED", providerMessageId: null, scheduledFor: new Date(), sentAt: null, errorMessage: "x", createdAt: new Date() } as never });

      const metrics = await service.computeCurrentMetrics();

      expect(metrics.notifications.sentLast7Days).toBe(1);
      expect(metrics.notifications.failedLast7Days).toBe(1);
    });

    it("folds a per-channel sent/failed/scheduled/skipped breakdown into notifications.byChannel, zero-filling every NotificationChannel (Phase 4, Module 6)", async () => {
      const { service, prisma } = buildService();
      await prisma.notificationJob.create({ data: { accountId: "acc-1", channel: "PUSH", relatedEventId: null, payloadSnapshot: {}, status: "SENT", providerMessageId: null, scheduledFor: new Date(), sentAt: new Date(), errorMessage: null } as never });
      await prisma.notificationJob.create({ data: { accountId: "acc-1", channel: "PUSH", relatedEventId: null, payloadSnapshot: {}, status: "FAILED", providerMessageId: null, scheduledFor: new Date(), sentAt: null, errorMessage: "x" } as never });
      await prisma.notificationJob.create({ data: { accountId: "acc-1", channel: "WHATSAPP", relatedEventId: null, payloadSnapshot: {}, status: "SCHEDULED", providerMessageId: null, scheduledFor: new Date(), sentAt: null, errorMessage: null } as never });
      // no EMAIL rows at all

      const metrics = await service.computeCurrentMetrics();

      expect(metrics.notifications.byChannel).toEqual(
        expect.arrayContaining([
          { channel: "PUSH", sent: 1, failed: 1, scheduled: 0, skipped: 0 },
          { channel: "WHATSAPP", sent: 0, failed: 0, scheduled: 1, skipped: 0 },
          { channel: "EMAIL", sent: 0, failed: 0, scheduled: 0, skipped: 0 },
        ]),
      );
      expect(metrics.notifications.byChannel).toHaveLength(3);
    });
  });

  describe("computeEventsByGradeMetrics", () => {
    it("returns the raw-SQL grouped count as-is, isolated behind $queryRaw (Phase 4, Module 7)", async () => {
      const { service, prisma } = buildService();
      const queryRaw = jest.fn().mockResolvedValue([
        { grade: "5", eventCount: 12 },
        { grade: "6", eventCount: 7 },
        { grade: null, eventCount: 2 },
      ]);
      Object.assign(prisma, { $queryRaw: queryRaw });

      const result = await service.computeEventsByGradeMetrics();

      expect(queryRaw).toHaveBeenCalledTimes(1);
      expect(result.grades).toEqual([
        { grade: "5", eventCount: 12 },
        { grade: "6", eventCount: 7 },
        { grade: null, eventCount: 2 },
      ]);
      expect(result.generatedAt).toBeInstanceOf(Date);
    });
  });

  describe("computeUsagePerUserMetrics", () => {
    it("averages documents/events across non-deleted accounts and never returns a per-account list", async () => {
      const { service, prisma } = buildService();
      await prisma.account.create({ data: { auth0UserId: "a", phoneNumber: "+91111", email: "a@x.com", displayName: null, status: "ACTIVE", deletedAt: null } as never });
      await prisma.account.create({ data: { auth0UserId: "b", phoneNumber: "+91222", email: "b@x.com", displayName: null, status: "ACTIVE", deletedAt: null } as never });
      await prisma.account.create({ data: { auth0UserId: "c", phoneNumber: "+91333", email: "c@x.com", displayName: null, status: "DELETED", deletedAt: new Date() } as never });
      await prisma.document.create({ data: { accountId: "acc-1", originalFilename: "f1.pdf", mimeType: "application/pdf", sizeBytes: 1n, contentHash: "h1", storageKeyQuarantine: null, storageKeyProcessing: null, storageKeyCanonical: null, status: "COMPLETED", rejectionReason: null, pageCount: 1, deletedAt: null } as never });
      await prisma.document.create({ data: { accountId: "acc-1", originalFilename: "f2.pdf", mimeType: "application/pdf", sizeBytes: 1n, contentHash: "h2", storageKeyQuarantine: null, storageKeyProcessing: null, storageKeyCanonical: null, status: "COMPLETED", rejectionReason: null, pageCount: 1, deletedAt: null } as never });
      await prisma.event.create({ data: { childId: "child-1", title: "Exam", eventType: "EXAM", startDateTime: null, endDateTime: null, deadline: null, description: null, location: null, sourceDocumentId: null, sourcePageNumber: null, extractionConfidence: null, confidenceOutcome: null, confidenceReasons: [], createdBy: "PARENT", inputSource: "MANUAL_ENTRY", origin: "UNKNOWN", processingMethod: "RULE", updatedBy: "PARENT", status: "ACTIVE", deletedAt: null } as never });

      const result = await service.computeUsagePerUserMetrics();

      expect(result.accountCount).toBe(2); // DELETED account excluded
      expect(result.avgDocumentsPerAccount).toBe(1); // 2 documents / 2 accounts
      expect(result.avgEventsPerAccount).toBe(0.5); // 1 event / 2 accounts
      expect(JSON.stringify(result)).not.toMatch(/acc-1|acc-2/);
    });

    it("returns 0 averages rather than dividing by zero when there are no accounts", async () => {
      const { service } = buildService();

      const result = await service.computeUsagePerUserMetrics();

      expect(result.accountCount).toBe(0);
      expect(result.avgDocumentsPerAccount).toBe(0);
      expect(result.avgEventsPerAccount).toBe(0);
    });
  });

  describe("recordDailySnapshot", () => {
    it("creates one AnalyticsDailySnapshot row for today", async () => {
      const { service, prisma } = buildService();

      await service.recordDailySnapshot();

      expect(prisma.analyticsDailySnapshot._all()).toHaveLength(1);
    });

    it("updates (not duplicates) today's row when called again the same day", async () => {
      const { service, prisma } = buildService();

      await service.recordDailySnapshot();
      await prisma.account.create({ data: { auth0UserId: "a", phoneNumber: "+91111", email: "a@x.com", displayName: null, status: "ACTIVE", deletedAt: null } as never });
      await service.recordDailySnapshot();

      const rows = prisma.analyticsDailySnapshot._all();
      expect(rows).toHaveLength(1);
      expect((rows[0].metrics as { accounts: { total: number } }).accounts.total).toBe(1);
    });
  });

  describe("getAggregateMetrics", () => {
    it("returns current metrics plus snapshot history, most recent first, capped at `days`", async () => {
      const { service, prisma } = buildService();
      await prisma.analyticsDailySnapshot.create({ data: { snapshotDate: new Date("2026-08-01"), metrics: { accounts: { total: 1 } } } as never });
      await prisma.analyticsDailySnapshot.create({ data: { snapshotDate: new Date("2026-08-02"), metrics: { accounts: { total: 2 } } } as never });
      await prisma.analyticsDailySnapshot.create({ data: { snapshotDate: new Date("2026-08-03"), metrics: { accounts: { total: 3 } } } as never });

      const result = await service.getAggregateMetrics(2);

      expect(result.current).toBeDefined();
      expect(result.history).toHaveLength(2);
      expect(result.history[0].snapshotDate).toEqual(new Date("2026-08-03"));
    });
  });

  it("registers the daily snapshot cron on module init", () => {
    const { service, scheduler } = buildService();

    service.onModuleInit();

    expect(scheduler.addCronJob).toHaveBeenCalledWith("analytics-daily-snapshot", expect.anything());
  });
});
