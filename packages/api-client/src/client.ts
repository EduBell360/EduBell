/// Thin typed fetch wrapper consumed by the mobile app (and, later, the admin
/// web app). Deliberately has no knowledge of how the auth token is persisted —
/// callers supply a `getAccessToken` function (mobile wires this to
/// expo-secure-store in Part 11; admin wires it to its own session in Part 29).

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
    message?: string,
  ) {
    super(message ?? `API request failed with status ${status}`);
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  getAccessToken?: () => Promise<string | null>;
  /// Called once when a request comes back 401 — e.g. to refresh the access
  /// token from a stored refresh token. Returning a new token retries the
  /// original request once with it; returning null/undefined lets the 401
  /// surface as a normal ApiError (e.g. the refresh attempt itself failed).
  /// Without this option every 401 just throws, same as before.
  onUnauthorized?: () => Promise<string | null | undefined>;
}

export class ApiClient {
  constructor(private readonly options: ApiClientOptions) {}

  private async request<T>(path: string, init: RequestInit = {}, isRetry = false): Promise<T> {
    const token = await this.options.getAccessToken?.();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${this.options.baseUrl}${path}`, {
      ...init,
      headers,
    });

    const isJson = response.headers.get("content-type")?.includes("application/json");
    const body = isJson ? await response.json().catch(() => undefined) : undefined;

    if (!response.ok) {
      if (response.status === 401 && !isRetry && this.options.onUnauthorized) {
        const refreshedToken = await this.options.onUnauthorized();
        if (refreshedToken) {
          return this.request<T>(path, init, true);
        }
      }
      throw new ApiError(response.status, body);
    }

    return body as T;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: "GET" });
  }

  post<T>(path: string, data?: unknown): Promise<T> {
    return this.request<T>(path, { method: "POST", body: data ? JSON.stringify(data) : undefined });
  }

  patch<T>(path: string, data?: unknown): Promise<T> {
    return this.request<T>(path, { method: "PATCH", body: data ? JSON.stringify(data) : undefined });
  }

  put<T>(path: string, data?: unknown): Promise<T> {
    return this.request<T>(path, { method: "PUT", body: data ? JSON.stringify(data) : undefined });
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: "DELETE" });
  }
}
