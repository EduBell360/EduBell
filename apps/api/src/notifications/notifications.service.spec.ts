import { FakePrismaService } from "../database/test-prisma.helper";
import { fakeAppConfigService } from "../config/test-config.helper";
import type { EmailMessage, EmailProvider } from "../providers/email/email-provider.interface";
import type { PushNotification, PushNotificationProvider } from "../providers/push/push-provider.interface";
import type { WhatsAppMessage, WhatsAppProvider } from "../providers/whatsapp/whatsapp-provider.interface";
import { NotificationsService } from "./notifications.service";

function buildService() {
  const prisma = new FakePrismaService();
  const config = fakeAppConfigService({
    REMINDER_LEAD_TIME_HOURS: 24,
    REMINDER_SCAN_CRON: "*/15 * * * *",
    WHATSAPP_WEEKLY_SUMMARY_CRON: "0 20 * * FRI",
  } as never);

  const pushSent: PushNotification[] = [];
  const pushProvider: PushNotificationProvider = {
    send: async (notification) => {
      pushSent.push(notification);
      return { success: true, providerMessageId: "push-1" };
    },
    sendBatch: async (notifications) => Promise.all(notifications.map((n) => pushProvider.send(n))),
  };

  const whatsAppSent: WhatsAppMessage[] = [];
  const whatsAppProvider: WhatsAppProvider = {
    sendMessage: async (message) => {
      whatsAppSent.push(message);
      return { providerMessageId: "wa-1" };
    },
  };

  const emailSent: EmailMessage[] = [];
  const emailProvider: EmailProvider = {
    sendMessage: async (message) => {
      emailSent.push(message);
      return { providerMessageId: "email-1" };
    },
  };

  // Not exercised in these tests (onModuleInit is never called directly) —
  // only here to satisfy the constructor.
  const scheduler = { addCronJob: jest.fn() } as never;

  const service = new NotificationsService(pushProvider, whatsAppProvider, emailProvider, prisma as never, config, scheduler);
  return { service, prisma, pushSent, whatsAppSent, emailSent };
}

async function seedAccount(prisma: FakePrismaService, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.account.create({
    data: {
      auth0UserId: `auth0|${Math.random()}`,
      phoneNumber: `+9198765${Math.floor(Math.random() * 100000)}`,
      displayName: null,
      status: "ACTIVE",
      pushToken: "expo-token-1",
      pushPlatform: "ios",
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

async function seedChild(prisma: FakePrismaService, accountId: string) {
  return prisma.child.create({
    data: { accountId, firstName: "Amit", lastName: null, dateOfBirth: null, grade: null, schoolId: null, schoolName: null, status: "ACTIVE", deletedAt: null },
  });
}

// Matches due-at.ts's TIME_PATTERN (24-hour "H:MM" parses fine with no
// meridiem — hours are used as-is).
function timeOfDay(date: Date): string {
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function dateOnly(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

async function seedFamilyItem(prisma: FakePrismaService, accountId: string, childId: string | null, overrides: Partial<Record<string, unknown>> = {}) {
  return prisma.familyItem.create({
    data: {
      accountId,
      childId,
      uploadId: null,
      canonicalItemId: null,
      itemType: "event",
      title: "Maths Exam",
      titleEn: null,
      schoolSectionLabel: null,
      grades: [],
      sections: [],
      dateStart: null,
      dateEnd: null,
      time: null,
      requirements: [],
      parentAction: null,
      details: null,
      sourceQuote: "source quote",
      confidence: 0.95,
      possiblyCutOff: false,
      reviewStatus: "CONFIRMED",
      rejectionReason: null,
      possibleDuplicateOfId: null,
      mergedIntoId: null,
      deletedAt: null,
      ...overrides,
    } as never,
  });
}

describe("NotificationsService — push reminders (Part 26)", () => {
  it("sends a reminder for an item due within the lead-time window", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma);
    const child = await seedChild(prisma, account.id);
    const soon = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2h from now
    await seedFamilyItem(prisma, account.id, child.id, { dateStart: dateOnly(soon), time: timeOfDay(soon) });

    const result = await service.sendRemindersForFamily(account.id);

    expect(result).toEqual({ sent: 1, skipped: 0 });
    expect(pushSent).toHaveLength(1);
    expect(pushSent[0].deviceToken).toBe("expo-token-1");
    const [job] = prisma.notificationJob._all();
    expect(job.status).toBe("SENT");
    expect(job.channel).toBe("PUSH");
  });

  it("does not remind for an item outside the lead-time window", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma);
    const child = await seedChild(prisma, account.id);
    const farFuture = new Date(Date.now() + 30 * 60 * 60 * 1000); // 30h > 24h default lead time
    await seedFamilyItem(prisma, account.id, child.id, { dateStart: dateOnly(farFuture), time: timeOfDay(farFuture) });

    const result = await service.sendRemindersForFamily(account.id);

    expect(result).toEqual({ sent: 0, skipped: 0 });
    expect(pushSent).toHaveLength(0);
  });

  it("skips (does not throw) when the account has no push token registered", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma, { pushToken: null, pushPlatform: null });
    const child = await seedChild(prisma, account.id);
    const soon = new Date(Date.now() + 60 * 60 * 1000);
    await seedFamilyItem(prisma, account.id, child.id, { dateStart: dateOnly(soon), time: timeOfDay(soon) });

    const result = await service.sendRemindersForFamily(account.id);

    expect(result).toEqual({ sent: 0, skipped: 1 });
    expect(pushSent).toHaveLength(0);
  });

  it("skips when the account has disabled push notifications", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma);
    const child = await seedChild(prisma, account.id);
    const soon = new Date(Date.now() + 60 * 60 * 1000);
    await seedFamilyItem(prisma, account.id, child.id, { dateStart: dateOnly(soon), time: timeOfDay(soon) });
    await prisma.notificationPreference.create({
      data: { accountId: account.id, channel: "PUSH", enabled: false, frequency: null, weeklySummaryOptIn: true },
    });

    const result = await service.sendRemindersForFamily(account.id);

    expect(result).toEqual({ sent: 0, skipped: 1 });
    expect(pushSent).toHaveLength(0);
  });

  it("is idempotent — never reminds the same item twice (Part 22-style dedup)", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma);
    const child = await seedChild(prisma, account.id);
    const soon = new Date(Date.now() + 60 * 60 * 1000);
    await seedFamilyItem(prisma, account.id, child.id, { dateStart: dateOnly(soon), time: timeOfDay(soon) });

    await service.sendRemindersForFamily(account.id);
    const second = await service.sendRemindersForFamily(account.id);

    expect(second).toEqual({ sent: 0, skipped: 1 });
    expect(pushSent).toHaveLength(1);
  });

  it("reminds each parent in the family once, by their own settings", async () => {
    const { service, prisma, pushSent } = buildService();
    const owner = await seedAccount(prisma, { pushToken: "owner" });
    const spouse = await seedAccount(prisma, { pushToken: "spouse", familyId: owner.id });
    const muted = await seedAccount(prisma, { pushToken: "muted", familyId: owner.id });
    await prisma.notificationPreference.create({ data: { accountId: muted.id, channel: "PUSH", enabled: false, frequency: null, weeklySummaryOptIn: true } as never });
    await seedAccount(prisma, { pushToken: "stranger" });
    const dueSoon = new Date(Date.now() + 60 * 60 * 1000);
    await seedFamilyItem(prisma, owner.id, null, { dateStart: dateOnly(dueSoon), time: timeOfDay(dueSoon) });

    await service.sendRemindersForFamily(spouse.familyId!);
    await service.sendRemindersForFamily(owner.id);

    expect(pushSent.map((p) => p.deviceToken).sort()).toEqual(["owner", "spouse"]);
  });

  it("reminds based on itemType=deadline as well as itemType=event", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma);
    const child = await seedChild(prisma, account.id);
    const soon = new Date(Date.now() + 60 * 60 * 1000);
    await seedFamilyItem(prisma, account.id, child.id, { itemType: "deadline", dateStart: dateOnly(soon), time: timeOfDay(soon) });

    const result = await service.sendRemindersForFamily(account.id);

    expect(result).toEqual({ sent: 1, skipped: 0 });
    expect(pushSent).toHaveLength(1);
  });

  it("scanAllAccountsForReminders reaches items across every account, not just one", async () => {
    const { service, prisma, pushSent } = buildService();
    const accountA = await seedAccount(prisma);
    const accountB = await seedAccount(prisma);
    const childA = await seedChild(prisma, accountA.id);
    const childB = await seedChild(prisma, accountB.id);
    const soon = new Date(Date.now() + 60 * 60 * 1000);
    await seedFamilyItem(prisma, accountA.id, childA.id, { dateStart: dateOnly(soon), time: timeOfDay(soon) });
    await seedFamilyItem(prisma, accountB.id, childB.id, { dateStart: dateOnly(soon), time: timeOfDay(soon) });

    const result = await service.scanAllAccountsForReminders();

    expect(result).toEqual({ sent: 2, skipped: 0 });
    expect(pushSent).toHaveLength(2);
  });
});

describe("NotificationsService — document ready for review nudge (async Inbox feature)", () => {
  it("sends a push and records a SENT NotificationJob when the account has a token and no opt-out", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma);

    await service.notifyDocumentReadyForReview(account.id, "upload-1", 3);

    expect(pushSent).toHaveLength(1);
    expect(pushSent[0].deviceToken).toBe("expo-token-1");
    expect(pushSent[0].title).toBe("3 events found");
    expect(pushSent[0].body).toBe("Review them to add them to your calendar.");
    expect(pushSent[0].data).toEqual({ uploadId: "upload-1" });
    const [job] = prisma.notificationJob._all();
    expect(job.channel).toBe("PUSH");
    expect(job.status).toBe("SENT");
    expect(job.relatedFamilyItemId).toBeNull();
  });

  it("uses the singular form for exactly one pending event", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma);

    await service.notifyDocumentReadyForReview(account.id, "upload-1", 1);

    expect(pushSent[0].title).toBe("1 event found");
  });

  it("skips when the account has no push token registered", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma, { pushToken: null, pushPlatform: null });

    await service.notifyDocumentReadyForReview(account.id, "upload-1", 2);

    expect(pushSent).toHaveLength(0);
    expect(prisma.notificationJob._all()).toHaveLength(0);
  });

  it("skips when the account has disabled push notifications", async () => {
    const { service, prisma, pushSent } = buildService();
    const account = await seedAccount(prisma);
    await prisma.notificationPreference.create({
      data: { accountId: account.id, channel: "PUSH", enabled: false, frequency: null, weeklySummaryOptIn: true },
    });

    await service.notifyDocumentReadyForReview(account.id, "upload-1", 2);

    expect(pushSent).toHaveLength(0);
  });
});

describe("NotificationsService — WhatsApp weekly summary (Part 27)", () => {
  it("sends a deterministic summary and records a NotificationJob", async () => {
    const { service, prisma, whatsAppSent } = buildService();
    const account = await seedAccount(prisma);
    const child = await seedChild(prisma, account.id);
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await seedFamilyItem(prisma, account.id, child.id, { title: "Maths Exam", dateStart: dateOnly(soon), time: timeOfDay(soon) });

    const result = await service.sendWeeklySummary(account.id);

    expect(result).toEqual({ sent: true, channels: ["WHATSAPP"] });
    expect(whatsAppSent).toHaveLength(1);
    expect(whatsAppSent[0].to).toBe(account.phoneNumber);
    expect(whatsAppSent[0].text).toContain("Maths Exam");
    expect(whatsAppSent[0].text).toContain("Amit");
    const [job] = prisma.notificationJob._all();
    expect(job.channel).toBe("WHATSAPP");
  });

  it("does not send twice within the same rolling week (idempotency, spec section 54)", async () => {
    const { service, prisma, whatsAppSent } = buildService();
    const account = await seedAccount(prisma);
    await seedChild(prisma, account.id);

    await service.sendWeeklySummary(account.id);
    const second = await service.sendWeeklySummary(account.id);

    expect(second).toEqual({ sent: false, reason: "already sent this week" });
    expect(whatsAppSent).toHaveLength(1);
  });

  it("respects an explicit opt-out", async () => {
    const { service, prisma, whatsAppSent } = buildService();
    const account = await seedAccount(prisma);
    await prisma.notificationPreference.create({
      data: { accountId: account.id, channel: "WHATSAPP", enabled: true, frequency: null, weeklySummaryOptIn: false },
    });

    const result = await service.sendWeeklySummary(account.id);

    expect(result).toEqual({ sent: false, reason: "opted out" });
    expect(whatsAppSent).toHaveLength(0);
  });

  it("mentions every child by name, even one with no events this week", async () => {
    const { service, prisma, whatsAppSent } = buildService();
    const account = await seedAccount(prisma);
    const child = await seedChild(prisma, account.id);
    await seedChild(prisma, account.id); // second child, no events
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await seedFamilyItem(prisma, account.id, child.id, { title: "Science Fair", dateStart: dateOnly(soon), time: timeOfDay(soon) });

    await service.sendWeeklySummary(account.id);

    expect(whatsAppSent[0].text).toContain("Nothing scheduled.");
  });

  it("sends a parent who joined a family that family's events", async () => {
    const { service, prisma, whatsAppSent } = buildService();
    const owner = await seedAccount(prisma);
    await seedChild(prisma, owner.id);
    const spouse = await seedAccount(prisma, { familyId: owner.id });

    await service.sendWeeklySummary(spouse.id);

    expect(whatsAppSent).toHaveLength(1);
    expect(whatsAppSent[0]).toMatchObject({ to: spouse.phoneNumber, text: expect.stringContaining("Amit") });
  });

  it("also mirrors the summary to email when the account has one", async () => {
    const { service, prisma, whatsAppSent, emailSent } = buildService();
    const account = await seedAccount(prisma, { email: "priya@example.com" });
    const child = await seedChild(prisma, account.id);
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await seedFamilyItem(prisma, account.id, child.id, { title: "Maths Exam", dateStart: dateOnly(soon), time: timeOfDay(soon) });

    const result = await service.sendWeeklySummary(account.id);

    expect(result.sent).toBe(true);
    expect(result.channels).toEqual(["WHATSAPP", "EMAIL"]);
    expect(whatsAppSent).toHaveLength(1);
    expect(emailSent).toHaveLength(1);
    expect(emailSent[0].to).toBe("priya@example.com");
    expect(emailSent[0].subject).toBe("1 school event in the next 7 days");
    expect(emailSent[0].text).toBe(whatsAppSent[0].text); // same deterministic content on both channels
    const jobs = prisma.notificationJob._all();
    expect(jobs.map((j) => j.channel).sort()).toEqual(["EMAIL", "WHATSAPP"]);
  });

  it("does not send email when the account has none", async () => {
    const { service, prisma, emailSent } = buildService();
    const account = await seedAccount(prisma); // no email
    await seedChild(prisma, account.id);

    const result = await service.sendWeeklySummary(account.id);

    expect(result.channels).toEqual(["WHATSAPP"]);
    expect(emailSent).toHaveLength(0);
  });

  it("skips only the email channel when email is opted out but WhatsApp is not", async () => {
    const { service, prisma, whatsAppSent, emailSent } = buildService();
    const account = await seedAccount(prisma, { email: "priya@example.com" });
    await seedChild(prisma, account.id);
    await prisma.notificationPreference.create({
      data: { accountId: account.id, channel: "EMAIL", enabled: true, frequency: null, weeklySummaryOptIn: false },
    });

    const result = await service.sendWeeklySummary(account.id);

    expect(result.channels).toEqual(["WHATSAPP"]);
    expect(whatsAppSent).toHaveLength(1);
    expect(emailSent).toHaveLength(0);
  });
});
