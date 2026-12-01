"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { jwtDecode } from "jwt-decode";
import { userAuthTokenRefresh } from "./backend-client-wrapper";

interface User {
  username: string;
  role: string;
  source: string;
  exp: number;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  login: (token: string) => void;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const refreshTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const clearAuth = useCallback(() => {
    localStorage.removeItem("access_token");
    setUser(null);
    if (refreshTimeoutRef.current) {
      clearTimeout(refreshTimeoutRef.current);
      refreshTimeoutRef.current = null;
    }
  }, []);

  const logout = useCallback(() => {
    clearAuth();
    router.push("/login");
  }, [router, clearAuth]);

  const scheduleRefresh = useCallback(
    (decodedToken: User) => {
      if (refreshTimeoutRef.current) {
        clearTimeout(refreshTimeoutRef.current);
      }

      const now = Date.now();
      const expiresAt = decodedToken.exp * 1000;
      const refreshTime = expiresAt - now - 60000;
      const timeoutDelay = Math.max(0, refreshTime);

      refreshTimeoutRef.current = setTimeout(async () => {
        try {
          const { data } = await userAuthTokenRefresh();
          if (data) {
            const newToken = data.access_token;
            localStorage.setItem("access_token", newToken);
            try {
              const decoded = jwtDecode<User>(newToken);
              if (decoded.exp * 1000 < Date.now()) {
                logout();
              } else {
                setUser(decoded);
              }
            } catch {
              logout();
            }
          } else {
            logout();
          }
        } catch {
          logout();
        }
      }, timeoutDelay);
    },
    [logout],
  );

  const login = useCallback(
    (token: string) => {
      localStorage.setItem("access_token", token);
      try {
        const decoded = jwtDecode<User>(token);
        if (decoded.exp * 1000 < Date.now()) {
          logout();
          return;
        }
        setUser(decoded);
      } catch {
        logout();
      }
    },
    [logout],
  );

  useEffect(() => {
    if (user) {
      scheduleRefresh(user);
    }
    return () => {
      if (refreshTimeoutRef.current) {
        clearTimeout(refreshTimeoutRef.current);
      }
    };
  }, [user, scheduleRefresh]);

  useEffect(() => {
    if (!isLoading) {
      const publicRoutes = ["/login"];
      const isPublicRoute = publicRoutes.includes(pathname);

      if (!user && !isPublicRoute) {
        router.push("/login");
      } else if (user && isPublicRoute) {
        if (user.role === "admin") {
          router.push("/dashboard");
        } else {
          router.push("/dashboard/profiles/self");
        }
      }
    }
  }, [user, isLoading, pathname, router]);

  useEffect(() => {
    const hydrate = () => {
      const token = localStorage.getItem("access_token");
      if (token) {
        try {
          const decoded = jwtDecode<User>(token);
          if (decoded.exp * 1000 < Date.now()) {
            logout();
          } else {
            setUser(decoded);
          }
        } catch {
          logout();
        }
      }
      setIsLoading(false);
    };

    const timeoutId = setTimeout(hydrate, 0);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [logout]);

  return (
    <AuthContext.Provider
      value={{ user, isAuthenticated: !!user, login, logout, isLoading }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
