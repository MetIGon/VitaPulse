import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../lib/api';
import { useTheme } from './ThemeContext';
import type { AuthResponse, User, UserSettings } from '../types';

interface AuthContextValue {
  user: User | null;
  settings: UserSettings | null;
  loading: boolean;
  login: (contact: string, password: string) => Promise<AuthResponse>;
  register: (contact: string, password: string, confirm: string) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  updateUser: (user: User) => void;
  updateSettings: (patch: Partial<UserSettings>) => Promise<UserSettings>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const applyAuth = useCallback(
    (nextUser: User | null, nextSettings: UserSettings | null) => {
      setUser(nextUser);
      setSettings(nextSettings);
      if (nextSettings?.theme) setTheme(nextSettings.theme);
    },
    [setTheme],
  );

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<AuthResponse>('/auth/me');
      setUser(data.user);
      setSettings(data.settings);
      if (data.settings?.theme) setTheme(data.settings.theme);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      // Keep the current session on temporary/offline errors; only clear it when unauthorized.
      if (status === 401 || status === 403) {
        setUser(null);
        setSettings(null);
      }
    }
  }, [setTheme]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await refresh();
      if (mounted) setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [refresh]);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setSettings(null);
    };
    window.addEventListener('vp:unauthorized', onUnauthorized);
    return () => window.removeEventListener('vp:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(
    async (contact: string, password: string) => {
      const data = await api.post<AuthResponse>('/auth/login', { contact, password });
      applyAuth(data.user, data.settings);
      return data;
    },
    [applyAuth],
  );

  const register = useCallback(
    async (contact: string, password: string, confirm: string) => {
      const data = await api.post<AuthResponse>('/auth/register', { contact, password, confirm });
      applyAuth(data.user, data.settings);
      return data;
    },
    [applyAuth],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* the local session is cleared anyway */
    }
    setUser(null);
    setSettings(null);
  }, []);

  const updateUser = useCallback((nextUser: User) => {
    setUser(nextUser);
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      const previous = settings;
      if (patch.theme) setTheme(patch.theme);
      if (previous) setSettings({ ...previous, ...patch });
      try {
        const data = await api.patch<{ settings: UserSettings }>('/settings', patch);
        setSettings(data.settings);
        if (data.settings.theme) setTheme(data.settings.theme);
        return data.settings;
      } catch (err) {
        if (previous) {
          setSettings(previous);
          setTheme(previous.theme);
        }
        throw err;
      }
    },
    [settings, setTheme],
  );

  const value = useMemo(
    () => ({ user, settings, loading, login, register, logout, refresh, updateUser, updateSettings }),
    [user, settings, loading, login, register, logout, refresh, updateUser, updateSettings],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
