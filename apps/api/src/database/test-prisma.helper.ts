import { randomUUID } from "node:crypto";

/// Minimal in-memory stand-in for PrismaService, covering just the query
/// shapes auth/otp-challenge.service.ts and auth/token/auth-token.service.ts
/// actually use (create/findFirst/findUnique/update with {increment}).
/// Deliberately not a general Prisma mock — extend per-model as later parts'
/// services need more of the real query surface, rather than building a full
/// ORM-mocking framework up front.
class FakeModel<T extends { id: string }> {
  private rows: T[] = [];

  async create({ data }: { data: Omit<T, "id" | "createdAt" | "updatedAt"> & Partial<T> }): Promise<T> {
    const row = {
      id: randomUUID(),
      createdAt: new Date(),
      updatedAt: new Date(),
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
    let matches = this.rows.filter((row) => matchesWhere(row, where));
    if (orderBy) {
      const [field, direction] = Object.entries(orderBy)[0] as [keyof T, "asc" | "desc"];
      matches = [...matches].sort((a, b) => {
        const cmp = String(a[field]).localeCompare(String(b[field]));
        return direction === "desc" ? -cmp : cmp;
      });
    }
    return matches[0] ?? null;
  }

  async findUnique({ where }: { where: Partial<Record<keyof T, unknown>> }): Promise<T | null> {
    return this.rows.find((row) => matchesWhere(row, where)) ?? null;
  }

  async update({ where, data }: { where: Partial<Record<keyof T, unknown>>; data: Record<string, unknown> }): Promise<T> {
    const row = this.rows.find((r) => matchesWhere(r, where));
    if (!row) throw new Error("FakeModel.update: no matching row");
    for (const [key, value] of Object.entries(data)) {
      if (value && typeof value === "object" && "increment" in (value as Record<string, unknown>)) {
        (row as Record<string, unknown>)[key] = ((row as Record<string, unknown>)[key] as number) + (value as { increment: number }).increment;
      } else {
        (row as Record<string, unknown>)[key] = value;
      }
    }
    row["updatedAt" as keyof T] = new Date() as T[keyof T];
    return row;
  }

  /// Test-only escape hatch to seed/inspect rows directly.
  _all(): T[] {
    return this.rows;
  }
}

function matchesWhere<T>(row: T, where?: Record<string, unknown>): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]) => {
    // Real Prisma applies schema-level defaults (e.g. attemptCount @default(0),
    // consumedAt nullable-with-no-default) at insert time; this fake only
    // stores what create() was actually given, so an unset field reads as
    // `undefined` rather than the real DB's `0`/`null` — treat them the same
    // for matching purposes (`== null` catches both undefined and null).
    if (expected === null) return (row as Record<string, unknown>)[key] == null;
    if (expected && typeof expected === "object" && "gt" in (expected as Record<string, unknown>)) {
      const actual = (row as Record<string, unknown>)[key] as number | string | Date;
      const bound = (expected as { gt: number | string | Date }).gt;
      return actual > bound;
    }
    return (row as Record<string, unknown>)[key] === expected;
  });
}

export interface FakeOtpChallenge {
  id: string;
  phoneNumber: string;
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
  status: string;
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

export class FakePrismaService {
  otpChallenge = new FakeModel<FakeOtpChallenge>();
  account = new FakeModel<FakeAccount>();
  accountMember = new FakeModel<FakeAccountMember>();
}
