import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearTokens, loadTokens, saveTokens, setSignedOutHandler } from '../api/client';
import type { Me } from '../api/types';
import { connectRealtime, disconnectRealtime } from '../realtime';
import { registerPush } from '../push';

interface AuthState {
  ready: boolean;
  me: Me | null;
  signIn: (tokens: { accessToken: string; refreshToken: string }) => Promise<void>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<Me | null>;
}

const Ctx = createContext<AuthState>(null as any);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);

  const refreshMe = useCallback(async () => {
    try {
      const m = await api<Me>('/me');
      setMe(m);
      return m;
    } catch {
      return null;
    }
  }, []);

  const afterSignIn = useCallback(async () => {
    const m = await refreshMe();
    if (m) {
      connectRealtime();
      registerPush().catch(() => {});
    }
  }, [refreshMe]);

  useEffect(() => {
    setSignedOutHandler(() => {
      disconnectRealtime();
      setMe(null);
    });
    (async () => {
      if (await loadTokens()) await afterSignIn();
      setReady(true);
    })();
  }, [afterSignIn]);

  const signIn = useCallback(async (t: { accessToken: string; refreshToken: string }) => {
    await saveTokens(t);
    await afterSignIn();
  }, [afterSignIn]);

  const signOut = useCallback(async () => {
    disconnectRealtime();
    await clearTokens();
    setMe(null);
  }, []);

  return <Ctx.Provider value={{ ready, me, signIn, signOut, refreshMe }}>{children}</Ctx.Provider>;
}
