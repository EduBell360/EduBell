import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { fakeAppConfigService } from "../config/test-config.helper";
import { InternalWorkerAuthGuard } from "./internal-worker-auth.guard";

function buildContext(authorization?: string): ExecutionContext {
  const request = { headers: { authorization } };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe("InternalWorkerAuthGuard", () => {
  it("allows a request bearing the exact configured secret", () => {
    const guard = new InternalWorkerAuthGuard(fakeAppConfigService({ INTERNAL_WORKER_SECRET: "s3cret" } as never));

    expect(guard.canActivate(buildContext("Bearer s3cret"))).toBe(true);
  });

  it("rejects a request with the wrong secret", () => {
    const guard = new InternalWorkerAuthGuard(fakeAppConfigService({ INTERNAL_WORKER_SECRET: "s3cret" } as never));

    expect(() => guard.canActivate(buildContext("Bearer wrong"))).toThrow(UnauthorizedException);
  });

  it("rejects a request with no Authorization header at all", () => {
    const guard = new InternalWorkerAuthGuard(fakeAppConfigService({ INTERNAL_WORKER_SECRET: "s3cret" } as never));

    expect(() => guard.canActivate(buildContext(undefined))).toThrow(UnauthorizedException);
  });

  it("rejects a non-Bearer scheme", () => {
    const guard = new InternalWorkerAuthGuard(fakeAppConfigService({ INTERNAL_WORKER_SECRET: "s3cret" } as never));

    expect(() => guard.canActivate(buildContext("Basic s3cret"))).toThrow(UnauthorizedException);
  });

  it("rejects everyone when INTERNAL_WORKER_SECRET is unset (secure-by-default, not wide open)", () => {
    const guard = new InternalWorkerAuthGuard(fakeAppConfigService({} as never));

    expect(() => guard.canActivate(buildContext("Bearer anything"))).toThrow(UnauthorizedException);
  });
});
