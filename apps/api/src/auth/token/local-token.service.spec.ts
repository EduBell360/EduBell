import { UnauthorizedException } from "@nestjs/common";
import { fakeAppConfigService } from "../../config/test-config.helper";
import { LocalTokenService } from "./local-token.service";

function buildService(overrides: Record<string, unknown> = {}) {
  return new LocalTokenService(
    fakeAppConfigService({
      JWT_DEV_SECRET: "test-secret",
      JWT_ACCESS_TOKEN_TTL_SECONDS: 3600,
      JWT_REFRESH_TOKEN_TTL_SECONDS: 2_592_000,
      ...overrides,
    }),
  );
}

describe("LocalTokenService", () => {
  it("issues an access token whose claims verify successfully", async () => {
    const service = buildService();
    const { accessToken, externalUserId, expiresIn } = await service.issueTokens("+919876543210");

    expect(externalUserId).toMatch(/^local\|/);
    expect(expiresIn).toBe(3600);

    const claims = await service.verifyAccessToken(accessToken);
    expect(claims.sub).toBe(externalUserId);
    expect(claims.phoneNumber).toBe("+919876543210");
  });

  it("reuses the given externalUserId across logins instead of minting a new identity each time", async () => {
    const service = buildService();
    const first = await service.issueTokens("+919876543210");
    const second = await service.issueTokens("+919876543210", first.externalUserId);

    expect(second.externalUserId).toBe(first.externalUserId);
  });

  it("rejects a token signed with a different secret", async () => {
    const service = buildService();
    const otherService = buildService({ JWT_DEV_SECRET: "different-secret" });
    const { accessToken } = await otherService.issueTokens("+919876543210");

    await expect(service.verifyAccessToken(accessToken)).rejects.toThrow(UnauthorizedException);
  });

  it("rejects a garbage token", async () => {
    const service = buildService();
    await expect(service.verifyAccessToken("not-a-jwt")).rejects.toThrow(UnauthorizedException);
  });

  it("refreshTokens issues a new access token from a valid refresh token, preserving identity", async () => {
    const service = buildService();
    const { refreshToken, externalUserId } = await service.issueTokens("+919876543210");

    const refreshed = await service.refreshTokens(refreshToken);
    const claims = await service.verifyAccessToken(refreshed.accessToken);
    expect(claims.sub).toBe(externalUserId);
  });

  it("rejects using an access token as if it were a refresh token", async () => {
    const service = buildService();
    const { accessToken } = await service.issueTokens("+919876543210");
    await expect(service.refreshTokens(accessToken)).rejects.toThrow(/Not a refresh token/);
  });
});
