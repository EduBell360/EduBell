# Analytics Architecture

See the root README's §10. `AnalyticsService`
(`apps/api/src/analytics/`) is the single implementation backing both the
admin dashboard's live view and its historical trend.

## PII/analytics separation (spec §44)

Every field `computeCurrentMetrics()` returns is a de-identified count,
grouped at most by an enum value — never a name, phone number, email,
document, or event title. This isn't just a convention followed by
whoever writes a new metric; it's structurally true because the method's
return type (`AggregateMetricsDto`) has no field capable of carrying any
of those. Counts are computed with plain `prisma.<model>.count({where})`
calls per status/enum value, looped rather than a single `groupBy` — a
deliberate style match with the rest of this codebase (see
`countByEnum()`), and it zero-fills every enum value rather than omitting
empty buckets, so a client never has to guess whether "COMPLETED: 0" means
zero or "not computed."

## What the admin dashboard shows (spec §45)

- Accounts: total, active, deleted in the last 30 days.
- Children: total, active.
- Documents grouped by `DocumentStatus`.
- Events grouped by `EventType` and separately by `ConfidenceOutcome`.
- Notifications sent/failed in the last 7 days.

## What it deliberately never shows (spec §45)

Parent phone numbers, child names, raw documents, or anything that would
let an admin identify a specific family from the dashboard alone.

## Historical trend

A daily cron (`ANALYTICS_SNAPSHOT_CRON`, default midnight) calls the same
`computeCurrentMetrics()` and upserts the result into
`AnalyticsDailySnapshot`, keyed by calendar date — a redelivered/duplicate
cron tick updates today's row rather than creating a second one.
`GET /analytics/aggregate?days=N` returns the live snapshot plus up to `N`
days of history, which is what the admin SPA's trend table renders.

## Future analytics extension points (spec §46, not built in MVP)

A dedicated analytics warehouse, cohort/retention analysis, or per-parent
behavioral insights are all explicitly Phase 2 — see
`docs/product/roadmap-phase2.md`. Nothing in the current schema blocks
adding them; `AnalyticsDailySnapshot`'s `metrics: Json` column can grow new
fields without a migration, and a warehouse would read from the same
de-identified snapshot table rather than needing new access to operational
PII tables.
