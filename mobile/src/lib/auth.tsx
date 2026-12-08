import { ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setToken, setUnauthorisedHandler } from './api';
import { storage } from './storage';

export type Profile = {
  id: string;
  email: string;
  name: string;
  weeklyBudgetPence: number;
  shoppingTripsPerWeek: number;
  mealsPerDay: number;
  preferredChain: string | null;
  cookOnceEatTwice: boolean;
  diet: string;
  allergies: string[];
  healthConsent: boolean;
};

type AuthState = {
  ready: boolean;
  user: Profile | null;
  logIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  logOut: () => Promise<void>;
  setUser: (p: Profile) => void;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<Profile | null>(null);

  const logOut = useCallback(async () => {
    setToken(null);
    setUser(null);
    await storage.clearAll();
  }, []);

  useEffect(() => {
    setUnauthorisedHandler(() => {
      logOut();
    });
    (async () => {
      const t = await storage.get('scran.token');
      if (t) {
        setToken(t);
        try {
          const { user: me } = await api<{ user: Profile }>('/api/auth/me');
          setUser(me);
        } catch (e: any) {
          // Offline with a saved session: keep them in, screens fall back to cached data.
          if (e.status === 0) {
            const cached = await storage.get('scran.user');
            if (cached) setUser(JSON.parse(cached));
          } else {
            await logOut();
          }
        }
      }
      setReady(true);
    })();
  }, [logOut]);

  useEffect(() => {
    if (user) storage.set('scran.user', JSON.stringify(user)).catch(() => {});
  }, [user]);

  const finish = async (res: { token: string; user: Profile }) => {
    setToken(res.token);
    await storage.set('scran.token', res.token);
    setUser(res.user);
  };

  const logIn = async (email: string, password: string) => finish(await api('/api/auth/login', { method: 'POST', body: { email, password } }));
  const signUp = async (name: string, email: string, password: string) => finish(await api('/api/auth/signup', { method: 'POST', body: { name, email, password } }));

  return <Ctx.Provider value={{ ready, user, logIn, signUp, logOut, setUser }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
