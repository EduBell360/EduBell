import { randomUUID } from "node:crypto";

/// Minimal in-memory stand-in for PrismaService, covering just the query
/// shapes real services actually use (create/find*/update with {increment}).
/// Deliberately not a general Prisma mock — extend per-model as later parts'
/// services need more of the real query surface, rather than building a full
/// ORM-mocking framework up front.
class FakeModel<T extends { id: string }> {
  private rows: T[] = [];
  // Monotonic tie-breaker for timestamp fields — synchronous test code can
  // create several rows within the same millisecond, which would otherwise
  // make `orderBy: { someDate: "desc" }` non-deterministic (unlike a real
  // Postgres timestamp column, whose precision plus WAL ordering makes this
  // a non-issue in practice).
  private seq = 0;

  async create({ data }: { data: Omit<T, "id" | "createdAt" | "updatedAt"> & Partial<T> }): Promise<T> {
    const now = new Date(Date.now() + this.seq++);
    const row = {
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      // Covers models whose "when did this happen" column isn't named
      // createdAt/updatedAt (e.g. EventChangeHistory.changedAt,
      // ConsentRecord.grantedAt) — real Prisma populates it via the
      // schema's `@default(now())`, so callers never pass it explicitly
      // either. Harmless no-op for models that don't have this field.
      changedAt: now,
      grantedAt: now,
      ...data,
    } as unknown as T;
    this.rows.push(row);
    return row;
  }

  async findFirst({
    where,
    orderBy,
  }: {
    where?: Partial<Record<keyof T, unknown>> & Record<string, unknown>;
    orderBy?: Partial<Record<keyof T, "asc" | "desc">>;
  } = {}): Promise<T | null> {
    const matches = this.sorted(this.rows.filter((row) => matchesWhere(row, where)), orderBy);
    return matches[0] ? { ...matches[0] } : null;
  }

  async findMany({
    where,
    orderBy,
    skip,
    take,
  }: {
    where?: Partial<Record<keyof T, unknown>> & Record<string, unknown>;
    orderBy?: Partial<Record<keyof T, "asc" | "desc">>;
    // Admin console pagination (Phase 1): the first real callers of
    // skip/take against FakePrismaService — every list endpoint under
    // apps/api/src/admin/{users,audit}/ pages through here.
    skip?: number;
    take?: number;
  } = {}): Promise<T[]> {
    const matches = this.sorted(this.rows.filter((row) => matchesWhere(row, where)), orderBy);
    const start = skip ?? 0;
    const end = take === undefined ? undefined : start + take;
    return matches.slice(start, end).map((row) => ({ ...row }));
  }

  /// Returns a shallow copy, never the live stored reference — mirroring
  /// real Prisma (a query result is a fresh deserialized object, not a
  /// handle into some mutable store). Without this, a caller that fetches a
  /// row, then updates it via a separate `update()` call, would see its
  /// "before" reference silently reflect the "after" state too, since both
  /// would point at the same object — masking real before/after diff bugs.
  async findUnique({ where }: { where: Partial<Record<keyof T, unknown>> }): Promise<T | null> {
    const row = this.rows.find((row) => matchesWhere(row, where));
    return row ? { ...row } : null;
  }

  async count({ where }: { where?: Partial<Record<keyof T, unknown>> } = {}): Promise<number> {
    return this.rows.filter((row) => matchesWhere(row, where)).length;
  }

  async update({ where, data }: { where: Partial<Record<keyof T, unknown>>; data: Record<string, unknown> }): Promise<T> {
    const row = this.rows.find((r) => matchesWhere(r, where));
    if (!row) throw new Error("FakeModel.update: no matching row");
    this.applyData(row, data);
    return { ...row };
  }

  /// PostgresQueueProvider's claimNext() (Part 33 cost-reduction cutover off
  /// Azure Service Bus) uses this for its optimistic claim: an updateMany
  /// guarded by the exact row state just read, so a losing racer's write
  /// simply matches zero rows (`count: 0`) instead of throwing like
  /// update() would.
  async updateMany({
    where,
    data,
  }: {
    where?: Partial<Record<keyof T, unknown>> & Record<string, unknown>;
    data: Record<string, unknown>;
  }): Promise<{ count: number }> {
    const matching = this.rows.filter((row) => matchesWhere(row, where));
    for (const row of matching) {
      this.applyData(row, data);
    }
    return { count: matching.length };
  }

  /// Minimal stand-in for Prisma's `groupBy` — covers the shape the AI
  /// Quality and Analytics modules need: group matching rows by one or more
  /// `by` fields and return a per-group row count. Supports both
  /// `_count: true` (Prisma's shorthand, returns `_count: number`) and
  /// `_count: { someField: true }` (returns `_count: { someField: number }`)
  /// since real call sites use either shape depending on what they need —
  /// this fake accepts both rather than guessing which one is "the" shape.
  async groupBy<K extends keyof T>({
    by,
    where,
    _count,
  }: {
    by: K[];
    where?: Partial<Record<keyof T, unknown>> & Record<string, unknown>;
    _count?: true | Partial<Record<keyof T, true>>;
  }): Promise<(Pick<T, K> & { _count: number | Partial<Record<keyof T, number>> })[]> {
    const matches = this.rows.filter((row) => matchesWhere(row, where));

    const groups = new Map<string, { keyValues: Pick<T, K>; rows: T[] }>();
    for (const row of matches) {
      const keyValues = Object.fromEntries(by.map((field) => [field, row[field]])) as Pick<T, K>;
      const groupKey = JSON.stringify(by.map((field) => row[field]));
      const existing = groups.get(groupKey);
      if (existing) {
        existing.rows.push(row);
      } else {
        groups.set(groupKey, { keyValues, rows: [row] });
      }
    }

    return Array.from(groups.values()).map(({ keyValues, rows }) => {
      let count: number | Partial<Record<keyof T, number>>;
      if (_count && _count !== true) {
        count = Object.fromEntries(
          Object.keys(_count).map((field) => [field, rows.length]),
        ) as Partial<Record<keyof T, number>>;
      } else {
        count = rows.length;
      }
      return { ...keyValues, _count: count };
    });
  }

  private applyData(row: T, data: Record<string, unknown>) {
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue; // Prisma: undefined means "leave untouched"
      if (value && typeof value === "object" && "increment" in (value as Record<string, unknown>)) {
        (row as Record<string, unknown>)[key] = ((row as Record<string, unknown>)[key] as number) + (value as { increment: number }).increment;
      } else {
        (row as Record<string, unknown>)[key] = value;
      }
    }
    if ("updatedAt" in (row as Record<string, unknown>)) {
      row["updatedAt" as keyof T] = new Date(Date.now() + this.seq++) as T[keyof T];
    }
  }

  private sorted(rows: T[], orderBy?: Partial<Record<keyof T, "asc" | "desc">>): T[] {
    if (!orderBy) return rows;
    const [field, direction] = Object.entries(orderBy)[0] as [keyof T, "asc" | "desc"];
    return [...rows].sort((a, b) => {
      const av = a[field];
      const bv = b[field];
      const cmp = av instanceof Date && bv instanceof Date ? av.getTime() - bv.getTime() : String(av).localeCompare(String(bv));
      return direction === "desc" ? -cmp : cmp;
    });
  }

  /// PostgresQueueProvider's complete() deletes a message row outright on
  /// success (mirrors Service Bus's completeMessage(), no retained history)
  /// — deleteMany rather than delete() since completing an already-gone
  /// message (a duplicate completion call) should be a no-op, not a throw.
  async deleteMany({ where }: { where?: Partial<Record<keyof T, unknown>> & Record<string, unknown> } = {}): Promise<{ count: number }> {
    const before = this.rows.length;
    this.rows = this.rows.filter((row) => !matchesWhere(row, where));
    return { count: before - this.rows.length };
  }

  /// Test-only escape hatch to seed/inspect rows directly.
  _all(): T[] {
    return this.rows;
  }
}

function matchesWhere<T>(row: T, where?: Record<string, unknown>): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]) => {
    if (key === "OR") return (expected as Array<Record<string, unknown>>).some((option) => matchesWhere(row, option));
    // Real Prisma applies schema-level defaults (e.g. attemptCount @default(0),
    // consumedAt nullable-with-no-default) at insert time; this fake only
    // stores what create() was actually given, so an unset field reads as
    // `undefined` rather than the real DB's `0`/`null` — treat them the same
    // for matching purposes (`== null` catches both undefined and null).
    if (expected === null) return (row as Record<string, unknown>)[key] == null;
    // Combined range filter (e.g. { gt: now, lt: windowEnd }) — bounds are
    // optional and independent, matching Prisma's gt/gte/lt/lte shape.
    // gte/lte added for PostgresQueueProvider's claimNext() (Part 33 cost-
    // reduction cutover off Azure Service Bus) — "available_at <= now" needs
    // inclusive comparison, unlike the gt/lt-only reminder-window queries
    // (Part 26) this branch originally covered.
    if (
      expected &&
      typeof expected === "object" &&
      ["gt", "gte", "lt", "lte"].some((op) => op in (expected as Record<string, unknown>))
    ) {
      const actual = (row as Record<string, unknown>)[key] as number | string | Date | null | undefined;
      if (actual == null) return false;
      const bounds = expected as { gt?: number | string | Date; gte?: number | string | Date; lt?: number | string | Date; lte?: number | string | Date };
      if (bounds.gt !== undefined && !(actual > bounds.gt)) return false;
      if (bounds.gte !== undefined && !(actual >= bounds.gte)) return false;
      if (bounds.lt !== undefined && !(actual < bounds.lt)) return false;
      if (bounds.lte !== undefined && !(actual <= bounds.lte)) return false;
      return true;
    }
    if (expected && typeof expected === "object" && "in" in (expected as Record<string, unknown>)) {
      const actual = (row as Record<string, unknown>)[key];
      const list = (expected as { in: unknown[] }).in;
      return list.includes(actual);
    }
    // { not: value } — e.g. EventsService.findAllForAccount excluding
    // PENDING_REVIEW candidates from the general (non-document-scoped)
    // listing.
    if (expected && typeof expected === "object" && "not" in (expected as Record<string, unknown>)) {
      const actual = (row as Record<string, unknown>)[key];
      const excluded = (expected as { not: unknown }).not;
      return actual !== excluded;
    }
    const actual = (row as Record<string, unknown>)[key];
    // Real Postgres compares dates/timestamps by value, not by JS object
    // identity — two distinct `new Date(...)` instances for the same
    // instant (e.g. two separate `findUnique({ where: { snapshotDate } })`
    // calls each constructing "today at midnight" fresh) must still match,
    // the way they would against a real @db.Date column.
    if (actual instanceof Date && expected instanceof Date) {
      return actual.getTime() === expected.getTime();
    }
    return actual === expected;
  });
}

export interface FakeOtpChallenge {
  id: string;
  identifier: string;
  channel: string;
  codeHash: string;
  attemptCount: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export interface FakeAccount {
  id: string;
  auth0UserId: string;
  phoneNumber: string;
  displayName: string | null;
  email?: string | null;
  status: string;
  pushToken?: string | null;
  pushPlatform?: string | null;
  familyId?: string | null;
  relation?: string | null;
  emailVerifiedAt?: Date | null;
  // Admin console (Phase 1, Module 2): denormalized current-suspension cache
  // — see schema.prisma's Account model doc comment.
  statusReason?: string | null;
  statusUpdatedAt?: Date | null;
  statusUpdatedBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface FakeAccountMember {
  id: string;
  accountId: string;
  role: string;
  createdAt: Date;
}

export interface FakeSchool {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  board: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface FakeChild {
  id: string;
  accountId: string;
  firstName: string;
  lastName: string | null;
  dateOfBirth: Date | null;
  grade: string | null;
  schoolId: string | null;
  schoolName: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface FakeUpload {
  id: string;
  accountId: string;
  originalFilename: string | null;
  mimeType: string | null;
  sizeBytes: bigint | null;
  contentHash: string;
  rawText: string | null;
  storageKeyQuarantine: string | null;
  storageKeyProcessing: string | null;
  pageCount: number | null;
  status: string;
  rejectionReason: string | null;
  groupId: string;
  childIdHint: string | null;
  schoolId: string | null;
  canonicalDocumentId: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface FakeFamilyItem {
  id: string;
  accountId: string;
  uploadId: string | null;
  canonicalItemId: string | null;
  childId: string | null;
  itemType: string;
  title: string;
  titleEn: string | null;
  schoolSectionLabel: string | null;
  grades: string[];
  sections: string[];
  dateStart: Date | null;
  dateEnd: Date | null;
  time: string | null;
  requirements: string[];
  parentAction: string | null;
  details: string | null;
  sourceQuote: string;
  confidence: number;
  possiblyCutOff: boolean;
  reviewStatus: string;
  rejectionReason: string | null;
  possibleDuplicateOfId: string | null;
  mergedIntoId: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface FakeExtractionRun {
  id: string;
  uploadId: string | null;
  canonicalDocumentId: string | null;
  contentHash: string;
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  latencyMs: number;
  escalated: boolean;
  resultJson: unknown;
  createdAt: Date;
}

export interface FakeReviewQuestion {
  id: string;
  familyItemId: string;
  questionType: string;
  status: string;
  answer: unknown;
  nudgedAt: Date | null;
  answeredAt: Date | null;
  createdAt: Date;
}

export interface FakeReviewFeedback {
  id: string;
  familyItemId: string;
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
  promptVersion: string | null;
  createdAt: Date;
}

export interface FakeNotificationPreference {
  id: string;
  accountId: string;
  channel: string;
  enabled: boolean;
  frequency: string | null;
  weeklySummaryOptIn: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface FakeNotificationJob {
  id: string;
  accountId: string;
  channel: string;
  relatedFamilyItemId: string | null;
  payloadSnapshot: unknown;
  status: string;
  providerMessageId: string | null;
  scheduledFor: Date;
  sentAt: Date | null;
  errorMessage: string | null;
  createdAt: Date;
}

export interface FakeConsentRecord {
  id: string;
  accountId: string;
  consentType: string;
  version: string;
  purpose: string;
  status: string;
  grantedAt: Date;
  withdrawnAt: Date | null;
}

export interface FakeAnalyticsDailySnapshot {
  id: string; // not a real column (snapshotDate is the actual @id) — FakeModel requires an `id` field on every row
  snapshotDate: Date;
  metrics: unknown;
  createdAt: Date;
}

export interface FakeAuditLog {
  id: string;
  actorType: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: unknown;
  createdAt: Date;
}

export interface FakeSystemConfig {
  id: string; // not a real column (key is the actual @id) — same convention as FakeAnalyticsDailySnapshot
  key: string;
  value: unknown;
  description: string | null;
  updatedBy: string | null;
  updatedAt: Date;
}

export interface FakeQueueMessage {
  id: string;
  queueName: string;
  payload: unknown;
  status: string;
  attemptCount: number;
  availableAt: Date;
  lockedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface FakeFamilyInvite {
  id: string;
  familyId: string;
  email: string;
  expiresAt: Date;
  acceptedAt?: Date | null;
  cancelledAt?: Date | null;
  createdAt: Date;
}

export class FakePrismaService {
  familyInvite = new FakeModel<FakeFamilyInvite>();

  /// Nothing is rolled back: that is covered by the e2e tests, on Postgres.
  $transaction<R>(run: (tx: this) => Promise<R>): Promise<R> {
    return run(this);
  }

  otpChallenge = new FakeModel<FakeOtpChallenge>();
  account = new FakeModel<FakeAccount>();
  accountMember = new FakeModel<FakeAccountMember>();
  school = new FakeModel<FakeSchool>();
  child = new FakeModel<FakeChild>();
  upload = new FakeModel<FakeUpload>();
  familyItem = new FakeModel<FakeFamilyItem>();
  extractionRun = new FakeModel<FakeExtractionRun>();
  reviewQuestion = new FakeModel<FakeReviewQuestion>();
  reviewFeedback = new FakeModel<FakeReviewFeedback>();
  notificationPreference = new FakeModel<FakeNotificationPreference>();
  notificationJob = new FakeModel<FakeNotificationJob>();
  consentRecord = new FakeModel<FakeConsentRecord>();
  auditLog = new FakeModel<FakeAuditLog>();
  analyticsDailySnapshot = new FakeModel<FakeAnalyticsDailySnapshot>();
  systemConfig = new FakeModel<FakeSystemConfig>();
  queueMessage = new FakeModel<FakeQueueMessage>();
}
