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
}

export class ApiClient {
  constructor(private readonly options: ApiClientOptions) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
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
