import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, cachedUser, storeUser } from "./api";
import type { User } from "./types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  authenticated: boolean;
  login: (username: string, password: string) => Promise<User>;
  register: (payload: {
    username: string;
    email: string;
    display_name: string;
    password: string;
    password_confirm: string;
  }) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => cachedUser());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!cachedUser()) {
      setLoading(false);
      return;
    }
    api.auth
      .me()
      .then((fresh) => {
        setUser(fresh);
        storeUser(fresh);
      })
      .catch(() => {
        api.auth.logout();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (username: string, password: string) => {
    const next = await api.auth.login(username, password);
    setUser(next);
    return next;
  };

  const register = async (payload: Parameters<typeof api.auth.register>[0]) => {
    const created = await api.auth.register(payload);
    const next = await api.auth.login(payload.username, payload.password);
    setUser(next);
    return next;
  };

  const logout = () => {
    api.auth.logout();
    setUser(null);
  };

  const refreshUser = async () => {
    const fresh = await api.auth.me();
    setUser(fresh);
    storeUser(fresh);
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, authenticated: !!user, login, register, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth doit être utilisé dans AuthProvider");
  return context;
}
