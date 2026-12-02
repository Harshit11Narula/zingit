import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, getToken, setToken, type Me } from "./api";

type AuthState = {
  me: Me | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  registerCompany: (body: {
    companyName: string;
    email: string;
    password: string;
    name?: string;
    gstin?: string;
    pan?: string;
    billingAddress?: string;
    contactPhone?: string;
  }) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    setToken(null);
    setMe(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) return;
    const next = await api.auth.me();
    setMe(next);
  }, []);

  useEffect(() => {
    const onLogout = () => logout();
    window.addEventListener("auth:logout", onLogout);
    return () => window.removeEventListener("auth:logout", onLogout);
  }, [logout]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getToken()) {
        setLoading(false);
        return;
      }
      try {
        const next = await api.auth.me();
        if (!cancelled) setMe(next);
      } catch {
        if (!cancelled) {
          setToken(null);
          setMe(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.auth.login({ email, password });
    setToken(res.token);
    setMe({ user: res.user, memberships: res.memberships, company: res.company, companyRole: res.companyRole });
  }, []);

  const registerCompany = useCallback(async (body: Parameters<AuthState["registerCompany"]>[0]) => {
    const res = await api.auth.registerCompany(body);
    setToken(res.token);
    setMe({ user: res.user, memberships: res.memberships, company: res.company, companyRole: res.companyRole });
  }, []);

  const value = useMemo(
    () => ({ me, loading, login, registerCompany, logout, refresh }),
    [me, loading, login, registerCompany, logout, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
