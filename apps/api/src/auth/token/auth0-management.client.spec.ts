import { generateKeyPairSync } from "node:crypto";
import * as jwt from "jsonwebtoken";
import { fakeAppConfigService } from "../../config/test-config.helper";
import { Auth0ManagementClient } from "./auth0-management.client";

const CONFIGURED_ENV = {
  AUTH0_DOMAIN: "edubell-test.us.auth0.com",
  AUTH0_AUDIENCE: "https://api.edubell.test",
  AUTH0_CLIENT_ID: "client-id",
  AUTH0_CLIENT_SECRET: "client-secret",
  AUTH0_M2M_CLIENT_ID: "m2m-id",
  AUTH0_M2M_CLIENT_SECRET: "m2m-secret",
  AUTH0_DB_CONNECTION: "Username-Password-Authentication",
  JWT_CLOCK_TOLERANCE_SECONDS: 10,
};

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: async () => body } as Response);
}

describe("Auth0ManagementClient", () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    global.fetch = fetchMock as unknown as typeof fetch;
    fetchMock.mockReset();
  });

  it("throws immediately, before any network call, when AUTH0_* env vars are missing", async () => {
    const client = new Auth0ManagementClient(fakeAppConfigService({}));
    await expect(client.authenticate("+919876543210")).rejects.toThrow(/AUTH_MODE=auth0 selected but missing/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a new synthetic-email user and exchanges a fresh password for a token when no user exists yet", async () => {
    const client = new Auth0ManagementClient(fakeAppConfigService(CONFIGURED_ENV));

    fetchMock
      .mockImplementationOnce(() => jsonResponse({ access_token: "mgmt-token", expires_in: 86400 })) // client_credentials
      .mockImplementationOnce(() => jsonResponse([])) // users-by-email: not found
      .mockImplementationOnce(() => jsonResponse({ user_id: "auth0|new-user" })) // create user
      .mockImplementationOnce(() => jsonResponse({ access_token: "access-jwt", refresh_token: "refresh-jwt", expires_in: 3600 })); // password grant

    const result = await client.authenticate("+919876543210");

    expect(result).toEqual({
      externalUserId: "auth0|new-user",
      accessToken: "access-jwt",
      refreshToken: "refresh-jwt",
      expiresIn: 3600,
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // The synthetic email is derived from digits only — verify the create-user call used it.
    const createUserCall = fetchMock.mock.calls[2];
    const createUserBody = JSON.parse(createUserCall[1].body);
    expect(createUserBody.email).toBe("phone-919876543210@auth.edubell.internal");
    expect(createUserBody.user_metadata.phoneNumber).toBe("+919876543210");
  });

  it("resets the password of an existing user rather than creating a duplicate", async () => {
    const client = new Auth0ManagementClient(fakeAppConfigService(CONFIGURED_ENV));

    fetchMock
      .mockImplementationOnce(() => jsonResponse({ access_token: "mgmt-token", expires_in: 86400 }))
      .mockImplementationOnce(() => jsonResponse([{ user_id: "auth0|existing-user" }])) // found
      .mockImplementationOnce(() => jsonResponse({})) // password reset (PATCH)
      .mockImplementationOnce(() => jsonResponse({ access_token: "access-jwt-2", expires_in: 3600 }));

    const result = await client.authenticate("+919876543210");

    expect(result.externalUserId).toBe("auth0|existing-user");
    const patchCall = fetchMock.mock.calls[2];
    expect(patchCall[1].method).toBe("PATCH");
  });

  it("surfaces a specific error mentioning the Password grant type when the token exchange fails", async () => {
    const client = new Auth0ManagementClient(fakeAppConfigService(CONFIGURED_ENV));

    fetchMock
      .mockImplementationOnce(() => jsonResponse({ access_token: "mgmt-token", expires_in: 86400 }))
      .mockImplementationOnce(() => jsonResponse([{ user_id: "auth0|existing-user" }]))
      .mockImplementationOnce(() => jsonResponse({}))
      .mockImplementationOnce(() => jsonResponse({ error: "unauthorized_client" }, 403));

    await expect(client.authenticate("+919876543210")).rejects.toThrow(/Password.*grant type/s);
  });

  it.each([
    [403, 401],
    [429, 503],
    [500, 503],
  ])("turns Auth0's %i on refresh into %i, so only a refused token ends the session", async (auth0Status, status) => {
    const client = new Auth0ManagementClient(fakeAppConfigService(CONFIGURED_ENV));
    fetchMock.mockImplementationOnce(() => jsonResponse({}, auth0Status));
    await expect(client.refreshTokens("refresh-jwt")).rejects.toMatchObject({ status });
  });

  describe("verifyAccessToken", () => {
    it("validates a real RS256 token against a self-hosted JWKS server, proving the verification logic without a live Auth0 tenant", async () => {
      const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
      const kid = "test-key-1";

      const token = jwt.sign({ sub: "auth0|abc123", phoneNumber: "+919876543210" }, privateKey, {
        algorithm: "RS256",
        keyid: kid,
        audience: CONFIGURED_ENV.AUTH0_AUDIENCE,
        issuer: `https://${CONFIGURED_ENV.AUTH0_DOMAIN}/`,
        expiresIn: "1h",
      });

      const client = new Auth0ManagementClient(fakeAppConfigService(CONFIGURED_ENV));
      // Replace the lazily-constructed jwks-rsa client with one backed by our
      // in-memory keypair instead of a real HTTPS call to Auth0.
      (client as unknown as { jwks: unknown }).jwks = {
        getSigningKey: async (requestedKid: string) => {
          expect(requestedKid).toBe(kid);
          return { getPublicKey: () => publicKey.export({ type: "spki", format: "pem" }).toString() };
        },
      };

      const claims = await client.verifyAccessToken(token);
      expect(claims.sub).toBe("auth0|abc123");
      expect(claims.phoneNumber).toBe("+919876543210");
    });

    it("rejects a token signed by an untrusted key", async () => {
      const { privateKey: untrustedKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
      const { publicKey: trustedPublicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

      const token = jwt.sign({ sub: "auth0|abc123" }, untrustedKey, {
        algorithm: "RS256",
        keyid: "test-key-1",
        audience: CONFIGURED_ENV.AUTH0_AUDIENCE,
        issuer: `https://${CONFIGURED_ENV.AUTH0_DOMAIN}/`,
        expiresIn: "1h",
      });

      const client = new Auth0ManagementClient(fakeAppConfigService(CONFIGURED_ENV));
      (client as unknown as { jwks: unknown }).jwks = {
        getSigningKey: async () => ({
          getPublicKey: () => trustedPublicKey.export({ type: "spki", format: "pem" }).toString(),
        }),
      };

      await expect(client.verifyAccessToken(token)).rejects.toThrow(/Invalid or expired session/);
    });

    it("rejects a token with the wrong audience", async () => {
      const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
      const token = jwt.sign({ sub: "auth0|abc123" }, privateKey, {
        algorithm: "RS256",
        keyid: "test-key-1",
        audience: "https://someone-elses-api.test",
        issuer: `https://${CONFIGURED_ENV.AUTH0_DOMAIN}/`,
        expiresIn: "1h",
      });

      const client = new Auth0ManagementClient(fakeAppConfigService(CONFIGURED_ENV));
      (client as unknown as { jwks: unknown }).jwks = {
        getSigningKey: async () => ({ getPublicKey: () => publicKey.export({ type: "spki", format: "pem" }).toString() }),
      };

      await expect(client.verifyAccessToken(token)).rejects.toThrow(/Invalid or expired session/);
    });
  });
});
