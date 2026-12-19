import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  FileText,
  LogOut,
  Moon,
  Settings,
  Shield,
  Sun,
  UserRound,
  WifiOff,
} from 'lucide-react';
import Logo from './Logo';
import NotificationsPanel from './NotificationsPanel';
import InstallPrompt from './InstallPrompt';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { firstName, formatContact, initials, userDisplayName } from '../lib/utils';
import { formatDateRu, todayLocal } from '../lib/date';
import type { NotificationItem, NotificationsResponse } from '../types';

const NAV_ITEMS = [
  { to: '/', label: 'Сегодня', icon: CalendarCheck, end: true },
  { to: '/intakes', label: 'Приёмы', icon: ClipboardList, end: false },
  { to: '/survey', label: 'Опрос', icon: ClipboardCheck, end: false },
  { to: '/analyses', label: 'Анализы', icon: FileText, end: false },
  { to: '/profile', label: 'Профиль', icon: UserRound, end: false },
];

export default function Layout() {
  const { user, settings, logout, updateSettings } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const firstLoad = useRef(true);

  const loadNotifications = useCallback(async (silent = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (!silent) setNotifLoading(true);
    try {
      const data = await api.get<NotificationsResponse>('/notifications?limit=40');
      setNotifications(data.items);
      setUnread(data.unread);
    } catch {
      /* keep the previous list on transient errors */
    } finally {
      if (!silent) setNotifLoading(false);
      firstLoad.current = false;
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadNotifications(true);
    }, 45000);
    const onRefresh = () => void loadNotifications(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadNotifications(true);
    };
    window.addEventListener('vp:notifications-refresh', onRefresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('vp:notifications-refresh', onRefresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadNotifications]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void loadNotifications(true);
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [loadNotifications]);

  // Close the notifications drawer when the route changes.
  useEffect(() => {
    setNotifOpen(false);
  }, [location.pathname]);

  const markRead = useCallback(async (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnread((prev) => Math.max(0, prev - 1));
    try {
      const res = await api.patch<{ ok: boolean; unread: number }>(`/notifications/${id}/read`);
      setUnread(res.unread);
    } catch (err) {
      void loadNotifications(true);
      throw err;
    }
  }, [loadNotifications]);

  const markAllRead = useCallback(async () => {
    const previous = notifications;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnread(0);
    try {
      await api.post('/notifications/read-all');
    } catch (err) {
      setNotifications(previous);
      void loadNotifications(true);
      showToast(api.errorMessage(err), 'error');
    }
  }, [notifications, loadNotifications, showToast]);

  const toggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    try {
      await updateSettings({ theme: next });
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/auth', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const todayLabel = useMemo(() => formatDateRu(todayLocal(), { weekday: true }), [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const isAdmin = user?.role === 'admin';
  const sidebarItems = isAdmin
    ? [...NAV_ITEMS, { to: '/admin', label: 'Администрирование', icon: Shield, end: false }, { to: '/settings', label: 'Настройки', icon: Settings, end: false }]
    : [...NAV_ITEMS, { to: '/settings', label: 'Настройки', icon: Settings, end: false }];

  return (
    <div className="min-h-screen bg-bg text-ink">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 flex-col overflow-hidden bg-gradient-to-b from-forest-600 via-forest-700 to-forest-900 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              'radial-gradient(260px 200px at 85% 0%, rgba(52,199,166,0.28), transparent 70%), radial-gradient(240px 200px at 0% 100%, rgba(255,176,32,0.12), transparent 70%)',
          }}
          aria-hidden="true"
        />
        <div className="relative px-6 pb-5 pt-7">
          <NavLink to="/" className="inline-flex rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-300">
            <Logo variant="light" />
          </NavLink>
          <p className="mt-2.5 text-[13px] leading-relaxed text-white/65">Спокойный помощник в заботе о себе каждый день</p>
        </div>

        <nav className="relative flex-1 overflow-y-auto px-3.5 py-2" aria-label="Основная навигация">
          <ul className="space-y-1">
            {sidebarItems.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `group relative flex min-h-[46px] items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[14.5px] font-semibold transition ${
                      isActive
                        ? 'bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'text-white/70 hover:bg-white/[0.08] hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-mint-300 transition-opacity ${
                          isActive ? 'opacity-100' : 'opacity-0'
                        }`}
                        aria-hidden="true"
                      />
                      <Icon className="h-[19px] w-[19px] shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span className="truncate">{label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="relative m-3.5 rounded-3xl bg-white/[0.08] p-3.5 ring-1 ring-white/10">
          <div className="flex items-center gap-3">
            {user?.avatar ? (
              <img src={user.avatar} alt="" className="h-11 w-11 shrink-0 rounded-2xl object-cover ring-2 ring-white/20" />
            ) : (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-mint-400/25 font-display text-sm font-bold text-white ring-1 ring-white/15">
                {initials(user?.name, user?.contact)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-white">{userDisplayName(user)}</p>
              <p className="truncate text-xs text-white/60">{formatContact(user?.contact || '', user?.contactType)}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <NavLink
              to="/profile"
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white/90 transition hover:bg-white/15"
            >
              <UserRound className="h-4 w-4" aria-hidden="true" />
              Профиль
            </NavLink>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white/90 transition hover:bg-white/15 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {loggingOut ? 'Выходим…' : 'Выйти'}
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-col lg:pl-72">
        {/* Mobile header */}
        <header className="safe-top sticky top-0 z-30 bg-forest text-white shadow-[0_6px_20px_-12px_rgba(14,51,42,0.7)] lg:hidden">
          <div className="flex h-14 items-center justify-between gap-1 pl-4 pr-2">
            <NavLink to="/" aria-label="VitaPulse — на главную" className="inline-flex min-w-0 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-300">
              <Logo variant="light" className="gap-2 [&>svg]:h-8 [&>svg]:w-8 [&>span]:text-[19px]" />
            </NavLink>
            <div className="flex items-center gap-0.5 text-white">
              {isAdmin && (
                <NavLink
                  to="/admin"
                  aria-label="Администрирование"
                  className={({ isActive }) =>
                    `icon-btn ${isActive ? 'bg-white/15 text-white' : 'text-white/85 hover:bg-white/10'}`
                  }
                >
                  <Shield className="h-5 w-5" />
                </NavLink>
              )}
              <button
                type="button"
                onClick={() => void toggleTheme()}
                aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
                className="icon-btn text-white/85 hover:bg-white/10"
              >
                {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </button>
              <NavLink
                to="/settings"
                aria-label="Настройки"
                className={({ isActive }) =>
                  `icon-btn ${isActive ? 'bg-white/15 text-white' : 'text-white/85 hover:bg-white/10'}`
                }
              >
                <Settings className="h-5 w-5" />
              </NavLink>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(true);
                  if (firstLoad.current || notifications.length === 0) void loadNotifications();
                  else void loadNotifications(true);
                }}
                aria-label={`Уведомления${unread > 0 ? `, непрочитанных: ${unread}` : ''}`}
                className="icon-btn relative text-white/85 hover:bg-white/10"
              >
                <Bell className="h-5 w-5" />
                {unread > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-citrus px-1 text-[10px] font-extrabold leading-none text-[#14201C] ring-2 ring-forest">
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Desktop top bar */}
        <div className="sticky top-0 z-20 hidden h-16 items-center justify-between gap-4 border-b border-line/50 bg-bg/85 px-8 backdrop-blur lg:flex">
          <p className="truncate text-sm font-semibold text-muted">
            {user ? `Здравствуйте, ${firstName(user.name, user.contact)}!` : ''}
            <span className="mx-2 text-line">•</span>
            <span className="font-medium text-ink/80 first-letter:uppercase">{todayLabel}</span>
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
              className="icon-btn text-muted hover:text-ink"
              title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setNotifOpen(true);
                void loadNotifications();
              }}
              aria-label={`Уведомления${unread > 0 ? `, непрочитанных: ${unread}` : ''}`}
              className="icon-btn relative text-muted hover:text-ink"
              title="Уведомления"
            >
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-citrus px-1 text-[10px] font-extrabold leading-none text-[#14201C] ring-2 ring-bg">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
          </div>
        </div>

        <main className="mx-auto w-full min-w-0 max-w-[1240px] flex-1 px-4 pb-28 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pb-12 lg:pt-7">
          {!online && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-2xl border border-citrus-400/50 bg-citrus-50 px-4 py-3 text-sm font-medium text-[#7A4E00] dark:bg-citrus-400/10 dark:text-citrus-200"
            >
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Нет подключения к интернету. Показаны сохранённые данные — изменения можно будет внести, когда связь вернётся.</span>
            </div>
          )}
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Основная навигация"
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-surface/95 shadow-[0_-10px_30px_-18px_rgba(20,32,28,0.35)] backdrop-blur lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-5 px-1.5 pb-1 pt-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex min-h-[54px] select-none flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 text-[11px] font-semibold leading-none transition ${
                    isActive ? 'text-forest dark:text-mint-300' : 'text-muted hover:text-ink'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex h-7 w-12 items-center justify-center rounded-full transition ${
                        isActive ? 'bg-mint-50 dark:bg-mint-400/15' : 'bg-transparent'
                      }`}
                    >
                      <Icon className="h-[21px] w-[21px]" strokeWidth={isActive ? 2.3 : 1.9} aria-hidden="true" />
                    </span>
                    <span className="max-w-full truncate">{label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <InstallPrompt />

      <NotificationsPanel
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        items={notifications}
        loading={notifLoading}
        unread={unread}
        onMarkRead={markRead}
        onMarkAllRead={markAllRead}
      />
    </div>
  );
}
