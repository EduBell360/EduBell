import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import { AppConfigService } from "../config/app-config.service";

/// Route-level guard for apps/internal-queue's controller only — this is
/// service-to-service auth (the Python worker polling apps/api), not a
/// parent session, so these routes are marked @Public() to skip the global
/// JwtAuthGuard entirely rather than trying to make a worker carry a parent
/// JWT it has no way to obtain. A bare shared-secret bearer token, not a
/// signed/expiring token, is enough here: this is a private, same-deployment
/// service boundary (worker and API always ship together), not a public API
/// surface — matching the trust level of e.g. a Container Apps internal
/// ingress rule, just enforced in application code since this project
/// doesn't have network-level internal-only ingress configured.
@Injectable()
export class InternalWorkerAuthGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const secret = this.config.get("INTERNAL_WORKER_SECRET");
    if (!secret) {
      // Never silently allow through when the secret isn't configured —
      // that would mean an accidentally-unset env var makes this entire
      // controller unauthenticated instead of simply unusable.
      throw new UnauthorizedException("Internal queue endpoints are not configured.");
    }

    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers.authorization;
    const [scheme, token] = header?.split(" ") ?? [];
    if (scheme !== "Bearer" || token !== secret) {
      throw new UnauthorizedException("Invalid or missing internal worker credentials.");
    }
    return true;
  }
}
