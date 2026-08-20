import { createParamDecorator, UnauthorizedException, type ExecutionContext } from "@nestjs/common";

/// Populated by the real auth guard built in Part 5 (see auth/guards/).
/// Every module MUST scope its queries to `account.id` server-side — never to a
/// client-supplied ID — per Business Rule 14 / spec §48.
export interface AccountContext {
  id: string;
  auth0UserId: string;
  phoneNumber: string;
  email: string;
}

export const CurrentAccount = createParamDecorator((_data: unknown, ctx: ExecutionContext): AccountContext => {
  const request = ctx.switchToHttp().getRequest<{ account?: AccountContext }>();
  if (!request.account) {
    // Until Part 5 wires the real AuthGuard, no route actually populates
    // request.account — surface this as a clean 401 (the accurate status
    // once auth exists) rather than a 500, so interim manual/API testing
    // reflects real security semantics.
    throw new UnauthorizedException(
      "This route requires authentication, which lands in Part 5. " + "No valid session was found.",
    );
  }
  return request.account;
});
