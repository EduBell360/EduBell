import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { AppConfigService } from "../../config/app-config.service";
import type { AccountContext } from "../../common/decorators/current-account.decorator";

/// Admin access is authorized separately from ordinary parent access (spec
/// §48, Decision D9) — but there is no second login system. An admin signs
/// in through the exact same phone+email OTP/Google flow every parent
/// uses; the global `JwtAuthGuard` (which runs before this one — it's the
/// APP_GUARD, this is a route-level `@UseGuards()`) has already resolved
/// `request.account` by the time this guard runs. This guard's only job is
/// the "separately authorized" part: the resolved account's email must be
/// on the configured allowlist, or the request is rejected — a parent
/// session that isn't allow-listed gets exactly the same 403 a request
/// with no session at all would get from the outer guard, never a
/// distinguishing error that would confirm an account exists.
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request & { account?: AccountContext }>();
    const allowlist = (this.config.get("ADMIN_ALLOWED_EMAILS") ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);

    const email = request.account?.email?.toLowerCase();
    if (!email || !allowlist.includes(email)) {
      throw new ForbiddenException("Admin access required.");
    }
    return true;
  }
}
