import { UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { ExecutionContext } from "@nestjs/common";
import { FakePrismaService } from "../../database/test-prisma.helper";
import { JwtAuthGuard } from "./jwt-auth.guard";

function buildContext(headers: Record<string, string> = {}, request: Record<string, unknown> = {}): ExecutionContext {
  // Mutates `request` in place (rather than spreading into a new object) so
  // callers can hold a reference and observe what the guard attaches to it.
  Object.assign(request, { headers });
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe("JwtAuthGuard", () => {
  function buildGuard(isPublic: boolean, verifyAccessToken: jest.Mock, prisma: FakePrismaService) {
    const reflector = { getAllAndOverride: () => isPublic } as unknown as Reflector;
    const authTokenService = { verifyAccessToken } as never;
    return new JwtAuthGuard(reflector, authTokenService, prisma as never);
  }

  it("allows a @Public() route through with no token at all", async () => {
    const verifyAccessToken = jest.fn();
    const guard = buildGuard(true, verifyAccessToken, new FakePrismaService());

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
    expect(verifyAccessToken).not.toHaveBeenCalled();
  });

  it("rejects a protected route with no Authorization header", async () => {
    const guard = buildGuard(false, jest.fn(), new FakePrismaService());
    await expect(guard.canActivate(buildContext())).rejects.toThrow(UnauthorizedException);
  });

  it("rejects a malformed Authorization header (not 'Bearer <token>')", async () => {
    const guard = buildGuard(false, jest.fn(), new FakePrismaService());
    await expect(guard.canActivate(buildContext({ authorization: "Basic abc123" }))).rejects.toThrow(UnauthorizedException);
  });

  it("rejects when the token fails verification", async () => {
    const verifyAccessToken = jest.fn().mockRejectedValue(new UnauthorizedException("bad token"));
    const guard = buildGuard(false, verifyAccessToken, new FakePrismaService());
    await expect(guard.canActivate(buildContext({ authorization: "Bearer sometoken" }))).rejects.toThrow(UnauthorizedException);
  });

  it("rejects a valid token whose subject has no matching account", async () => {
    const verifyAccessToken = jest.fn().mockResolvedValue({ sub: "auth0|nobody", phoneNumber: "+919876543210" });
    const guard = buildGuard(false, verifyAccessToken, new FakePrismaService());
    await expect(guard.canActivate(buildContext({ authorization: "Bearer sometoken" }))).rejects.toThrow(/Invalid session/);
  });

  it("rejects a token for a soft-deleted account", async () => {
    const prisma = new FakePrismaService();
    await prisma.account.create({
      data: { auth0UserId: "auth0|deleted-guy", phoneNumber: "+919876543210", displayName: null, status: "DELETED", deletedAt: new Date() },
    });
    const verifyAccessToken = jest.fn().mockResolvedValue({ sub: "auth0|deleted-guy", phoneNumber: "+919876543210" });
    const guard = buildGuard(false, verifyAccessToken, prisma);

    await expect(guard.canActivate(buildContext({ authorization: "Bearer sometoken" }))).rejects.toThrow(/Invalid session/);
  });

  it("attaches the resolved account to the request and allows the route through on success", async () => {
    const prisma = new FakePrismaService();
    const account = await prisma.account.create({
      data: { auth0UserId: "auth0|real-user", phoneNumber: "+919876543210", email: "real-user@example.com", displayName: null, status: "ACTIVE", deletedAt: null },
    });
    const verifyAccessToken = jest.fn().mockResolvedValue({ sub: "auth0|real-user", phoneNumber: "+919876543210" });
    const guard = buildGuard(false, verifyAccessToken, prisma);

    const request: { account?: unknown } = {};
    const context = buildContext({ authorization: "Bearer sometoken" }, request);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.account).toEqual({ id: account.id, familyId: account.id, auth0UserId: account.auth0UserId, phoneNumber: account.phoneNumber, email: account.email });
  });

  it("points a parent who joined another's family at that family, while staying themselves", async () => {
    const prisma = new FakePrismaService();
    const account = await prisma.account.create({
      data: { auth0UserId: "auth0|spouse", phoneNumber: "+919876543211", email: "spouse@example.com", displayName: null, status: "ACTIVE", deletedAt: null, familyId: "family" },
    });
    const request: { account?: unknown } = {};
    await buildGuard(false, jest.fn().mockResolvedValue({ sub: "auth0|spouse" }), prisma).canActivate(buildContext({ authorization: "Bearer t" }, request));
    expect(request.account).toMatchObject({ id: account.id, familyId: "family" });
  });
});
