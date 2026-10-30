import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError } from "./client";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("ApiClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("attaches a bearer token from getAccessToken when provided", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    const client = new ApiClient({ baseUrl: "http://api.test", getAccessToken: async () => "secret-token" });

    await client.get("/parents/me");

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer secret-token");
  });

  it("omits the Authorization header when no token is available", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    const client = new ApiClient({ baseUrl: "http://api.test", getAccessToken: async () => null });

    await client.get("/schools");

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBeUndefined();
  });

  it("sends POST/PATCH bodies as JSON", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "1" }));
    const client = new ApiClient({ baseUrl: "http://api.test" });

    await client.post("/children", { firstName: "Riya" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/children");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ firstName: "Riya" }));
  });

  it("throws ApiError with status and parsed body on a non-2xx response", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ statusCode: 401, message: "Unauthorized" }, 401));
    const client = new ApiClient({ baseUrl: "http://api.test" });

    await expect(client.get("/children")).rejects.toMatchObject({
      status: 401,
      body: { statusCode: 401, message: "Unauthorized" },
    });
    await expect(client.get("/children")).rejects.toBeInstanceOf(ApiError);
  });

  it("retries once with a refreshed token when onUnauthorized resolves one", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ message: "Unauthorized" }, 401))
      .mockResolvedValueOnce(jsonResponse({ id: "1" }));
    let token = "stale-token";
    const client = new ApiClient({
      baseUrl: "http://api.test",
      getAccessToken: async () => token,
      onUnauthorized: async () => {
        token = "fresh-token";
        return token;
      },
    });

    const result = await client.get<{ id: string }>("/children");

    expect(result).toEqual({ id: "1" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer fresh-token");
  });

  it("throws the original 401 when onUnauthorized can't refresh", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "Unauthorized" }, 401));
    const client = new ApiClient({
      baseUrl: "http://api.test",
      getAccessToken: async () => "stale-token",
      onUnauthorized: async () => null,
    });

    await expect(client.get("/children")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not attempt to parse a non-JSON response body", async () => {
    // No content-type header at all (as a real 204 No Content would send) —
    // exercises the same "skip JSON parsing" branch without hitting
    // undici's stricter null-body-status Response constructor validation.
    fetchMock.mockResolvedValueOnce(new Response("", { status: 200 }));
    const client = new ApiClient({ baseUrl: "http://api.test" });

    const result = await client.delete("/events/1");
    expect(result).toBeUndefined();
  });
});
