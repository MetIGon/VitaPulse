import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  BellRing,
  ClipboardCheck,
  Eye,
  EyeOff,
  FileText,
  Info,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import type { AuthResponse } from '../types';

type Mode = 'login' | 'register';

const FEATURES = [
  {
    icon: BellRing,
    title: 'Расписание и мягкие напоминания',
    text: 'Витамины, минералы, добавки и лекарства — с удобным временем и повтором, если приём пропущен.',
  },
  {
    icon: ClipboardCheck,
    title: 'Короткий опрос и отчёт-подсказка',
    text: 'Без диагнозов и доз: только темы, которые стоит обсудить с врачом.',
  },
  {
    icon: FileText,
    title: 'PDF-анализы всегда под рукой',
    text: 'Загружайте результаты и просматривайте оригиналы с любого устройства.',
  },
];

function validateContact(contact: string): string | null {
  const value = contact.trim();
  if (!value) return 'Укажите e-mail или телефон';
  if (value.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return 'Проверьте, пожалуйста, адрес e-mail';
    return null;
  }
  const digits = value.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return 'Укажите телефон в формате +7 999 123-45-67 или e-mail';
  return null;
}

export default function AuthPage() {
  const { user, loading, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [mode, setMode] = useState<Mode>('login');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState<{ contact?: string; password?: string; confirm?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState<'anna' | 'admin' | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setErrors({});
    setConfirm('');
  }, [mode]);

  if (loading) return null;

  if (user) {
    const target = from && from !== '/auth' ? from : user.onboarded ? '/' : '/onboarding';
    return <Navigate to={target} replace />;
  }

  const goAfterAuth = (data: AuthResponse) => {
    const target = data.user.role === 'admin' ? '/admin' : data.user.onboarded ? from || '/' : '/onboarding';
    navigate(target, { replace: true });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const next: typeof errors = {};
    if (mode === 'register') {
      const contactError = validateContact(contact);
      if (contactError) next.contact = contactError;
    } else if (!contact.trim()) {
      next.contact = 'Укажите e-mail или телефон';
    }
    if (!password) next.password = 'Введите пароль';
    else if (mode === 'register' && password.length < 6) next.password = 'Пароль должен содержать не менее 6 символов';
    else if (mode === 'register' && password.length > 72) next.password = 'Пароль слишком длинный (максимум 72 символа)';
    if (mode === 'register') {
      if (!confirm) next.confirm = 'Повторите пароль';
      else if (confirm !== password) next.confirm = 'Пароли не совпадают';
    }
    setErrors(next);
    if (next.contact) return;
    if (next.password) {
      passwordRef.current?.focus();
      return;
    }
    if (next.confirm) {
      confirmRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const data = mode === 'login' ? await login(contact.trim(), password) : await register(contact.trim(), password, confirm);
      goAfterAuth(data);
    } catch (err) {
      setErrors({ form: api.errorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async (which: 'anna' | 'admin') => {
    if (demoLoading || submitting) return;
    setDemoLoading(which);
    setErrors({});
    try {
      const data =
        which === 'anna'
          ? await login('anna@vitapulse.app', 'Demo1234!')
          : await login('admin@vitapulse.app', 'Admin123!');
      goAfterAuth(data);
    } catch (err) {
      setErrors({ form: api.errorMessage(err) });
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* Brand panel */}
      <aside className="relative isolate overflow-hidden bg-gradient-to-br from-forest-600 via-forest-700 to-forest-900 px-5 pb-8 pt-6 text-white sm:px-8 lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-10">
        <div
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              'radial-gradient(520px 360px at 90% 0%, rgba(52,199,166,0.32), transparent 70%), radial-gradient(460px 320px at 0% 100%, rgba(255,176,32,0.16), transparent 70%)',
          }}
          aria-hidden="true"
        />
        <svg
          viewBox="0 0 600 120"
          className="pointer-events-none absolute -bottom-2 left-0 -z-10 h-28 w-full opacity-[0.16]"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 70 H150 L175 40 L205 100 L235 22 L262 78 L285 58 H360 L385 44 L410 84 L435 36 L460 66 H600"
            fill="none"
            stroke="#7FE3CF"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <div>
          <Logo variant="light" className="[&>svg]:h-11 [&>svg]:w-11 [&>span]:text-2xl" />
          <p className="mt-5 max-w-md font-display text-[22px] font-extrabold leading-snug tracking-tight sm:text-[28px] lg:mt-12 lg:text-[34px]">
            Забота о себе — спокойно, без давления и лишних слов
          </p>
          <p className="mt-2.5 max-w-md text-sm leading-relaxed text-white/75 sm:text-[15px]">
            VitaPulse помогает не забывать о витаминах и назначениях врача, замечать самочувствие и держать анализы в одном месте.
          </p>
        </div>

        <ul className="mt-7 hidden space-y-4 lg:block">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-mint-200 ring-1 ring-white/10">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-[15px] font-bold">{title}</p>
                <p className="mt-0.5 max-w-md text-[13.5px] leading-relaxed text-white/65">{text}</p>
              </div>
            </li>
          ))}
        </ul>

        <p className="mt-7 flex items-start gap-2 text-xs leading-relaxed text-white/55 lg:mt-10">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-mint-300" aria-hidden="true" />
          <span>VitaPulse — личный дневник приёма. Приложение не ставит диагнозы, не назначает дозы и не заменяет консультацию врача.</span>
        </p>
      </aside>

      {/* Form */}
      <main className="flex flex-1 items-start justify-center px-4 pb-10 pt-5 sm:px-6 lg:items-center lg:px-10 lg:py-10">
        <div className="w-full max-w-[430px] animate-fade-up">
          <div className="card p-5 sm:p-7">
            <div className="mb-5">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-mint-600 dark:text-mint-300">
                {mode === 'login' ? 'Рады видеть снова' : 'Начнём с простого'}
              </p>
              <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">
                {mode === 'login' ? 'Вход в VitaPulse' : 'Создайте аккаунт'}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                {mode === 'login'
                  ? 'Войдите по e-mail или телефону — сессия сохранится на 30 дней.'
                  : 'Достаточно e-mail или телефона и пароля. Это займёт меньше минуты.'}
              </p>
            </div>

            {/* Mode switch */}
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-2xl bg-surface2 p-1" role="tablist" aria-label="Вход или регистрация">
              {(
                [
                  { value: 'login', label: 'Вход' },
                  { value: 'register', label: 'Регистрация' },
                ] as { value: Mode; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={mode === tab.value}
                  onClick={() => setMode(tab.value)}
                  className={cn(
                    'min-h-[44px] rounded-xl text-sm font-bold transition',
                    mode === tab.value ? 'bg-surface text-forest shadow-card dark:text-mint-200' : 'text-muted hover:text-ink',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {errors.form && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#C46A55]/40 bg-[#C46A55]/10 px-3.5 py-3 text-sm font-medium leading-relaxed text-[#9A4433] dark:text-[#F0A493]"
              >
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errors.form}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label htmlFor="auth-contact" className="label">
                  E-mail или телефон
                </label>
                <div className="relative">
                  <UserRound
                    className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-contact"
                    name="username"
                    type="text"
                    inputMode="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={contact}
                    onChange={(e) => {
                      setContact(e.target.value);
                      if (errors.contact || errors.form) setErrors((prev) => ({ ...prev, contact: undefined, form: undefined }));
                    }}
                    placeholder="anna@vitapulse.app или +7 999 123-45-67"
                    aria-invalid={!!errors.contact}
                    aria-describedby={errors.contact ? 'auth-contact-error' : undefined}
                    className={cn('input !pl-11', errors.contact && 'input-error')}
                  />
                </div>
                {errors.contact && (
                  <p id="auth-contact-error" role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                    {errors.contact}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="label">
                    Пароль
                  </label>
                  {mode === 'register' && <span className="mb-1.5 text-xs text-muted">минимум 6 символов</span>}
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70"
                    aria-hidden="true"
                  />
                  <input
                    ref={passwordRef}
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errors.password || errors.form) setErrors((prev) => ({ ...prev, password: undefined, form: undefined }));
                    }}
                    placeholder={mode === 'login' ? 'Ваш пароль' : 'Придумайте пароль'}
                    aria-invalid={!!errors.password}
                    aria-describedby={errors.password ? 'auth-password-error' : undefined}
                    className={cn('input !pl-11 !pr-12', errors.password && 'input-error')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                    title={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                    className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-muted transition hover:bg-surface2 hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                  </button>
                </div>
                {errors.password && (
                  <p id="auth-password-error" role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                    {errors.password}
                  </p>
                )}
              </div>

              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-confirm" className="label">
                    Повторите пароль
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70"
                      aria-hidden="true"
                    />
                    <input
                      ref={confirmRef}
                      id="auth-confirm"
                      name="confirm-password"
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirm}
                      onChange={(e) => {
                        setConfirm(e.target.value);
                        if (errors.confirm || errors.form) setErrors((prev) => ({ ...prev, confirm: undefined, form: undefined }));
                      }}
                      placeholder="Ещё раз"
                      aria-invalid={!!errors.confirm}
                      aria-describedby={errors.confirm ? 'auth-confirm-error' : undefined}
                      className={cn('input !pl-11 !pr-12', errors.confirm && 'input-error')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      aria-label={showConfirm ? 'Скрыть пароль' : 'Показать пароль'}
                      title={showConfirm ? 'Скрыть пароль' : 'Показать пароль'}
                      className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-muted transition hover:bg-surface2 hover:text-ink"
                    >
                      {showConfirm ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                    </button>
                  </div>
                  {errors.confirm && (
                    <p id="auth-confirm-error" role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                      {errors.confirm}
                    </p>
                  )}
                </div>
              )}

              <button type="submit" disabled={submitting} className="btn btn-primary btn-lg w-full">
                {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
                {mode === 'login' ? 'Войти' : 'Создать аккаунт'}
              </button>
            </form>

            {mode === 'register' && (
              <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Создавая аккаунт, вы соглашаетесь с тем, что VitaPulse — дневник приёма и не заменяет консультацию врача.</span>
              </p>
            )}
          </div>

          {/* Demo access */}
          <div className="mt-4 rounded-3xl border border-line/70 bg-surface/70 p-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-citrus-500" aria-hidden="true" />
              <p className="text-[13px] font-bold text-ink">Демо-доступ</p>
              <span className="text-xs text-muted">— посмотреть сервис без регистрации</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void handleDemo('anna')}
                disabled={demoLoading !== null || submitting}
                className="btn btn-outline btn-sm !min-h-[48px] flex-col !items-start !gap-0.5 !px-3.5 !py-2 text-left"
              >
                <span className="flex w-full items-center justify-between gap-2 text-[13px] font-bold text-ink">
                  <span className="truncate">Анна — демо-пользователь</span>
                  {demoLoading === 'anna' ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-forest" />
                  ) : (
                    <span className="shrink-0 text-[11px] font-semibold text-mint-600 dark:text-mint-300">Войти →</span>
                  )}
                </span>
                <span className="w-full truncate text-[11px] font-normal text-muted">anna@vitapulse.app · Demo1234!</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDemo('admin')}
                disabled={demoLoading !== null || submitting}
                className="btn btn-outline btn-sm !min-h-[48px] flex-col !items-start !gap-0.5 !px-3.5 !py-2 text-left"
              >
                <span className="flex w-full items-center justify-between gap-2 text-[13px] font-bold text-ink">
                  <span className="truncate">Администратор</span>
                  {demoLoading === 'admin' ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-forest" />
                  ) : (
                    <span className="shrink-0 text-[11px] font-semibold text-mint-600 dark:text-mint-300">Войти →</span>
                  )}
                </span>
                <span className="w-full truncate text-[11px] font-normal text-muted">admin@vitapulse.app · Admin123!</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
