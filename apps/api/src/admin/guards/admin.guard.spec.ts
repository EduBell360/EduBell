import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { fakeAppConfigService } from "../../config/test-config.helper";
import { AdminGuard } from "./admin.guard";

function buildContext(account?: { email: string }): ExecutionContext {
  const request = { account };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe("AdminGuard", () => {
  it("allows a request whose resolved account email is on the allowlist", () => {
    const guard = new AdminGuard(fakeAppConfigService({ ADMIN_ALLOWED_EMAILS: "admin@example.com, other@example.com" } as never));

    expect(guard.canActivate(buildContext({ email: "admin@example.com" }))).toBe(true);
  });

  it("matches case-insensitively", () => {
    const guard = new AdminGuard(fakeAppConfigService({ ADMIN_ALLOWED_EMAILS: "Admin@Example.com" } as never));

    expect(guard.canActivate(buildContext({ email: "admin@example.com" }))).toBe(true);
  });

  it("rejects a request whose account email is not on the allowlist", () => {
    const guard = new AdminGuard(fakeAppConfigService({ ADMIN_ALLOWED_EMAILS: "admin@example.com" } as never));

    expect(() => guard.canActivate(buildContext({ email: "parent@example.com" }))).toThrow(ForbiddenException);
  });

  it("rejects a request with no resolved account at all", () => {
    const guard = new AdminGuard(fakeAppConfigService({ ADMIN_ALLOWED_EMAILS: "admin@example.com" } as never));

    expect(() => guard.canActivate(buildContext(undefined))).toThrow(ForbiddenException);
  });

  it("rejects everyone when the allowlist is unset (secure-by-default, not wide open)", () => {
    const guard = new AdminGuard(fakeAppConfigService({} as never));

    expect(() => guard.canActivate(buildContext({ email: "admin@example.com" }))).toThrow(ForbiddenException);
  });
});
