export class ClientApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryable: boolean,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

export interface ApiClientOptions {
  /** Absolute origin for Node callers; empty string in the browser (same origin). */
  baseUrl: string;
  /** Node callers have no browser cookie store, so they keep the session cookie here. */
  cookieJar?: { cookie?: string };
  /** Node callers must present the app origin, as a browser would. */
  origin?: string;
}

export class ApiClient {
  private csrf: string | undefined;
  constructor(private readonly opts: ApiClientOptions) {}

  setCsrf(token: string) {
    this.csrf = token;
  }

  async request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const h: Record<string, string> = { ...headers };
    let payload: BodyInit | undefined;
    if (body instanceof Uint8Array) {
      h["content-type"] = "application/octet-stream";
      payload = body as unknown as BodyInit;
    } else if (body !== undefined) {
      h["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }
    if (method !== "GET") {
      if (!this.csrf && !path.startsWith("/auth/challenges") && !path.startsWith("/auth/sessions") && path !== "/auth/session/csrf") {
        await this.refreshCsrf();
      }
      if (this.csrf) h["x-csrf-token"] = this.csrf;
      if (this.opts.origin) h.origin = this.opts.origin;
    }
    if (this.opts.cookieJar?.cookie) h.cookie = this.opts.cookieJar.cookie;
    const res = await fetch(`${this.opts.baseUrl}/api/v1${path}`, { method, headers: h, body: payload, credentials: "same-origin", cache: "no-store" });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie && this.opts.cookieJar) this.opts.cookieJar.cookie = setCookie.split(";")[0];
    if (res.status === 204) return undefined as T;
    const isJson = res.headers.get("content-type")?.includes("application/json");
    if (!res.ok) {
      const err = isJson ? ((await res.json()) as { error?: { code: string; message: string; retryable: boolean; requestId?: string } }).error : undefined;
      throw new ClientApiError(res.status, err?.code ?? "HTTP_ERROR", err?.message ?? `Request failed with ${res.status}`, err?.retryable ?? res.status >= 500, err?.requestId);
    }
    if (!isJson) return new Uint8Array(await res.arrayBuffer()) as T;
    return (await res.json()) as T;
  }

  async refreshCsrf() {
    const r = await this.request<{ csrfToken: string }>("POST", "/auth/session/csrf");
    this.csrf = r.csrfToken;
  }

  get = <T>(path: string) => this.request<T>("GET", path);
  post = <T>(path: string, body?: unknown) => this.request<T>("POST", path, body ?? {});
  patch = <T>(path: string, body?: unknown) => this.request<T>("PATCH", path, body ?? {});
  put = <T>(path: string, body: Uint8Array, headers: Record<string, string>) => this.request<T>("PUT", path, body, headers);
  del = <T>(path: string) => this.request<T>("DELETE", path);
}
