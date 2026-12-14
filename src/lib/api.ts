const BASE = "/api";

let token: string | null = localStorage.getItem("token");

export function setToken(t: string | null) {
  token = t;
  if (t) localStorage.setItem("token", t);
  else localStorage.removeItem("token");
}

export function getToken() {
  return token;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, { ...options, headers });

  const data = await res.json().catch(() => ({}));

  if (res.status === 401) {
    // A failed login/register is not an expired session — show the real
    // server message (e.g. "Invalid credentials") instead of logging out.
    const isAuthAttempt = path === "/auth/login" || path === "/auth/register";
    if (!isAuthAttempt) {
      setToken(null);
      window.dispatchEvent(new Event("auth:logout"));
      throw new Error("Session expired, please log in again");
    }
    throw new Error(data.message || "Invalid credentials");
  }

  if (!res.ok) throw new Error(data.message || "Request failed");
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body ?? {}) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};