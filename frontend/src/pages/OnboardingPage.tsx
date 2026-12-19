import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  HeartHandshake,
  Loader2,
  LogOut,
  Plus,
  Sparkles,
  UserRound,
} from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { GENDER_LABELS, GOAL_OPTIONS } from '../lib/constants';
import { cn } from '../lib/utils';
import type { Gender, GoalKey, User } from '../types';

const STEPS = [
  { key: 'about', label: 'О себе' },
  { key: 'goals', label: 'Цели' },
  { key: 'done', label: 'Готово' },
];

export default function OnboardingPage() {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [name, setName] = useState(user?.name || '');
  const [gender, setGender] = useState<Gender>(user?.gender || 'unspecified');
  const [age, setAge] = useState(user?.age ? String(user.age) : '');
  const [goals, setGoals] = useState<GoalKey[]>(user?.goals || []);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (user?.onboarded) return <Navigate to="/" replace />;

  const toggleGoal = (goal: GoalKey) => {
    setGoals((prev) => (prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]));
    if (error) setError(null);
  };

  const goNext = async () => {
    setError(null);
    if (step === 0) {
      if (name.trim().length < 2) {
        setError('Напишите, пожалуйста, имя или фамилию — так обращения будут теплее.');
        return;
      }
      if (age !== '') {
        const ageNumber = Number(age);
        if (!Number.isInteger(ageNumber) || ageNumber < 1 || ageNumber > 120) {
          setError('Возраст должен быть числом от 1 до 120. Можно оставить поле пустым.');
          return;
        }
      }
      setStep(1);
      return;
    }
    if (step === 1) {
      setSaving(true);
      try {
        const data = await api.patch<{ user: User }>('/profile', {
          name: name.trim(),
          gender,
          age: age === '' ? null : Number(age),
          goals,
          onboarded: true,
        });
        updateUser(data.user);
        window.dispatchEvent(new CustomEvent('vp:notifications-refresh'));
        setStep(2);
      } catch (err) {
        setError(api.errorMessage(err));
      } finally {
        setSaving(false);
      }
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/auth', { replace: true });
  };

  return (
    <div className="mesh-light min-h-screen bg-bg px-4 pb-10 pt-5 text-ink sm:px-6 sm:pt-8">
      <div className="mx-auto w-full max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <Logo />
          <button type="button" onClick={() => void handleLogout()} className="btn btn-ghost btn-sm text-muted hover:text-ink">
            <LogOut className="h-4 w-4" />
            Выйти
          </button>
        </div>

        {/* Progress */}
        <div className="mt-6 sm:mt-8">
          <div className="flex items-center justify-between gap-2">
            {STEPS.map((s, index) => (
              <div key={s.key} className="flex flex-1 items-center gap-2">
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition',
                    index < step
                      ? 'bg-mint-400 text-[#14201C]'
                      : index === step
                        ? 'bg-forest text-white'
                        : 'bg-surface2 text-muted',
                  )}
                >
                  {index < step ? <Check className="h-4 w-4" strokeWidth={3} /> : index + 1}
                </span>
                <span
                  className={cn(
                    'hidden text-xs font-bold sm:block',
                    index === step ? 'text-ink' : 'text-muted',
                  )}
                >
                  {s.label}
                </span>
                {index < STEPS.length - 1 && <span className="h-1 flex-1 rounded-full bg-line/70" aria-hidden="true" />}
              </div>
            ))}
          </div>
        </div>

        <div className="card mt-5 p-5 sm:mt-6 sm:p-7">
          {step === 0 && (
            <div className="animate-fade-up">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
                <UserRound className="h-6 w-6" aria-hidden="true" />
              </span>
              <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight sm:text-[28px]">
                Давайте познакомимся
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-muted sm:text-[15px]">
                Эти данные нужны, чтобы отчёт по опросу был точнее, а обращения — по имени. Изменить их можно в любой момент в профиле.
              </p>

              <div className="mt-6 space-y-5">
                <div>
                  <label htmlFor="ob-name" className="label">
                    ФИО или имя
                  </label>
                  <input
                    id="ob-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                    maxLength={120}
                    autoComplete="name"
                    placeholder="Например, Анна Петрова"
                    className="input"
                    autoFocus
                  />
                </div>

                <fieldset>
                  <legend className="label">Пол</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {(['female', 'male', 'unspecified'] as Gender[]).map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={gender === value}
                        onClick={() => setGender(value)}
                        className={cn(
                          'min-h-[46px] rounded-2xl border px-2 text-[13px] font-semibold transition',
                          gender === value
                            ? 'border-forest bg-forest text-white'
                            : 'border-line bg-surface text-ink hover:border-forest/40 hover:bg-surface2/60',
                        )}
                      >
                        {GENDER_LABELS[value]}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div className="sm:max-w-[220px]">
                  <label htmlFor="ob-age" className="label">
                    Возраст <span className="font-normal text-muted">— необязательно</span>
                  </label>
                  <input
                    id="ob-age"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={120}
                    value={age}
                    onChange={(e) => {
                      setAge(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Например, 34"
                    className="input"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="animate-fade-up">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-citrus-50 text-citrus-600 dark:bg-citrus-400/15 dark:text-citrus-300">
                <HeartHandshake className="h-6 w-6" aria-hidden="true" />
              </span>
              <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight sm:text-[28px]">
                Что для вас важно сейчас?
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-muted sm:text-[15px]">
                Выберите одну или несколько целей. Это не назначение — цели лишь помогают подобрать темы для отчёта и разговора с врачом.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="group" aria-label="Цели">
                {GOAL_OPTIONS.map((goal) => {
                  const active = goals.includes(goal.value);
                  return (
                    <button
                      key={goal.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleGoal(goal.value)}
                      className={cn(
                        'flex min-h-[68px] items-start gap-3 rounded-2xl border p-3.5 text-left transition',
                        active
                          ? 'border-forest bg-forest-50 shadow-[inset_0_0_0_1px_#1F6F5C] dark:bg-forest-400/15 dark:shadow-[inset_0_0_0_1px_#4A9B84]'
                          : 'border-line bg-surface hover:border-forest/40 hover:bg-surface2/50',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition',
                          active ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-transparent',
                        )}
                        aria-hidden="true"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-ink">{goal.label}</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{goal.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="animate-fade-up text-center">
              <span className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
                <Sparkles className="h-8 w-8" aria-hidden="true" />
              </span>
              <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight sm:text-[28px]">
                {name.trim() ? `${name.trim().split(/\s+/)[0]}, всё готово!` : 'Всё готово!'}
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted sm:text-[15px]">
                Профиль заполнен. Теперь можно добавить первый приём или пройти короткий опрос — он займёт около минуты и соберёт базовый отчёт-подсказку.
              </p>

              {goals.length > 0 && (
                <div className="mx-auto mt-5 flex max-w-lg flex-wrap justify-center gap-1.5">
                  {goals.map((goal) => (
                    <span key={goal} className="chip !border-forest/25 !bg-forest-50 !text-forest-700 dark:!bg-forest-400/15 dark:!text-mint-200">
                      {GOAL_OPTIONS.find((g) => g.value === goal)?.label || goal}
                    </span>
                  ))}
                </div>
              )}

              <div className="mx-auto mt-7 grid max-w-lg grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button type="button" onClick={() => navigate('/intakes?new=1')} className="btn btn-primary btn-lg">
                  <Plus className="h-5 w-5" />
                  Добавить первый приём
                </button>
                <button type="button" onClick={() => navigate('/survey')} className="btn btn-cta btn-lg">
                  <ClipboardCheck className="h-5 w-5" />
                  Пройти опрос
                </button>
              </div>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-2xl px-4 text-sm font-semibold text-muted transition hover:text-ink"
              >
                Сначала посмотрю главную
                <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-2xl border border-[#C46A55]/40 bg-[#C46A55]/10 px-4 py-3 text-sm font-medium leading-relaxed text-[#9A4433] dark:text-[#F0A493]"
            >
              {error}
            </div>
          )}

          {step < 2 && (
            <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              {step > 0 ? (
                <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={saving} className="btn btn-ghost">
                  <ArrowLeft className="h-4 w-4" />
                  Назад
                </button>
              ) : (
                <span className="hidden sm:block" />
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                {step === 1 && goals.length === 0 && (
                  <span className="text-center text-xs text-muted sm:text-right">Можно пропустить и выбрать цели позже</span>
                )}
                <button
                  type="button"
                  onClick={() => void goNext()}
                  disabled={saving}
                  className={cn('btn btn-lg', step === 1 && goals.length > 0 ? 'btn-cta' : 'btn-primary')}
                >
                  {saving && <Loader2 className="h-5 w-5 animate-spin" />}
                  {step === 1 ? (goals.length ? 'Завершить настройку' : 'Пропустить') : 'Далее'}
                  {!saving && <ArrowRight className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-xs leading-relaxed text-muted">
          VitaPulse не ставит диагнозы и не назначает лечение — только помогает организовать приём и подготовиться к разговору с врачом.
        </p>
      </div>
    </div>
  );
}
