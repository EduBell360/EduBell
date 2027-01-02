import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { SchedulerRegistry } from "@nestjs/schedule";
import { CronJob } from "cron";
import { FamilyItemReviewStatus, NotificationChannel, NotificationJobStatus } from "@edubell/shared-types";
import { AppConfigService } from "../config/app-config.service";
import { familyParents } from "../common/family-parents";
import { PrismaService } from "../database/prisma.service";
import { EMAIL_PROVIDER, type EmailProvider } from "../providers/email/email-provider.interface";
import { PUSH_PROVIDER, type PushNotificationProvider } from "../providers/push/push-provider.interface";
import { WHATSAPP_PROVIDER, type WhatsAppProvider } from "../providers/whatsapp/whatsapp-provider.interface";
import { buildWeeklySummaryMessage, weeklySummarySubject } from "./weekly-summary-builder";
import { reminderBody, reviewPushCopy } from "./push-copy";
import { effectiveDueAt } from "./due-at";

interface FamilyItemRow {
  id: string;
  accountId: string;
  childId: string | null;
  itemType: string;
  title: string;
  dateStart: Date | null;
  time: string | null;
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

  /// Called once by UploadExtractionListener the moment an upload first
  /// lands on REVIEW_REQUIRED with at least one surviving item — the whole
  /// point of the async Inbox flow (upload and walk away) is that the
  /// parent doesn't have to remember to check back, so this is the one
  /// thing that tells them to. Reuses the same general PUSH-channel
  /// preference toggle as reminders, rather than adding a separate
  /// preference dimension for one more notification kind.
  async notifyDocumentReadyForReview(familyId: string, uploadId: string, pendingCount: number): Promise<void> {
    const upload = await this.prisma.upload.findUnique({ where: { id: uploadId } });
    for (const account of await this.pushRecipients(familyId)) {
      const result = await this.pushProvider.send({
        deviceToken: account.pushToken,
        platform: account.pushPlatform,
        ...reviewPushCopy(pendingCount, upload?.originalFilename ?? null),
        data: { uploadId },
      });

      await this.prisma.notificationJob.create({
        data: {
          accountId: account.id,
          channel: NotificationChannel.PUSH,
          relatedFamilyItemId: null,
          payloadSnapshot: { uploadId, pendingCount },
          status: result.success ? NotificationJobStatus.SENT : NotificationJobStatus.FAILED,
          providerMessageId: result.providerMessageId ?? null,
          scheduledFor: new Date(),
          sentAt: result.success ? new Date() : null,
          errorMessage: result.success ? null : (result.error ?? "unknown error"),
        },
      });
    }
  }

  /// The family's parents who have a device registered and push turned on.
  private async pushRecipients(familyId: string): Promise<Array<{ id: string; pushToken: string; pushPlatform: "ios" | "android" }>> {
    const recipients = [];
    for (const { id, pushToken, pushPlatform } of await familyParents(this.prisma, familyId)) {
      if (!pushToken || !pushPlatform) continue;
      const preference = await this.prisma.notificationPreference.findFirst({ where: { accountId: id, channel: NotificationChannel.PUSH } });
      if (preference && !preference.enabled) continue;
      recipients.push({ id, pushToken, pushPlatform: pushPlatform as "ios" | "android" });
    }
    return recipients;
  }

  async scanAllAccountsForReminders(): Promise<{ sent: number; skipped: number }> {
    return this.processReminders(await this.findDueFamilyItems());
  }

  /// Family-scoped, synchronous variant of the cron scan — lets a parent
  /// (or a manual test) trigger reminder delivery for just their own items
  /// without waiting for REMINDER_SCAN_CRON to tick, mirroring the existing
  /// weekly-summary send-now endpoint.
  async sendRemindersForFamily(familyId: string): Promise<{ sent: number; skipped: number }> {
    return this.processReminders(await this.findDueFamilyItems([familyId]));
  }

  private async findDueFamilyItems(accountIds?: string[]): Promise<FamilyItemRow[]> {
    const now = new Date();
    const leadHours = this.config.get("REMINDER_LEAD_TIME_HOURS");
    const windowEnd = new Date(now.getTime() + leadHours * 60 * 60 * 1000);
    // dateStart is a bare calendar date (brief §11 has no per-item
    // datetime) — widen the DB-level filter to the whole lead-time window's
    // calendar-day span, then narrow precisely using effectiveDueAt() below
    // (which fills in a time-of-day from `time` or a default).
    const windowStartDate = new Date(now);
    windowStartDate.setHours(0, 0, 0, 0);

    const items = await this.prisma.familyItem.findMany({
      where: {
        reviewStatus: FamilyItemReviewStatus.CONFIRMED,
        deletedAt: null,
        dateStart: { gte: windowStartDate, lte: windowEnd },
        ...(accountIds ? { accountId: { in: accountIds } } : {}),
      },
    });

    return (items as FamilyItemRow[]).filter((item) => {
      const dueAt = effectiveDueAt(item);
      return dueAt !== null && dueAt > now && dueAt < windowEnd;
    });
  }

  /// One reminder attempt per item and parent, ever (MVP scope discipline — no retry/
  /// backoff policy) — a NotificationJob already existing for
  /// (accountId, relatedFamilyItemId, PUSH), success or failure, is what makes this
  /// idempotent across overlapping cron runs (spec §54).
  private async processReminders(items: FamilyItemRow[]): Promise<{ sent: number; skipped: number }> {
    let sent = 0;
    let skipped = 0;

    for (const item of items) {
      const recipients = await this.pushRecipients(item.accountId);
      if (recipients.length === 0) {
        skipped += 1;
        continue;
      }
      const child = item.childId ? await this.prisma.child.findUnique({ where: { id: item.childId } }) : null;

      for (const account of recipients) {
        const alreadyNotified = await this.prisma.notificationJob.findFirst({
          where: { accountId: account.id, relatedFamilyItemId: item.id, channel: NotificationChannel.PUSH },
        });
        if (alreadyNotified) {
          skipped += 1;
          continue;
        }

        const result = await this.pushProvider.send({
          deviceToken: account.pushToken,
          platform: account.pushPlatform,
          title: item.title,
          body: reminderBody(item, child?.firstName ?? null, new Date()),
          data: { familyItemId: item.id },
        });

        await this.prisma.notificationJob.create({
          data: {
            accountId: account.id,
            channel: NotificationChannel.PUSH,
            relatedFamilyItemId: item.id,
            payloadSnapshot: { title: item.title, familyItemId: item.id },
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

    const familyId = account.familyId ?? account.id;
    const children = await this.prisma.child.findMany({ where: { accountId: familyId, deletedAt: null } });
    const now = new Date();
    const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const items = await this.prisma.familyItem.findMany({
      where: { accountId: familyId, reviewStatus: FamilyItemReviewStatus.CONFIRMED, deletedAt: null },
    });
    const upcoming = (items as FamilyItemRow[])
      .map((item) => ({ childId: item.childId, itemType: item.itemType, title: item.title, dueAt: effectiveDueAt(item) }))
      .filter((item) => item.dueAt !== null && item.dueAt >= now && item.dueAt <= weekEnd);

    const text = buildWeeklySummaryMessage(children, upcoming);
    const sentChannels: NotificationChannel[] = [];

    const whatsAppPreference = await this.prisma.notificationPreference.findFirst({
      where: { accountId, channel: NotificationChannel.WHATSAPP },
    });
    if (!whatsAppPreference || whatsAppPreference.weeklySummaryOptIn) {
      const result = await this.whatsAppProvider.sendMessage({ to: account.phoneNumber, text });
      await this.recordWeeklySummaryJob(accountId, NotificationChannel.WHATSAPP, text, upcoming.length, result.providerMessageId);
      sentChannels.push(NotificationChannel.WHATSAPP);
    }

    if (account.email) {
      const emailPreference = await this.prisma.notificationPreference.findFirst({
        where: { accountId, channel: NotificationChannel.EMAIL },
      });
      if (!emailPreference || emailPreference.weeklySummaryOptIn) {
        const result = await this.emailProvider.sendMessage({ to: account.email, subject: weeklySummarySubject(upcoming.length), text });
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
    itemCount: number,
    providerMessageId: string | undefined,
  ): Promise<void> {
    await this.prisma.notificationJob.create({
      data: {
        accountId,
        channel,
        relatedFamilyItemId: null,
        payloadSnapshot: { text, itemCount },
        status: NotificationJobStatus.SENT,
        providerMessageId: providerMessageId ?? null,
        scheduledFor: new Date(),
        sentAt: new Date(),
        errorMessage: null,
      },
    });
  }
}
