import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { SchedulerRegistry } from "@nestjs/schedule";
import { CronJob } from "cron";
import { EventStatus, NotificationChannel, NotificationJobStatus } from "@edubell/shared-types";
import { AppConfigService } from "../config/app-config.service";
import { PrismaService } from "../database/prisma.service";
import { EMAIL_PROVIDER, type EmailProvider } from "../providers/email/email-provider.interface";
import { PUSH_PROVIDER, type PushNotificationProvider } from "../providers/push/push-provider.interface";
import { WHATSAPP_PROVIDER, type WhatsAppProvider } from "../providers/whatsapp/whatsapp-provider.interface";
import { buildWeeklySummaryMessage } from "./weekly-summary-builder";

interface EventRow {
  id: string;
  childId: string;
  title: string;
  startDateTime: Date | null;
  deadline: Date | null;
}

const REMINDER_CRON_NAME = "reminder-scan";
const WEEKLY_SUMMARY_CRON_NAME = "weekly-summary";

/// Part 26 (Push reminders) + Part 27 (WhatsApp weekly summary). Both cron
/// schedules are configured via env (REMINDER_SCAN_CRON,
/// WHATSAPP_WEEKLY_SUMMARY_CRON) rather than the @Cron() decorator, since
/// that decorator needs a compile-time string and these must be runtime-
/// configurable — registered dynamically via SchedulerRegistry instead.
@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(PUSH_PROVIDER) private readonly pushProvider: PushNotificationProvider,
    @Inject(WHATSAPP_PROVIDER) private readonly whatsAppProvider: WhatsAppProvider,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider,
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    this.registerCron(REMINDER_CRON_NAME, this.config.get("REMINDER_SCAN_CRON"), () => {
      this.scanAllAccountsForReminders().catch((error) => this.logger.error("Reminder scan failed", error));
    });
    this.registerCron(WEEKLY_SUMMARY_CRON_NAME, this.config.get("WHATSAPP_WEEKLY_SUMMARY_CRON"), () => {
      this.sendWeeklySummaryToAllAccounts().catch((error) => this.logger.error("Weekly summary run failed", error));
    });
  }

  private registerCron(name: string, cronExpression: string, callback: () => void): void {
    const job = new CronJob(cronExpression, callback);
    this.scheduler.addCronJob(name, job);
    job.start();
    this.logger.log(`Registered cron "${name}" (${cronExpression}).`);
  }

  // ── Part 26: push reminders ──────────────────────────────────────────

  async registerDeviceToken(accountId: string, token: string, platform: "ios" | "android"): Promise<void> {
    await this.prisma.account.update({ where: { id: accountId }, data: { pushToken: token, pushPlatform: platform } });
  }

  // ── Async Inbox feature — "your document is ready to review" nudge ────

  /// Called once by BusinessRulesService the moment a document first lands
  /// on REVIEW_REQUIRED with at least one surviving candidate — the whole
  /// point of the async Inbox flow (spec: upload and walk away) is that the
  /// parent doesn't have to remember to check back, so this is the one
  /// thing that tells them to. Reuses the same general PUSH-channel
  /// preference toggle (eventType: null) as reminders, rather than adding a
  /// separate preference dimension for one more notification kind.
  async notifyDocumentReadyForReview(accountId: string, documentId: string, pendingCount: number): Promise<void> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account || account.deletedAt || !account.pushToken || !account.pushPlatform) return;

    const preference = await this.prisma.notificationPreference.findFirst({
      where: { accountId, channel: NotificationChannel.PUSH, eventType: null },
    });
    if (preference && !preference.enabled) return;

    const result = await this.pushProvider.send({
      deviceToken: account.pushToken,
      platform: account.pushPlatform as "ios" | "android",
      title: "New events to review",
      body: `${pendingCount} event${pendingCount === 1 ? "" : "s"} found — tap to review.`,
      data: { documentId },
    });

    await this.prisma.notificationJob.create({
      data: {
        accountId,
        channel: NotificationChannel.PUSH,
        relatedEventId: null,
        payloadSnapshot: { documentId, pendingCount },
        status: result.success ? NotificationJobStatus.SENT : NotificationJobStatus.FAILED,
        providerMessageId: result.providerMessageId ?? null,
        scheduledFor: new Date(),
        sentAt: result.success ? new Date() : null,
        errorMessage: result.success ? null : (result.error ?? "unknown error"),
      },
    });
  }

  async scanAllAccountsForReminders(): Promise<{ sent: number; skipped: number }> {
    return this.processReminders(await this.findDueEvents());
  }

  /// Account-scoped, synchronous variant of the cron scan — lets a parent
  /// (or a manual test) trigger reminder delivery for just their own events
  /// without waiting for REMINDER_SCAN_CRON to tick, mirroring the existing
  /// weekly-summary send-now endpoint.
  async sendRemindersForAccount(accountId: string): Promise<{ sent: number; skipped: number }> {
    const children = await this.prisma.child.findMany({ where: { accountId, deletedAt: null } });
    const childIds = children.map((c) => c.id);
    return this.processReminders(await this.findDueEvents(childIds));
  }

  private async findDueEvents(childIds?: string[]): Promise<EventRow[]> {
    const now = new Date();
    const leadHours = this.config.get("REMINDER_LEAD_TIME_HOURS");
    const windowEnd = new Date(now.getTime() + leadHours * 60 * 60 * 1000);
    const scope = { status: EventStatus.ACTIVE, deletedAt: null, ...(childIds ? { childId: { in: childIds } } : {}) };

    const byStart = await this.prisma.event.findMany({ where: { ...scope, startDateTime: { gt: now, lt: windowEnd } } });
    const byDeadline = await this.prisma.event.findMany({ where: { ...scope, deadline: { gt: now, lt: windowEnd } } });

    // childId is null only for an AI-extracted event still awaiting parent
    // assignment (never status ACTIVE, which this scope always requires
    // above), so this narrowing filter is defensive, not expected to drop
    // anything in practice.
    const merged = new Map<string, EventRow>();
    for (const event of [...byStart, ...byDeadline]) {
      if (event.childId !== null) merged.set(event.id, event as EventRow);
    }
    return [...merged.values()];
  }

  /// One reminder attempt per event, ever (MVP scope discipline — no retry/
  /// backoff policy) — a NotificationJob already existing for
  /// (relatedEventId, PUSH), success or failure, is what makes this
  /// idempotent across overlapping cron runs (spec §54).
  private async processReminders(events: EventRow[]): Promise<{ sent: number; skipped: number }> {
    let sent = 0;
    let skipped = 0;

    for (const event of events) {
      const alreadyNotified = await this.prisma.notificationJob.findFirst({
        where: { relatedEventId: event.id, channel: NotificationChannel.PUSH },
      });
      if (alreadyNotified) {
        skipped += 1;
        continue;
      }

      const child = await this.prisma.child.findUnique({ where: { id: event.childId } });
      const account = child ? await this.prisma.account.findUnique({ where: { id: child.accountId } }) : null;
      if (!account || account.deletedAt || !account.pushToken || !account.pushPlatform) {
        skipped += 1;
        continue;
      }

      const preference = await this.prisma.notificationPreference.findFirst({
        where: { accountId: account.id, channel: NotificationChannel.PUSH, eventType: null },
      });
      if (preference && !preference.enabled) {
        skipped += 1;
        continue;
      }

      const when = event.startDateTime ?? event.deadline;
      const result = await this.pushProvider.send({
        deviceToken: account.pushToken,
        platform: account.pushPlatform as "ios" | "android",
        title: event.title,
        body: when ? (event.startDateTime ? "Coming up soon" : "Due soon") : "Coming up soon",
        data: { eventId: event.id },
      });

      await this.prisma.notificationJob.create({
        data: {
          accountId: account.id,
          channel: NotificationChannel.PUSH,
          relatedEventId: event.id,
          payloadSnapshot: { title: event.title, eventId: event.id },
          status: result.success ? NotificationJobStatus.SENT : NotificationJobStatus.FAILED,
          providerMessageId: result.providerMessageId ?? null,
          scheduledFor: new Date(),
          sentAt: result.success ? new Date() : null,
          errorMessage: result.success ? null : (result.error ?? "unknown error"),
        },
      });
      if (result.success) sent += 1;
      else skipped += 1;
    }

    return { sent, skipped };
  }

  // ── Part 27: WhatsApp weekly summary ─────────────────────────────────

  async sendWeeklySummaryToAllAccounts(): Promise<void> {
    const accounts = await this.prisma.account.findMany({ where: { deletedAt: null } });
    for (const account of accounts) {
      await this.sendWeeklySummary(account.id).catch((error) =>
        this.logger.error(`Weekly summary failed for account ${account.id}`, error),
      );
    }
  }

  /// Sends the same deterministic digest on every channel the account has
  /// opted into and has a target for — WhatsApp always (phone number always
  /// exists), email only if one has been added (Part: email is always
  /// optional/secondary, never a login mechanism). One NotificationJob row
  /// per channel actually sent, so each has its own audit trail.
  async sendWeeklySummary(accountId: string): Promise<{ sent: boolean; reason?: string; channels?: NotificationChannel[] }> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account || account.deletedAt) return { sent: false, reason: "account not found" };

    // Idempotency (spec §54: "duplicate WhatsApp messages must not be
    // sent") — a rolling 7-day window rather than calendar-week boundaries,
    // simpler and equally correct for "don't send this twice". Checked
    // across both channels together: one weekly-summary run per account.
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const alreadySent = await this.prisma.notificationJob.findFirst({
      where: { accountId, channel: { in: [NotificationChannel.WHATSAPP, NotificationChannel.EMAIL] }, scheduledFor: { gt: sevenDaysAgo } },
    });
    if (alreadySent) return { sent: false, reason: "already sent this week" };

    const children = await this.prisma.child.findMany({ where: { accountId, deletedAt: null } });
    const childIds = children.map((c) => c.id);
    const now = new Date();
    const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const events = childIds.length
      ? await this.prisma.event.findMany({ where: { childId: { in: childIds }, status: EventStatus.ACTIVE, deletedAt: null } })
      : [];
    // ACTIVE events always have a real childId (see findDueEvents' comment
    // above) — the `childId: { in: childIds }` filter above already
    // excludes anything else, this narrows the type to match.
    const upcoming = (events as EventRow[]).filter((event) => {
      const when = event.startDateTime ?? event.deadline;
      return when !== null && when >= now && when <= weekEnd;
    });

    const text = buildWeeklySummaryMessage(children, upcoming);
    const sentChannels: NotificationChannel[] = [];

    const whatsAppPreference = await this.prisma.notificationPreference.findFirst({
      where: { accountId, channel: NotificationChannel.WHATSAPP, eventType: null },
    });
    if (!whatsAppPreference || whatsAppPreference.weeklySummaryOptIn) {
      const result = await this.whatsAppProvider.sendMessage({ to: account.phoneNumber, text });
      await this.recordWeeklySummaryJob(accountId, NotificationChannel.WHATSAPP, text, upcoming.length, result.providerMessageId);
      sentChannels.push(NotificationChannel.WHATSAPP);
    }

    if (account.email) {
      const emailPreference = await this.prisma.notificationPreference.findFirst({
        where: { accountId, channel: NotificationChannel.EMAIL, eventType: null },
      });
      if (!emailPreference || emailPreference.weeklySummaryOptIn) {
        const result = await this.emailProvider.sendMessage({ to: account.email, subject: "EduBell Weekly Summary", text });
        await this.recordWeeklySummaryJob(accountId, NotificationChannel.EMAIL, text, upcoming.length, result.providerMessageId);
        sentChannels.push(NotificationChannel.EMAIL);
      }
    }

    if (sentChannels.length === 0) return { sent: false, reason: "opted out" };
    return { sent: true, channels: sentChannels };
  }

  private async recordWeeklySummaryJob(
    accountId: string,
    channel: NotificationChannel,
    text: string,
    eventCount: number,
    providerMessageId: string | undefined,
  ): Promise<void> {
    await this.prisma.notificationJob.create({
      data: {
        accountId,
        channel,
        relatedEventId: null,
        payloadSnapshot: { text, eventCount },
        status: NotificationJobStatus.SENT,
        providerMessageId: providerMessageId ?? null,
        scheduledFor: new Date(),
        sentAt: new Date(),
        errorMessage: null,
      },
    });
  }
}
