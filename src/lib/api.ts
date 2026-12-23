const BASE = "/api";
const TOKEN_KEY = "token";

// Render's free API can take up to a minute to wake from sleep. Auth/GET
// requests retry across that window with a per-attempt timeout so switching
// back to the app never turns a cold start into a forced logout.
const RETRY_WINDOW_MS = 75_000;
const ATTEMPT_TIMEOUT_MS = 25_000;
const MAX_RETRY_DELAY_MS = 8_000;

let token: string | null = localStorage.getItem(TOKEN_KEY);

export function setToken(t: string | null) {
  token = t;
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getToken() {
  return token;
}

function syncToken() {
  token = localStorage.getItem(TOKEN_KEY);
  return token;
}

function isRetryableStatus(status: number) {
  return status === 502 || status === 503 || status === 504;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function serverUnreachableError() {
  return new Error("Unable to reach the server. Please check your connection and try again.");
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isAuthAttempt = path === "/auth/login" || path === "/auth/register";
  const method = (options.method || "GET").toUpperCase();
  // Login is safe to retry (it has no write side effect); other mutations
  // must not be replayed. GETs are safe to retry after a transient failure.
  const canRetry = method === "GET" || path === "/auth/login";
  const requestToken = syncToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (requestToken && !isAuthAttempt) headers.Authorization = `Bearer ${requestToken}`;

  const deadline = Date.now() + RETRY_WINDOW_MS;
  let attempt = 0;

  for (;;) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);

    let res: Response | null = null;
    let transientError = false;
    try {
      res = await fetch(`${BASE}${path}`, {
        ...options,
        headers,
        signal: controller.signal,
      });
    } catch {
      transientError = true;
    } finally {
      clearTimeout(timer);
    }

    if (transientError || (res && isRetryableStatus(res.status))) {
      if (res) await res.text().catch(() => {});
      const online = typeof navigator === "undefined" || navigator.onLine !== false;
      if (canRetry && online && Date.now() < deadline) {
        const delay = Math.min(1000 * Math.pow(2, attempt), MAX_RETRY_DELAY_MS);
        attempt++;
        await wait(delay);
        continue;
      }
      throw transientError ? serverUnreachableError() : new Error("Server is temporarily unavailable. Please try again.");
    }

    if (!res) throw serverUnreachableError();

    const data = await res.json().catch(() => ({}));

    if (res.status === 401) {
      // A failed login/register is not an expired session — show the real
      // server message (e.g. "Invalid credentials") instead of logging out.
      if (!isAuthAttempt) {
        // Only clear the session if this request used the token that is still
        // current. A late 401 from an old request must not wipe out a freshly
        // issued token after the user logs back in.
        if (requestToken && syncToken() === requestToken) {
          setToken(null);
          window.dispatchEvent(new Event("auth:logout"));
        }
        throw new Error("Session expired, please log in again");
      }
      throw new Error(data.message || "Invalid credentials");
    }

    if (!res.ok) throw new Error(data.message || "Request failed");
    return data as T;
  }
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body ?? {}) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};
