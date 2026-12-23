import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api, getToken, setToken } from "../lib/api";
import type { User } from "../types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  updateUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const USER_CACHE_KEY = "authUser";

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as User) : null;
  } catch {
    return null;
  }
}

function cacheUser(user: User | null) {
  try {
    if (user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    // Storage can be unavailable/full; the in-memory session still works.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    if (!localStorage.getItem("token")) return null;
    return readCachedUser();
  });
  const [loading, setLoading] = useState(() => {
    if (!localStorage.getItem("token")) return false;
    return !readCachedUser();
  });
  const [sessionExpired, setSessionExpired] = useState(false);

  const updateUser = useCallback(async () => {
    try {
      const { user: u } = await api.get<{ user: User }>("/auth/me");
      cacheUser(u);
      setUser(u);
    } catch {
      // A real 401 is handled centrally in api.ts: it clears the token and
      // dispatches auth:logout. Network / server errors must not log the user
      // out — keep the cached session instead.
      if (!getToken()) {
        cacheUser(null);
        setUser(null);
      }
    }
  }, []);

  // Always listen for 401-driven logouts, including after a fresh login
  // (the provider mounts on /login without a token, so this listener must
  // not depend on whether a token existed at mount time).
  useEffect(() => {
    const handleLogout = () => {
      cacheUser(null);
      setSessionExpired(true);
      setUser(null);
      setLoading(false);
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "token" && !e.newValue) {
        cacheUser(null);
        setUser(null);
        setLoading(false);
      }
    };
    window.addEventListener("auth:logout", handleLogout);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("auth:logout", handleLogout);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | undefined;

    if (!localStorage.getItem("token")) {
      setLoading(false);
      return;
    }

    const verify = async () => {
      try {
        const { user: u } = await api.get<{ user: User }>("/auth/me");
        if (cancelled) return;
        cacheUser(u);
        setUser(u);
        setLoading(false);
      } catch {
        if (cancelled) return;
        if (!getToken()) {
          // Session definitely expired / was rejected with 401.
          cacheUser(null);
          setUser(null);
          setLoading(false);
          return;
        }
        // Still have a token — transient cold start or network failure.
        // Keep the cached user signed in and keep retrying if we have no
        // cached user to render yet.
        const cached = readCachedUser();
        if (cached) {
          setUser(cached);
          setLoading(false);
        } else {
          retryTimer = window.setTimeout(verify, 8000);
        }
      }
    };

    verify();
    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: User }>("/auth/login", { email, password });
    setToken(res.token);
    cacheUser(res.user);
    setSessionExpired(false);
    setUser(res.user);
    setLoading(false);
  };

  const register = async (username: string, email: string, password: string) => {
    const res = await api.post<{ token: string; user: User }>("/auth/register", {
      username,
      email,
      password,
    });
    setToken(res.token);
    cacheUser(res.user);
    setSessionExpired(false);
    setUser(res.user);
    setLoading(false);
  };

  const logout = () => {
    setToken(null);
    cacheUser(null);
    setSessionExpired(false);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, sessionExpired, login, register, logout, updateUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
