"use client";

import { useEffect, useState } from "react";
import { getApps, initializeApp } from "firebase/app";
import {
  browserSessionPersistence,
  initializeAuth,
  onAuthStateChanged,
  type Auth,
  type User,
} from "firebase/auth";
import type { Provider } from "../lib/providers";

export function useAccount() {
  const [auth, setAuth] = useState<Auth | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [appleServiceId, setAppleServiceId] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    async function start() {
      const response = await fetch("/api/v1/auth/config", {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error();
      const { firebase, providers = [], appleServiceId } = await response.json();
      if (!active) return;
      if (!firebase) return setLoading(false);
      const app = getApps()[0] ?? initializeApp(firebase);
      const instance = initializeAuth(app, { persistence: browserSessionPersistence });
      setProviders(providers);
      setAppleServiceId(appleServiceId);
      setAuth(instance);
      unsubscribe = onAuthStateChanged(instance, (current) => {
        if (!active) return;
        setUser(current);
        setLoading(false);
      });
    }
    start().catch(() => {
      if (active) {
        setUnavailable(true);
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);
  return { user, auth, providers, appleServiceId, loading, unavailable };
}
export type Account = ReturnType<typeof useAccount>;
