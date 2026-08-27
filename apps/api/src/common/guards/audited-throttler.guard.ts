import { ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  ThrottlerModuleOptions,
  ThrottlerStorage,
} from "@nestjs/throttler";
import type { ThrottlerLimitDetail } from "@nestjs/throttler";
import type { Request } from "express";
import { AuditLogService } from "../../audit/audit-log.service";
import type { AccountContext } from "../decorators/current-account.decorator";

/// Drop-in replacement for @nestjs/throttler's own `ThrottlerGuard` (Module 8
/// of the admin build plan) — adds exactly one side effect, a
/// RATE_LIMIT_EXCEEDED audit row, on the one code path that already means a
/// limit was actually tripped (`throwThrottlingException`). Everything else
/// (limits, ttl, storage, tracker/key generation) is inherited unchanged from
/// the base class, so throttling *behavior* is identical to before this
/// class existed — only visibility is added.
///
/// The base constructor's parameter decorators (`@InjectThrottlerOptions()`/
/// `@InjectThrottlerStorage()`) must be re-declared here: Nest resolves DI
/// tokens from the constructor that actually runs (this subclass's), not the
/// base class's, once a subclass defines its own constructor.
@Injectable()
export class AuditedThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
    private readonly auditLog: AuditLogService,
  ) {
    super(options, storageService, reflector);
  }

  protected async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    const req = context.switchToHttp().getRequest<Request & { account?: AccountContext }>();

    await this.auditLog.record({
      actorType: "SYSTEM",
      action: "RATE_LIMIT_EXCEEDED",
      entityType: "Request",
      entityId: req.account?.id ?? req.ip ?? null,
      metadata: { path: req.path, method: req.method },
    });

    return super.throwThrottlingException(context, throttlerLimitDetail);
  }
}
