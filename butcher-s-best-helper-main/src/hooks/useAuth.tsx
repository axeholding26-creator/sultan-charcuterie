import { useEffect, useState, useCallback } from "react";
import { getStoredUser, clearAuth, type AuthUser } from "@/lib/api";

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());

  useEffect(() => {
    const sync = () => setUser(getStoredUser());
    window.addEventListener("auth-changed", sync);
    return () => window.removeEventListener("auth-changed", sync);
  }, []);

  const signOut = useCallback(() => {
    clearAuth();
    setUser(null);
    window.location.href = "/login";
  }, []);

  const refreshUser = useCallback(() => {
    setUser(getStoredUser());
  }, []);

  return {
    user,
    session: user ? { user, access_token: localStorage.getItem("auth_token") } : null,
    loading: false,
    signOut,
    refreshUser,
    isAuthenticated: !!user,
  };
}
