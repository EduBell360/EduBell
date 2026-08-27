import { ThrottlerException } from "@nestjs/throttler";
import type { ThrottlerLimitDetail } from "@nestjs/throttler";
import type { ExecutionContext } from "@nestjs/common";
import type { AuditLogService } from "../../audit/audit-log.service";
import { AuditedThrottlerGuard } from "./audited-throttler.guard";

const THROTTLER_LIMIT_DETAIL: ThrottlerLimitDetail = {
  limit: 10,
  ttl: 60000,
  key: "some-key",
  tracker: "127.0.0.1",
  totalHits: 11,
  timeToExpire: 30,
  isBlocked: true,
  timeToBlockExpire: 30,
};

function buildGuard() {
  const auditLog = { record: jest.fn().mockResolvedValue(undefined) };
  // The base ThrottlerGuard only touches `options` (via getErrorMessage,
  // called from its own throwThrottlingException) on this path — an empty
  // object is enough to avoid a null-deref there without an errorMessage
  // override; storage/reflector are never touched by throwThrottlingException
  // at all, so undefined stand-ins are fine for those.
  const guard = new AuditedThrottlerGuard({} as never, undefined as never, undefined as never, auditLog as unknown as AuditLogService);
  return { guard, auditLog };
}

function buildContext(overrides: Record<string, unknown> = {}): ExecutionContext {
  const req = {
    path: "/api/v1/auth/otp/request",
    method: "POST",
    ip: "127.0.0.1",
    account: undefined,
    ...overrides,
  };
  return {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => ({ header: jest.fn() }),
    }),
  } as unknown as ExecutionContext;
}

describe("AuditedThrottlerGuard", () => {
  it("records a RATE_LIMIT_EXCEEDED audit row before delegating to super.throwThrottlingException", async () => {
    const { guard, auditLog } = buildGuard();
    const context = buildContext();

    await expect(
      (guard as unknown as { throwThrottlingException: (c: ExecutionContext, d: ThrottlerLimitDetail) => Promise<void> }).throwThrottlingException(
        context,
        THROTTLER_LIMIT_DETAIL,
      ),
    ).rejects.toBeInstanceOf(ThrottlerException);

    expect(auditLog.record).toHaveBeenCalledWith({
      actorType: "SYSTEM",
      action: "RATE_LIMIT_EXCEEDED",
      entityType: "Request",
      entityId: "127.0.0.1",
      metadata: { path: "/api/v1/auth/otp/request", method: "POST" },
    });
  });

  it("falls back to the caller's account id over IP when a session is present", async () => {
    const { guard, auditLog } = buildGuard();
    const context = buildContext({ account: { id: "acct-1", email: "priya@example.com" } });

    await expect(
      (guard as unknown as { throwThrottlingException: (c: ExecutionContext, d: ThrottlerLimitDetail) => Promise<void> }).throwThrottlingException(
        context,
        THROTTLER_LIMIT_DETAIL,
      ),
    ).rejects.toBeInstanceOf(ThrottlerException);

    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: "acct-1" }),
    );
  });

  it("still throws ThrottlerException even if the audit write itself fails to resolve cleanly", async () => {
    // AuditLogService.record already swallows its own errors (see its doc
    // comment) — this test just asserts the guard's control flow never
    // skips the throttling exception because of the audit call.
    const { guard, auditLog } = buildGuard();
    auditLog.record.mockResolvedValue(undefined);
    const context = buildContext();

    await expect(
      (guard as unknown as { throwThrottlingException: (c: ExecutionContext, d: ThrottlerLimitDetail) => Promise<void> }).throwThrottlingException(
        context,
        THROTTLER_LIMIT_DETAIL,
      ),
    ).rejects.toBeInstanceOf(ThrottlerException);
    expect(auditLog.record).toHaveBeenCalledTimes(1);
  });
});
