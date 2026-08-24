# Notification Architecture

See the root README's §9 for the flow diagram. `NotificationsService`
(`apps/api/src/notifications/`) owns all three delivery paths.

## Provider abstractions

`PushNotificationProvider`, `WhatsAppProvider`, `EmailProvider` — each the
same interface-plus-DI-token shape as every other provider in this repo
(`ConsolePushNotificationProvider`/`ConsoleWhatsAppProvider`/
`ConsoleEmailProvider` for dev, `FcmApnsPushProvider`/real HTTP providers
for production, credential-gated).

## Push reminder scheduling

A dynamically-registered cron (`REMINDER_SCAN_CRON`, via
`SchedulerRegistry.addCronJob()` rather than the `@Cron()` decorator, since
the expression is env-configurable) scans for events starting within
`REMINDER_LEAD_TIME_HOURS`. Delivery is idempotent per event, forever — one
`NotificationJob(channel=PUSH, relatedEventId)` row is checked before
sending, and its existence is itself the "already sent" signal. A parent's
own manual trigger (`POST /notifications/reminders/run-now`) runs the same
logic synchronously for just their account, useful for testing without
waiting for the cron tick.

## Weekly WhatsApp + email summary

A second dynamically-registered cron (`WHATSAPP_WEEKLY_SUMMARY_CRON`,
default Friday night) calls `buildWeeklySummaryMessage()` — a **pure,
deterministic function**, never an AI call (spec §42 is explicit about
this: the message text is built from the account's children's events for
the coming week using `Intl.DateTimeFormat` with `timeZone: "Asia/
Kolkata"`, never rewritten or summarized by a model). Idempotency is
checked across **both** channels together, over a rolling 7-day window,
before attempting either — so a redelivered cron tick (or a manual
`POST /notifications/weekly-summary/send-now`) never double-sends on one
channel just because the other channel's `NotificationJob` row already
existed.

## Preferences

`NotificationPreference(accountId, channel, eventType)` — `eventType =
null` is the category-level default; a per-event-type override is possible
but not exposed in the mobile UI yet (the schema supports it; Part 25's
preferences screen only surfaces channel-level toggles + the weekly-
summary opt-in). `PreferencesService.ensureRow()` auto-provisions sane
defaults on first read, so there's no "preferences don't exist yet" state
a client has to handle.
