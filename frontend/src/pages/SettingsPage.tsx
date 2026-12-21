import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BellOff,
  BellRing,
  Check,
  Clock,
  Globe,
  Info,
  Languages,
  Loader2,
  Lock,
  Moon,
  Save,
  Send,
  Smartphone,
  Sun,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import Toggle from '../components/Toggle';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import {
  disablePush,
  enablePush,
  getCurrentSubscription,
  isPushSupported,
  notificationPermission,
} from '../lib/push';
import { cn } from '../lib/utils';
import type { PushTestResult, Theme, UserSettings } from '../types';

type PermissionState = NotificationPermission | 'unsupported';

interface PushState {
  supported: boolean;
  permission: PermissionState;
  subscribed: boolean;
  serverCount: number;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise
      .then((value) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

export default function SettingsPage() {
  const { settings, updateSettings } = useAuth();
  const { showToast } = useToast();

  /* ------------------------------- Reminders ------------------------------- */
  const [defaultReminderTime, setDefaultReminderTime] = useState(settings?.defaultReminderTime || '09:00');
  const [repeatMissed, setRepeatMissed] = useState(settings?.repeatMissed ?? true);
  const [repeatDelayMin, setRepeatDelayMin] = useState(String(settings?.repeatDelayMin ?? 45));
  const [quietEnabled, setQuietEnabled] = useState(!!(settings?.quietStart && settings?.quietEnd));
  const [quietStart, setQuietStart] = useState(settings?.quietStart || '23:00');
  const [quietEnd, setQuietEnd] = useState(settings?.quietEnd || '07:00');
  const [errors, setErrors] = useState<{ delay?: string; quiet?: string; form?: string }>({});
  const [savingReminders, setSavingReminders] = useState(false);

  /* --------------------------------- Push --------------------------------- */
  const [push, setPush] = useState<PushState>({
    supported: false,
    permission: 'unsupported',
    subscribed: false,
    serverCount: 0,
  });
  const [pushLoading, setPushLoading] = useState(true);
  const [pushBusy, setPushBusy] = useState<'enable' | 'disable' | 'test' | null>(null);

  /* -------------------------------- Theme --------------------------------- */
  const [themeBusy, setThemeBusy] = useState<Theme | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Sync the reminder form with settings loaded/updated elsewhere.
  useEffect(() => {
    if (!settings) return;
    setDefaultReminderTime(settings.defaultReminderTime);
    setRepeatMissed(settings.repeatMissed);
    setRepeatDelayMin(String(settings.repeatDelayMin));
    const hasQuiet = !!(settings.quietStart && settings.quietEnd);
    setQuietEnabled(hasQuiet);
    if (hasQuiet) {
      setQuietStart(settings.quietStart as string);
      setQuietEnd(settings.quietEnd as string);
    }
  }, [
    settings?.defaultReminderTime,
    settings?.repeatMissed,
    settings?.repeatDelayMin,
    settings?.quietStart,
    settings?.quietEnd,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshPush = useCallback(async () => {
    const supported = isPushSupported();
    if (!supported) {
      if (mountedRef.current) {
        setPush({ supported: false, permission: notificationPermission(), subscribed: false, serverCount: 0 });
        setPushLoading(false);
      }
      return;
    }
    const permission = notificationPermission();
    const [subscription, status] = await Promise.all([
      withTimeout(getCurrentSubscription(), 2500, null),
      api
        .get<{ subscribed: boolean; count: number }>('/push/status')
        .catch(() => ({ subscribed: false, count: 0 })),
    ]);
    if (!mountedRef.current) return;
    const hasSubscription = !!subscription;
    const serverCount = status.count || 0;
    setPush({
      supported: true,
      permission,
      subscribed: hasSubscription && (serverCount > 0 || permission === 'granted'),
      serverCount,
    });
    setPushLoading(false);
  }, []);

  useEffect(() => {
    void refreshPush();
  }, [refreshPush]);

  /* ------------------------------- Handlers ------------------------------- */
  const handleSaveReminders = async (event: FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    const delay = Number(repeatDelayMin);
    if (!/^\d+$/.test(repeatDelayMin.trim()) || !Number.isInteger(delay) || delay < 5 || delay > 180) {
      next.delay = 'Укажите целое число минут от 5 до 180';
    }
    if (quietEnabled && (!quietStart || !quietEnd)) {
      next.quiet = 'Укажите начало и окончание тихих часов';
    } else if (quietEnabled && quietStart === quietEnd) {
      next.quiet = 'Начало и окончание тихих часов не должны совпадать';
    }
    if (!defaultReminderTime) next.form = 'Укажите время напоминаний по умолчанию';
    setErrors(next);
    if (Object.keys(next).length) return;

    const patch: Partial<UserSettings> = {
      defaultReminderTime,
      repeatMissed,
      repeatDelayMin: delay,
      quietStart: quietEnabled ? quietStart : null,
      quietEnd: quietEnabled ? quietEnd : null,
    };
    setSavingReminders(true);
    try {
      await updateSettings(patch);
      if (!mountedRef.current) return;
      showToast('Настройки напоминаний сохранены');
    } catch (err) {
      if (mountedRef.current) setErrors({ form: api.errorMessage(err) });
    } finally {
      if (mountedRef.current) setSavingReminders(false);
    }
  };

  const handleEnablePush = async () => {
    if (pushBusy) return;
    setPushBusy('enable');
    try {
      await enablePush();
      if (!mountedRef.current) return;
      showToast('Уведомления включены — теперь напоминания придут вовремя');
    } catch (err) {
      showToast((err as Error)?.message || 'Не удалось включить уведомления', 'error');
    } finally {
      await refreshPush();
      if (mountedRef.current) setPushBusy(null);
    }
  };

  const handleDisablePush = async () => {
    if (pushBusy) return;
    setPushBusy('disable');
    try {
      await disablePush();
      if (!mountedRef.current) return;
      showToast('Уведомления выключены на этом устройстве', 'info');
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      await refreshPush();
      if (mountedRef.current) setPushBusy(null);
    }
  };

  const handleTestPush = async () => {
    if (pushBusy) return;
    setPushBusy('test');
    try {
      const res = await api.post<PushTestResult>('/push/test');
      window.dispatchEvent(new CustomEvent('vp:notifications-refresh'));
      if (res.push.sent > 0) {
        showToast(`Тестовое уведомление отправлено (доставлено на устройств: ${res.push.sent})`);
      } else if (res.push.total === 0) {
        showToast('Уведомление появилось в приложении (колокольчик), но push-подписка не найдена — включите уведомления.', 'info');
      } else {
        showToast('Уведомление создано в приложении, но доставка push не удалась. Проверьте разрешения браузера.', 'info');
      }
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      await refreshPush();
      if (mountedRef.current) setPushBusy(null);
    }
  };

  const handleTheme = async (next: Theme) => {
    if (themeBusy || settings?.theme === next) return;
    setThemeBusy(next);
    try {
      await updateSettings({ theme: next });
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setThemeBusy(null);
    }
  };

  if (!settings) return null;

  const currentTheme = settings.theme;

  return (
    <div>
      <PageIntro
        title="Настройки"
        subtitle="Напоминания, тихие часы, тема и язык. Всё можно изменить в любой момент — изменения сохраняются в вашем профиле."
      />

      <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-2 lg:gap-6">
        {/* Left column: push + reminders */}
        <div className="min-w-0 space-y-4 sm:space-y-5">
          {/* Push notifications */}
          <section className="card p-4 sm:p-6" aria-label="Push-уведомления">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-citrus-50 text-citrus-600 dark:bg-citrus-400/15 dark:text-citrus-300">
                <BellRing className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="section-title">Push-уведомления</h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
                  Напоминания о приёмах, повтор при пропуске, новости о курсе, готовый отчёт и загруженные PDF — даже если вкладка закрыта.
                </p>
              </div>
            </div>

            <div className="mt-4">
              {pushLoading ? (
                <div className="flex items-center gap-2 rounded-2xl bg-surface2/60 px-4 py-3 text-sm text-muted">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Проверяем доступность уведомлений…
                </div>
              ) : !push.supported ? (
                <div className="flex items-start gap-2.5 rounded-2xl border border-line/70 bg-surface2/50 px-4 py-3.5 text-[13px] leading-relaxed text-muted">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {push.permission === 'unsupported'
                      ? 'Этот браузер не поддерживает push-уведомления. Уведомления по-прежнему будут появляться в приложении — в колокольчике.'
                      : 'Push-уведомления работают только по защищённому соединению (HTTPS) или на localhost. Откройте VitaPulse по HTTPS, чтобы включить их.'}
                  </span>
                </div>
              ) : push.permission === 'denied' ? (
                <div className="flex items-start gap-2.5 rounded-2xl border border-citrus-400/45 bg-citrus-50 px-4 py-3.5 text-[13px] leading-relaxed text-citrus-700 dark:bg-citrus-400/10 dark:text-citrus-200">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Уведомления заблокированы в настройках браузера для этого сайта. Разрешите их в настройках сайта (значок замка в адресной строке) и обновите страницу —
                    мы не сможем показать запрос повторно.
                  </span>
                </div>
              ) : push.subscribed ? (
                <div className="rounded-2xl border border-mint-400/45 bg-mint-50/70 p-4 dark:bg-mint-400/[0.08]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-forest px-3 py-1 text-xs font-bold text-white">
                      <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
                      Уведомления включены
                    </span>
                    <span className="text-xs text-muted">
                      {push.serverCount > 0
                        ? `Подписок на устройствах: ${push.serverCount}`
                        : 'Подписка активна в этом браузере'}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => void handleTestPush()}
                      disabled={pushBusy !== null}
                      className="btn btn-primary btn-sm min-h-[44px] flex-1"
                    >
                      {pushBusy === 'test' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      Проверить уведомление
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDisablePush()}
                      disabled={pushBusy !== null}
                      className="btn btn-outline btn-sm min-h-[44px] flex-1"
                    >
                      {pushBusy === 'disable' ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellOff className="h-4 w-4" />}
                      Выключить
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-line/70 bg-surface2/40 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-surface px-3 py-1 text-xs font-bold text-muted">
                      <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Сейчас выключены
                    </span>
                    <span className="text-xs text-muted">Разрешение браузера: {push.permission === 'granted' ? 'разрешено' : 'ещё не запрашивалось'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleEnablePush()}
                    disabled={pushBusy !== null}
                    className="btn btn-cta mt-3 w-full"
                  >
                    {pushBusy === 'enable' ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
                    {pushBusy === 'enable' ? 'Подключаем…' : 'Включить уведомления'}
                  </button>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Браузер спросит разрешение. Мы отправляем только полезные напоминания и не беспокоим в тихие часы.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                На iPhone push работают в Safari 16.4+, если сначала добавить VitaPulse на экран «Домой». На компьютере и Android достаточно разрешить уведомления в браузере.
              </span>
            </div>
          </section>

          {/* Reminder settings */}
          <section className="card p-4 sm:p-6" aria-label="Настройки напоминаний">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-mint-200">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="section-title">Напоминания и тихие часы</h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
                  Время приёма у каждого расписания своё. Здесь — общие правила: повтор при пропуске, служебные напоминания и тихие часы.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveReminders} noValidate className="mt-5 space-y-5">
              {errors.form && (
                <div
                  role="alert"
                  className="rounded-2xl border border-citrus-500/45 bg-citrus-400/10 px-4 py-3 text-sm font-medium leading-relaxed text-citrus-700 dark:text-citrus-300"
                >
                  {errors.form}
                </div>
              )}

              <div>
                <label htmlFor="set-default-time" className="label">
                  Время напоминаний по умолчанию
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="set-default-time"
                    type="time"
                    value={defaultReminderTime}
                    onChange={(e) => setDefaultReminderTime(e.target.value)}
                    className="input w-[150px]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {['09:00', '12:00', '19:00'].map((time) => (
                      <button
                        key={time}
                        type="button"
                        onClick={() => setDefaultReminderTime(time)}
                        className={cn(
                          'chip !min-h-[36px]',
                          defaultReminderTime === time && '!border-forest !bg-forest-50 !text-forest-700 dark:!bg-forest-400/15 dark:!text-mint-200',
                        )}
                      >
                        {time}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="hint mt-1.5">
                  Используется для служебных уведомлений — например, о скором завершении курса. Время самих приёмов задаётся в расписании.
                </p>
              </div>

              <div className="rounded-2xl border border-line/70 bg-surface2/40 p-4">
                <Toggle
                  id="set-repeat-missed"
                  checked={repeatMissed}
                  onChange={setRepeatMissed}
                  label="Повторять напоминание о пропуске"
                  description="Если приём не отмечен вовремя, придёт мягкое напоминание — без упрёков и тревожных слов."
                />
                {repeatMissed && (
                  <div className="mt-3.5 border-t border-line/60 pt-3.5">
                    <label htmlFor="set-repeat-delay" className="label">
                      Напомнить о пропуске через
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <input
                          id="set-repeat-delay"
                          type="number"
                          inputMode="numeric"
                          min={5}
                          max={180}
                          step={5}
                          value={repeatDelayMin}
                          onChange={(e) => {
                            setRepeatDelayMin(e.target.value);
                            if (errors.delay) setErrors((prev) => ({ ...prev, delay: undefined }));
                          }}
                          className={cn('input w-[120px] !pr-12', errors.delay && 'input-error')}
                        />
                        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">мин</span>
                      </div>
                      {[15, 30, 45, 60].map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => {
                            setRepeatDelayMin(String(value));
                            if (errors.delay) setErrors((prev) => ({ ...prev, delay: undefined }));
                          }}
                          className={cn(
                            'chip !min-h-[36px]',
                            repeatDelayMin === String(value) && '!border-forest !bg-forest-50 !text-forest-700 dark:!bg-forest-400/15 dark:!text-mint-200',
                          )}
                        >
                          {value} мин
                        </button>
                      ))}
                    </div>
                    {errors.delay ? (
                      <p role="alert" className="mt-1.5 text-xs font-medium text-citrus-700 dark:text-citrus-300">
                        {errors.delay}
                      </p>
                    ) : (
                      <p className="hint mt-1.5">
                        От 5 до 180 минут. Если не отметить приём и после этого времени, он будет считаться пропущенным, а вы получите напоминание.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-line/70 bg-surface2/40 p-4">
                <Toggle
                  id="set-quiet"
                  checked={quietEnabled}
                  onChange={(next) => {
                    setQuietEnabled(next);
                    if (errors.quiet) setErrors((prev) => ({ ...prev, quiet: undefined }));
                  }}
                  label="Тихие часы"
                  description="В это время push-уведомления не отправляются. Напоминания останутся в приложении, когда вы его откроете."
                />
                {quietEnabled && (
                  <div className="mt-3.5 border-t border-line/60 pt-3.5">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="set-quiet-start" className="mb-1 block text-xs font-semibold text-muted">
                          С
                        </label>
                        <input
                          id="set-quiet-start"
                          type="time"
                          value={quietStart}
                          onChange={(e) => {
                            setQuietStart(e.target.value);
                            if (errors.quiet) setErrors((prev) => ({ ...prev, quiet: undefined }));
                          }}
                          className={cn('input', errors.quiet && 'input-error')}
                        />
                      </div>
                      <div>
                        <label htmlFor="set-quiet-end" className="mb-1 block text-xs font-semibold text-muted">
                          По
                        </label>
                        <input
                          id="set-quiet-end"
                          type="time"
                          value={quietEnd}
                          onChange={(e) => {
                            setQuietEnd(e.target.value);
                            if (errors.quiet) setErrors((prev) => ({ ...prev, quiet: undefined }));
                          }}
                          className={cn('input', errors.quiet && 'input-error')}
                        />
                      </div>
                    </div>
                    {errors.quiet ? (
                      <p role="alert" className="mt-1.5 text-xs font-medium text-citrus-700 dark:text-citrus-300">
                        {errors.quiet}
                      </p>
                    ) : (
                      <p className="hint mt-1.5">Например, с 23:00 до 07:00. Если тихие часы переходят через полночь, это нормально.</p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button type="submit" disabled={savingReminders} className="btn btn-primary w-full sm:w-auto">
                  {savingReminders ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {savingReminders ? 'Сохраняем…' : 'Сохранить настройки'}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Right column: appearance, language, timezone, info */}
        <div className="min-w-0 space-y-4 sm:space-y-5">
          {/* Theme */}
          <section className="card p-4 sm:p-6" aria-label="Оформление">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
                {currentTheme === 'dark' ? <Moon className="h-5 w-5" aria-hidden="true" /> : <Sun className="h-5 w-5" aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="section-title">Тема оформления</h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
                  Тема применяется сразу и запоминается в профиле. По умолчанию — светлая.
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5" role="group" aria-label="Тема оформления">
              {(
                [
                  { value: 'light', label: 'Светлая', hint: 'Cloud и Forest', icon: Sun },
                  { value: 'dark', label: 'Тёмная', hint: 'Мягкий тёмный фон', icon: Moon },
                ] as { value: Theme; label: string; hint: string; icon: typeof Sun }[]
              ).map(({ value, label, hint, icon: Icon }) => {
                const active = currentTheme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => void handleTheme(value)}
                    disabled={themeBusy !== null}
                    className={cn(
                      'relative flex min-h-[92px] flex-col items-start justify-between rounded-2xl border p-3.5 text-left transition disabled:opacity-70',
                      active
                        ? 'border-forest bg-forest-50 shadow-[inset_0_0_0_1px_#1F6F5C] dark:bg-forest-400/15 dark:shadow-[inset_0_0_0_1px_#4A9B84]'
                        : 'border-line bg-surface hover:border-forest/40 hover:bg-surface2/50',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 items-center justify-center rounded-2xl',
                        value === 'light'
                          ? 'bg-citrus-50 text-citrus-600 dark:bg-citrus-400/15 dark:text-citrus-300'
                          : 'bg-forest-50 text-forest dark:bg-forest-400/25 dark:text-mint-200',
                      )}
                    >
                      {themeBusy === value ? <Loader2 className="h-5 w-5 animate-spin" /> : <Icon className="h-5 w-5" aria-hidden="true" />}
                    </span>
                    <span>
                      <span className="flex items-center gap-1.5 text-sm font-bold text-ink">
                        {label}
                        {active && <Check className="h-4 w-4 text-forest dark:text-mint-300" strokeWidth={3} aria-hidden="true" />}
                      </span>
                      <span className="mt-0.5 block text-[11.5px] text-muted">{hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Language & timezone */}
          <section className="card p-4 sm:p-6" aria-label="Язык и часовой пояс">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-mint-200">
                <Globe className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="section-title">Язык и часовой пояс</h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">Расписание и напоминания считаются по вашему местному времени.</p>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="set-language" className="label">
                  Язык интерфейса
                </label>
                <div className="relative">
                  <Languages className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70" aria-hidden="true" />
                  <select id="set-language" value="ru" disabled className="input appearance-none !pl-11">
                    <option value="ru">Русский (RU)</option>
                  </select>
                </div>
                <p className="hint mt-1.5">В этой версии VitaPulse доступен только русский язык. Другие языки появятся позже.</p>
              </div>

              <div>
                <p className="label">Часовой пояс</p>
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-line/70 bg-surface2/40 px-4 py-3">
                  <span className="min-w-0 break-words text-sm font-semibold text-ink">{settings.timezone}</span>
                  <span className="shrink-0 rounded-full border border-line/80 bg-surface px-2.5 py-1 text-[11px] font-semibold text-muted">автоматически</span>
                </div>
                <p className="hint mt-1.5">
                  Часовой пояс определяется по вашему устройству при каждом входе и используется для расписания, серии и уведомлений.
                </p>
              </div>
            </div>
          </section>

          {/* How notifications work */}
          <section className="card p-4 sm:p-6" aria-label="О уведомлениях">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface2 text-forest dark:text-mint-200">
                <Info className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="section-title">Какие уведомления вы получите</h2>
                <ul className="mt-3 space-y-2.5 text-[13.5px] leading-relaxed text-ink/85">
                  {[
                    'Напоминание в назначенное время приёма — если оно включено в карточке приёма.',
                    'Мягкое напоминание о пропуске — с задержкой, которую вы указали выше.',
                    'Курс заканчивается (за 1–3 дня) и завершился — чтобы успеть обсудить продолжение с врачом.',
                    'Отчёт по опросу готов и PDF-анализ загружен — подтверждение в приложении.',
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-mint-400" aria-hidden="true" />
                      <span className="min-w-0">{line}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 rounded-2xl bg-mint-50/70 px-3.5 py-3 text-[12.5px] leading-relaxed text-ink/80 dark:bg-mint-400/[0.08]">
                  Все уведомления также сохраняются в колокольчике в приложении. Если push недоступен или включены тихие часы, вы ничего не пропустите — просто увидите
                  сообщение, когда откроете VitaPulse.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
