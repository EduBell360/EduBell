import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { PrismaService } from "../../database/prisma.service";
import type { AccountContext } from "../../common/decorators/current-account.decorator";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { AuthTokenService } from "../token/auth-token.service";

/// Global guard (registered as APP_GUARD in app.module.ts) — secure by
/// default. Every route requires a valid session unless explicitly marked
/// @Public(). Never trusts a client-supplied account/ownership identifier
/// (Business Rule 14, spec §48): the only account a request can ever act as
/// is the one whose auth0UserId matches the verified token's `sub` claim.
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authTokenService: AuthTokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { account?: AccountContext }>();
    const token = this.extractBearerToken(request.headers.authorization);
    if (!token) {
      throw new UnauthorizedException("Missing bearer token.");
    }

    const claims = await this.authTokenService.verifyAccessToken(token);

    const account = await this.prisma.account.findUnique({ where: { auth0UserId: claims.sub } });
    if (!account || account.status === "DELETED" || account.deletedAt) {
      throw new UnauthorizedException("Invalid session.");
    }

    request.account = {
      id: account.id,
      familyId: account.familyId ?? account.id,
      auth0UserId: account.auth0UserId,
      phoneNumber: account.phoneNumber,
      email: account.email,
    };
    return true;
  }

  private extractBearerToken(header: string | undefined): string | null {
    if (!header) return null;
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) return null;
    return token;
  }
}
