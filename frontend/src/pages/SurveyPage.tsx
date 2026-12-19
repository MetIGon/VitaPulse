import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  HeartHandshake,
  Info,
  ListChecks,
  Loader2,
  MessageSquareText,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import {
  CURRENT_INTAKE_OPTIONS,
  GENDER_LABELS,
  GOAL_OPTIONS,
  LIFESTYLE_OPTIONS,
  RESTRICTION_OPTIONS,
} from '../lib/constants';
import { ageLabel, formatDateRu, formatDateTime } from '../lib/date';
import { cn, formatContact } from '../lib/utils';
import type { Gender, GoalKey, SurveyAnswers, SurveyLatest, User, UserSettings } from '../types';

type Phase = 'loading' | 'intro' | 'steps' | 'report';

const TOTAL_STEPS = 6;

function emptyAnswers(user: User | null, source?: SurveyAnswers | null): SurveyAnswers {
  return {
    goals: source?.goals?.length ? [...source.goals] : user?.goals?.length ? [...user.goals] : [],
    age: source?.age ?? user?.age ?? null,
    gender: source?.gender ?? user?.gender ?? 'unspecified',
    lifestyle: source?.lifestyle ?? '',
    restrictions: source?.restrictions?.length ? [...source.restrictions] : [],
    restrictionsNote: source?.restrictionsNote ?? '',
    currentIntakes: source?.currentIntakes?.length ? [...source.currentIntakes] : [],
    currentIntakesNote: source?.currentIntakesNote ?? '',
  };
}

export default function SurveyPage() {
  const { user, updateUser } = useAuth();
  const { showToast } = useToast();

  const [phase, setPhase] = useState<Phase>('loading');
  const [latest, setLatest] = useState<SurveyLatest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<SurveyAnswers>(() => emptyAnswers(user));
  const [ageInput, setAgeInput] = useState('');
  const [stepError, setStepError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadSurvey = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await api.get<{ latest: SurveyLatest | null }>('/survey');
      if (!mountedRef.current) return;
      setLatest(res.latest);
      setPhase(res.latest ? 'report' : 'intro');
    } catch (err) {
      if (!mountedRef.current) return;
      setLoadError(api.errorMessage(err));
      setPhase((prev) => (prev === 'loading' ? 'intro' : prev));
    }
  }, []);

  useEffect(() => {
    void loadSurvey();
  }, [loadSurvey]);

  const scrollTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const startSurvey = (prefill?: SurveyAnswers | null) => {
    const next = emptyAnswers(user, prefill);
    setAnswers(next);
    setAgeInput(next.age ? String(next.age) : '');
    setStep(0);
    setStepError(null);
    setSubmitError(null);
    setPhase('steps');
    scrollTop();
  };

  const toggleMulti = (field: 'goals' | 'restrictions' | 'currentIntakes', value: string) => {
    setStepError(null);
    setSubmitError(null);
    setAnswers((prev) => {
      const current = prev[field] as string[];
      if (value === 'none') {
        return { ...prev, [field]: current.includes('none') ? [] : ['none'] } as SurveyAnswers;
      }
      const withoutNone = current.filter((v) => v !== 'none');
      const next = withoutNone.includes(value) ? withoutNone.filter((v) => v !== value) : [...withoutNone, value];
      return { ...prev, [field]: next } as SurveyAnswers;
    });
  };

  const validateStep = (): string | null => {
    switch (step) {
      case 0:
        return answers.goals.length ? null : 'Выберите хотя бы одну цель — это поможет подобрать темы для отчёта.';
      case 1: {
        const ageNumber = Number(ageInput);
        if (!ageInput.trim() || !Number.isInteger(ageNumber) || ageNumber < 1 || ageNumber > 120) {
          return 'Укажите возраст целым числом от 1 до 120.';
        }
        return null;
      }
      case 2:
        return ['female', 'male', 'unspecified'].includes(answers.gender) ? null : 'Выберите вариант ответа.';
      case 3:
        return answers.lifestyle ? null : 'Выберите, какой образ жизни вам ближе.';
      case 4:
        return answers.restrictions.length ? null : 'Отметьте ограничения или выберите «Нет ограничений».';
      case 5:
        return answers.currentIntakes.length ? null : 'Отметьте, что вы принимаете сейчас, или выберите «Сейчас ничего не принимаю».';
      default:
        return null;
    }
  };

  const goNext = async () => {
    if (saving) return;
    const error = validateStep();
    if (error) {
      setStepError(error);
      return;
    }
    setStepError(null);
    setSubmitError(null);
    if (step < TOTAL_STEPS - 1) {
      if (step === 1) {
        setAnswers((prev) => ({ ...prev, age: Number(ageInput) }));
      }
      setStep((s) => s + 1);
      scrollTop();
      return;
    }

    // Final step → submit
    setSaving(true);
    try {
      const payload: SurveyAnswers = { ...answers, age: Number(ageInput) };
      const res = await api.post<{ latest: SurveyLatest; user: User; settings: UserSettings }>('/survey', payload);
      if (!mountedRef.current) return;
      updateUser(res.user);
      setLatest(res.latest);
      setAnswers(res.latest.answers);
      setPhase('report');
      window.dispatchEvent(new CustomEvent('vp:notifications-refresh'));
      showToast('Отчёт готов — он сохранён в вашем профиле');
      scrollTop();
    } catch (err) {
      setSubmitError(api.errorMessage(err));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const goBack = () => {
    if (step === 0) {
      setPhase(latest ? 'report' : 'intro');
      setStepError(null);
      scrollTop();
      return;
    }
    setStepError(null);
    setStep((s) => Math.max(0, s - 1));
    scrollTop();
  };

  /* ------------------------------- Loading ------------------------------- */
  if (phase === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-muted">
        <Loader2 className="h-7 w-7 animate-spin text-forest dark:text-mint-200" />
        <p className="text-sm">Загружаем ваш опрос…</p>
      </div>
    );
  }

  /* -------------------------------- Intro -------------------------------- */
  if (phase === 'intro') {
    return (
      <div className="mx-auto max-w-3xl">
        <PageIntro
          eyebrow="Опрос"
          title="Короткий опрос — бережный отчёт"
          subtitle="6 простых вопросов о ваших целях и образе жизни. На выходе — базовый отчёт-подсказка: темы, которые стоит обсудить с врачом. Без диагнозов, назначений и дозировок."
        />
        {loadError && (
          <div className="mb-4 flex flex-col gap-2 rounded-2xl border border-citrus-400/40 bg-citrus-50 px-4 py-3 text-sm text-[#7A4E00] dark:bg-citrus-400/10 dark:text-citrus-200 sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError}</span>
            <button type="button" onClick={() => void loadSurvey()} className="btn btn-outline btn-sm shrink-0">
              Повторить
            </button>
          </div>
        )}
        <div className="card overflow-hidden">
          <div className="border-b border-line/60 bg-gradient-to-br from-mint-50/80 via-surface to-surface p-5 sm:p-7 dark:from-mint-400/[0.08]">
            <div className="flex items-start gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-3xl bg-forest text-white shadow-card">
                <ClipboardCheck className="h-7 w-7" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">Что вас ждёт</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  Опрос занимает около минуты. Ответы сохраняются в профиле вместе с отчётом, а данные профиля автоматически подставляются в отчёт.
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-7">
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { icon: ListChecks, title: '6 вопросов', text: 'Цели, возраст, пол, образ жизни, ограничения и текущий приём.' },
                { icon: Sparkles, title: 'Отчёт-подсказка', text: 'До 7 тем для разговора с врачом — понятным и спокойным языком.' },
                { icon: ShieldCheck, title: 'Без назначений', text: 'Никаких доз, схем лечения и диагнозов — только темы для обсуждения.' },
              ].map(({ icon: Icon, title, text }) => (
                <li key={title} className="rounded-2xl border border-line/60 bg-surface2/40 p-4">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="mt-3 font-display text-[15px] font-bold text-ink">{title}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">{text}</p>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex items-start gap-2.5 rounded-2xl bg-surface2/60 px-4 py-3.5 text-[13px] leading-relaxed text-muted">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Отчёт носит информационный характер и не заменяет консультацию врача. Если у вас есть острые симптомы или вы принимаете лекарства, обязательно
                обсудите с врачом любые витамины, минералы и добавки.
              </span>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted">Отчёт можно перепройти в любой момент — новый заменит предыдущий.</p>
              <button type="button" onClick={() => startSurvey(null)} className="btn btn-cta btn-lg shrink-0">
                Начать опрос
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* -------------------------------- Steps -------------------------------- */
  if (phase === 'steps') {
    const progress = Math.round(((step + 1) / TOTAL_STEPS) * 100);
    return (
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-mint-600 dark:text-mint-300">Опрос о самочувствии</p>
            <h1 className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]">
              Вопрос {step + 1} из {TOTAL_STEPS}
            </h1>
          </div>
          <span className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-bold text-muted">{progress}%</span>
        </div>
        <div
          className="mb-5 h-2 w-full overflow-hidden rounded-full bg-surface2"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label="Прогресс опроса"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-mint-400 to-forest transition-[width] duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="card p-5 sm:p-7">
          {/* Q1: Goals */}
          {step === 0 && (
            <div className="animate-fade-up">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">Что для вас важно сейчас?</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">Можно выбрать несколько целей. Это не назначение — лишь ориентир для тем отчёта.</p>
              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="group" aria-label="Цели">
                {GOAL_OPTIONS.map((goal) => {
                  const active = answers.goals.includes(goal.value as GoalKey);
                  return (
                    <button
                      key={goal.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleMulti('goals', goal.value)}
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

          {/* Q2: Age */}
          {step === 1 && (
            <div className="animate-fade-up">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">Сколько вам лет?</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Возраст помогает сделать подсказки уместнее. Число подставится в отчёт и обновится в профиле.
              </p>
              <div className="mx-auto mt-6 max-w-[240px]">
                <label htmlFor="survey-age" className="label text-center">
                  Возраст, полных лет
                </label>
                <input
                  id="survey-age"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={120}
                  value={ageInput}
                  onChange={(e) => {
                    setAgeInput(e.target.value);
                    if (stepError) setStepError(null);
                  }}
                  placeholder="Например, 34"
                  autoFocus
                  className={cn('input text-center font-display text-2xl font-extrabold', stepError && 'input-error')}
                />
                <p className="mt-2 text-center text-xs leading-relaxed text-muted">От 1 до 120 лет. Эти данные видите только вы и администратор сервиса.</p>
              </div>
            </div>
          )}

          {/* Q3: Gender */}
          {step === 2 && (
            <div className="animate-fade-up">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">Ваш пол</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">Некоторые темы здоровья зависят от пола и возрастных особенностей. Можно не указывать.</p>
              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3" role="group" aria-label="Пол">
                {(['female', 'male', 'unspecified'] as Gender[]).map((value) => {
                  const active = answers.gender === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setAnswers((prev) => ({ ...prev, gender: value }));
                        setStepError(null);
                      }}
                      className={cn(
                        'flex min-h-[58px] items-center justify-center gap-2 rounded-2xl border px-4 text-sm font-bold transition',
                        active
                          ? 'border-forest bg-forest text-white shadow-card'
                          : 'border-line bg-surface text-ink hover:border-forest/40 hover:bg-surface2/50',
                      )}
                    >
                      {active && <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />}
                      {GENDER_LABELS[value]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Q4: Lifestyle */}
          {step === 3 && (
            <div className="animate-fade-up">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">Какой образ жизни вам ближе?</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">Выберите один вариант — тот, что больше похож на вашу обычную неделю.</p>
              <div className="mt-5 grid grid-cols-1 gap-2.5" role="group" aria-label="Образ жизни">
                {LIFESTYLE_OPTIONS.map((option) => {
                  const active = answers.lifestyle === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setAnswers((prev) => ({ ...prev, lifestyle: option.value }));
                        setStepError(null);
                      }}
                      className={cn(
                        'flex min-h-[66px] items-center gap-3.5 rounded-2xl border p-4 text-left transition',
                        active
                          ? 'border-forest bg-forest-50 shadow-[inset_0_0_0_1px_#1F6F5C] dark:bg-forest-400/15 dark:shadow-[inset_0_0_0_1px_#4A9B84]'
                          : 'border-line bg-surface hover:border-forest/40 hover:bg-surface2/50',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition',
                          active ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-transparent',
                        )}
                        aria-hidden="true"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-bold text-ink">{option.label}</span>
                        <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">{option.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Q5: Restrictions */}
          {step === 4 && (
            <div className="animate-fade-up">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">Есть ли ограничения или особенности?</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Отметьте всё подходящее. Это важно, чтобы отчёт напомнил о темах, которые стоит обсудить с врачом в первую очередь.
              </p>
              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="group" aria-label="Ограничения и особенности">
                {RESTRICTION_OPTIONS.map((option) => {
                  const active = answers.restrictions.includes(option.value);
                  const exclusive = option.value === 'none';
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleMulti('restrictions', option.value)}
                      className={cn(
                        'flex min-h-[56px] items-center gap-3 rounded-2xl border p-3.5 text-left transition',
                        active
                          ? 'border-forest bg-forest-50 shadow-[inset_0_0_0_1px_#1F6F5C] dark:bg-forest-400/15 dark:shadow-[inset_0_0_0_1px_#4A9B84]'
                          : 'border-line bg-surface hover:border-forest/40 hover:bg-surface2/50',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center border-2 transition',
                          exclusive ? 'rounded-full' : 'rounded-lg',
                          active ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-transparent',
                        )}
                        aria-hidden="true"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      </span>
                      <span className="text-sm font-semibold leading-snug text-ink">{option.label}</span>
                    </button>
                  );
                })}
              </div>
              {answers.restrictions.some((r) => r !== 'none') && (
                <div className="mt-4">
                  <label htmlFor="survey-restrictions-note" className="label">
                    Комментарий <span className="font-normal text-muted">— необязательно</span>
                  </label>
                  <textarea
                    id="survey-restrictions-note"
                    value={answers.restrictionsNote}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, restrictionsNote: e.target.value }))}
                    rows={2}
                    maxLength={500}
                    placeholder="Например: аллергия на пенициллин, наблюдаюсь у эндокринолога"
                    className="input min-h-[76px] resize-y py-2.5 text-sm leading-relaxed"
                  />
                </div>
              )}
            </div>
          )}

          {/* Q6: Current intakes */}
          {step === 5 && (
            <div className="animate-fade-up">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">Что вы принимаете сейчас?</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Витамины, минералы, добавки и лекарства по назначению. Можно выбрать несколько вариантов.
              </p>
              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="group" aria-label="Текущий приём">
                {CURRENT_INTAKE_OPTIONS.map((option) => {
                  const active = answers.currentIntakes.includes(option.value);
                  const exclusive = option.value === 'none';
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleMulti('currentIntakes', option.value)}
                      className={cn(
                        'flex min-h-[56px] items-center gap-3 rounded-2xl border p-3.5 text-left transition',
                        active
                          ? 'border-forest bg-forest-50 shadow-[inset_0_0_0_1px_#1F6F5C] dark:bg-forest-400/15 dark:shadow-[inset_0_0_0_1px_#4A9B84]'
                          : 'border-line bg-surface hover:border-forest/40 hover:bg-surface2/50',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center border-2 transition',
                          exclusive ? 'rounded-full' : 'rounded-lg',
                          active ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-transparent',
                        )}
                        aria-hidden="true"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      </span>
                      <span className="text-sm font-semibold leading-snug text-ink">{option.label}</span>
                    </button>
                  );
                })}
              </div>
              {answers.currentIntakes.some((c) => c !== 'none') && (
                <div className="mt-4">
                  <label htmlFor="survey-current-note" className="label">
                    Комментарий <span className="font-normal text-muted">— необязательно</span>
                  </label>
                  <textarea
                    id="survey-current-note"
                    value={answers.currentIntakesNote}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, currentIntakesNote: e.target.value }))}
                    rows={2}
                    maxLength={500}
                    placeholder="Например: витамин D по 1 капсуле утром, магний вечером"
                    className="input min-h-[76px] resize-y py-2.5 text-sm leading-relaxed"
                  />
                </div>
              )}
            </div>
          )}

          {(stepError || submitError) && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[#C46A55]/40 bg-[#C46A55]/10 px-4 py-3 text-sm font-medium leading-relaxed text-[#9A4433] dark:text-[#F0A493]"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{stepError || submitError}</span>
            </div>
          )}

          <div className="mt-7 flex flex-col-reverse gap-2 border-t border-line/50 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={goBack} disabled={saving} className="btn btn-ghost">
              <ArrowLeft className="h-4 w-4" />
              {step === 0 ? 'К описанию' : 'Назад'}
            </button>
            <button
              type="button"
              onClick={() => void goNext()}
              disabled={saving}
              className={cn('btn btn-lg', step === TOTAL_STEPS - 1 ? 'btn-cta' : 'btn-primary')}
            >
              {saving && <Loader2 className="h-5 w-5 animate-spin" />}
              {step === TOTAL_STEPS - 1 ? (saving ? 'Составляем отчёт…' : 'Получить отчёт') : 'Далее'}
              {!saving && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <p className="mt-4 text-center text-xs leading-relaxed text-muted">
          VitaPulse не подбирает дозы и не рекомендует начинать или отменять приём. Отчёт — повод для разговора с врачом.
        </p>
      </div>
    );
  }

  /* ------------------------------- Report ------------------------------- */
  if (!latest) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm text-muted">Отчёт пока не готов. Попробуйте обновить страницу.</p>
        <button type="button" onClick={() => startSurvey(null)} className="btn btn-primary btn-sm mt-4">
          Пройти опрос
        </button>
      </div>
    );
  }

  const report = latest.report;

  return (
    <div>
      <PageIntro
        eyebrow="Базовый отчёт"
        title="Ваш отчёт-подсказка"
        subtitle={`Составлен ${formatDateRu(latest.completedAt.slice(0, 10), { year: true })} · ${formatDateTime(latest.completedAt)}. Хранится в вашем профиле — его можно перепройти в любой момент.`}
        actions={
          <button type="button" onClick={() => startSurvey(latest.answers)} className="btn btn-outline">
            <RotateCcw className="h-4 w-4" />
            Пройти заново
          </button>
        }
      />

      <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:gap-6">
        {/* Left: profile + answers + notes */}
        <div className="order-2 min-w-0 space-y-4 sm:space-y-5 lg:order-1">
          <section className="card p-5 sm:p-6" aria-label="Данные из профиля">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-mint-200">
                <UserRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-ink sm:text-lg">Данные из профиля</h2>
                <p className="text-xs text-muted">Подставлены в отчёт автоматически</p>
              </div>
            </div>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted">Имя</dt>
                <dd className="min-w-0 break-words text-right font-semibold text-ink">{report.profile.name || user?.name || 'Не указано'}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted">Контакт</dt>
                <dd className="min-w-0 break-all text-right font-semibold text-ink">
                  {report.profile.contact ? formatContact(report.profile.contact, user?.contactType) : 'Не указан'}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted">Пол</dt>
                <dd className="text-right font-semibold text-ink">{report.profile.gender}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted">Возраст</dt>
                <dd className="text-right font-semibold text-ink">
                  {report.profile.age ? ageLabel(report.profile.age) : 'Не указан'}
                </dd>
              </div>
            </dl>
            {report.profile.goals?.length > 0 && (
              <div className="mt-4 border-t border-line/50 pt-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">Цели в профиле</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {report.profile.goals.map((goal) => (
                    <span key={goal} className="chip !border-forest/25 !bg-forest-50 !px-2.5 !py-1 !text-[11.5px] !text-forest-700 dark:!bg-forest-400/15 dark:!text-mint-200">
                      {goal}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="card p-5 sm:p-6" aria-label="Ваши ответы">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
                <ListChecks className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-ink sm:text-lg">Ваши ответы</h2>
                <p className="text-xs text-muted">Краткая сводка по 6 вопросам</p>
              </div>
            </div>
            <dl className="mt-4 divide-y divide-line/50">
              {report.summary.map((row) => (
                <div key={row.key} className="py-3 first:pt-0 last:pb-0">
                  <dt className="text-xs font-bold uppercase tracking-wide text-muted">{row.question}</dt>
                  <dd className="mt-1 break-words text-sm font-medium leading-relaxed text-ink">{row.answer}</dd>
                </div>
              ))}
            </dl>
          </section>

          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-3xl border border-line/60 bg-surface/70 p-4">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-forest dark:text-mint-200" aria-hidden="true" />
              <p className="text-[13px] leading-relaxed text-ink/85">{report.currentNote}</p>
            </div>
            <div className="flex items-start gap-3 rounded-3xl border border-line/60 bg-surface/70 p-4">
              <HeartHandshake className="mt-0.5 h-5 w-5 shrink-0 text-citrus-500" aria-hidden="true" />
              <p className="text-[13px] leading-relaxed text-ink/85">{report.lifestyleNote}</p>
            </div>
          </div>
        </div>

        {/* Right: disclaimer + focus topics */}
        <div className="order-1 min-w-0 space-y-4 sm:space-y-5 lg:order-2">
          <div className="flex items-start gap-3 rounded-3xl border border-mint-400/40 bg-mint-50/70 p-4 sm:p-5 dark:bg-mint-400/[0.08]">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-forest dark:text-mint-200" aria-hidden="true" />
            <div>
              <p className="font-display text-sm font-bold text-ink">Важно помнить</p>
              <p className="mt-1 text-[13px] leading-relaxed text-ink/80">{report.disclaimer}</p>
            </div>
          </div>

          <section aria-label="Темы для разговора с врачом">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <h2 className="section-title">Темы для разговора с врачом</h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
                  {report.focus.length > 0
                    ? `Мы подобрали ${report.focus.length} ${report.focus.length === 1 ? 'тему' : report.focus.length < 5 ? 'темы' : 'тем'} с учётом ваших ответов. Возьмите отчёт на приём — так проще ничего не забыть.`
                    : 'Обсудите с врачом ваши цели и текущий приём — специалист поможет составить план.'}
                </p>
              </div>
            </div>

            <ol className="space-y-3">
              {report.focus.map((item, index) => {
                const important = item.tag.toLowerCase().includes('важно');
                return (
                  <li
                    key={item.key}
                    className={cn(
                      'card relative overflow-hidden p-4 pl-5 sm:p-5 sm:pl-6',
                      important ? 'before:absolute before:inset-y-0 before:left-0 before:w-1.5 before:bg-citrus-400' : 'before:absolute before:inset-y-0 before:left-0 before:w-1.5 before:bg-mint-400',
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold leading-none',
                          important
                            ? 'border-citrus-400/50 bg-citrus-50 text-[#8A5A00] dark:bg-citrus-400/10 dark:text-citrus-200'
                            : 'border-mint-400/40 bg-mint-50 text-forest-700 dark:bg-mint-400/10 dark:text-mint-200',
                        )}
                      >
                        {important ? <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" /> : <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />}
                        {item.tag}
                      </span>
                      <span className="ml-auto font-display text-xs font-bold text-muted/70">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                    </div>
                    <h3 className="mt-3 font-display text-[16.5px] font-bold leading-snug tracking-tight text-ink sm:text-[18px]">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted sm:text-[14.5px]">{item.text}</p>
                  </li>
                );
              })}
            </ol>
          </section>

          <div className="flex flex-col gap-2 rounded-3xl border border-line/60 bg-surface/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-citrus-500" aria-hidden="true" />
              <p className="text-[13px] leading-relaxed text-muted">
                Хотите пройти опрос ещё раз? Ответы можно изменить — например, после визита к врачу или если поменялись цели.
              </p>
            </div>
            <button type="button" onClick={() => startSurvey(latest.answers)} className="btn btn-primary btn-sm shrink-0">
              <RotateCcw className="h-4 w-4" />
              Пройти заново
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
