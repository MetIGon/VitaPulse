import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Camera,
  Check,
  ClipboardCheck,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Save,
  Shield,
  Trash2,
  UserRound,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { GENDER_LABELS, GOAL_OPTIONS, MAX_AVATAR_SIZE } from '../lib/constants';
import { formatContact, avatarColor, cn, initials, userDisplayName } from '../lib/utils';
import { formatDateRu, plural } from '../lib/date';
import type { Gender, GoalKey, SurveyLatest, User } from '../types';

export default function ProfilePage() {
  const { user, updateUser, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  /* ------------------------------- Personal ------------------------------- */
  const [name, setName] = useState(user?.name || '');
  const [contact, setContact] = useState(user?.contact || '');
  const [gender, setGender] = useState<Gender>(user?.gender || 'unspecified');
  const [age, setAge] = useState(user?.age ? String(user.age) : '');
  const [goals, setGoals] = useState<GoalKey[]>(user?.goals || []);
  const [profileErrors, setProfileErrors] = useState<{ name?: string; contact?: string; age?: string; form?: string }>({});
  const [savingProfile, setSavingProfile] = useState(false);

  /* -------------------------------- Avatar -------------------------------- */
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  /* ------------------------------- Password ------------------------------- */
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<{ current?: string; next?: string; confirm?: string; form?: string }>({});
  const [savingPassword, setSavingPassword] = useState(false);

  /* -------------------------------- Survey -------------------------------- */
  const [survey, setSurvey] = useState<SurveyLatest | null>(null);
  const [surveyLoading, setSurveyLoading] = useState(true);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Keep form fields in sync when the user object changes (e.g. after onboarding/survey).
  useEffect(() => {
    if (!user) return;
    setName(user.name || '');
    setContact(user.contact || '');
    setGender(user.gender || 'unspecified');
    setAge(user.age ? String(user.age) : '');
    setGoals(user.goals || []);
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadSurvey = useCallback(async () => {
    try {
      const res = await api.get<{ latest: SurveyLatest | null }>('/survey');
      if (mountedRef.current) setSurvey(res.latest);
    } catch {
      /* the survey card is optional on this page */
    } finally {
      if (mountedRef.current) setSurveyLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSurvey();
  }, [loadSurvey]);

  if (!user) return null;

  const toggleGoal = (goal: GoalKey) => {
    setGoals((prev) => (prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]));
  };

  /* ------------------------------ Save profile ------------------------------ */
  const handleProfileSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: typeof profileErrors = {};
    if (name.trim().length > 120) next.name = 'ФИО не должно быть длиннее 120 символов';
    if (!contact.trim()) next.contact = 'Укажите e-mail или телефон';
    if (age !== '') {
      const ageNumber = Number(age);
      if (!Number.isInteger(ageNumber) || ageNumber < 1 || ageNumber > 120) next.age = 'Возраст должен быть числом от 1 до 120';
    }
    setProfileErrors(next);
    if (Object.keys(next).length) return;

    setSavingProfile(true);
    try {
      const res = await api.patch<{ user: User }>('/profile', {
        name: name.trim(),
        contact: contact.trim(),
        gender,
        age: age === '' ? null : Number(age),
        goals,
      });
      updateUser(res.user);
      showToast('Профиль обновлён');
      window.dispatchEvent(new CustomEvent('vp:notifications-refresh'));
    } catch (err) {
      setProfileErrors({ form: api.errorMessage(err) });
    } finally {
      if (mountedRef.current) setSavingProfile(false);
    }
  };

  /* ------------------------------- Avatar I/O ------------------------------- */
  const handleAvatarPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAvatarError(null);
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setAvatarError('Подойдёт изображение в формате PNG, JPG или WebP.');
      return;
    }
    if (file.size > MAX_AVATAR_SIZE) {
      setAvatarError('Фото больше 1,5 МБ. Выберите, пожалуйста, файл поменьше.');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setAvatarError('Не удалось прочитать файл. Попробуйте другой.');
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setAvatarSaving(true);
      try {
        const res = await api.patch<{ user: User }>('/profile', { avatar: dataUrl });
        if (!mountedRef.current) return;
        updateUser(res.user);
        showToast('Фото профиля обновлено');
      } catch (err) {
        if (mountedRef.current) setAvatarError(api.errorMessage(err));
      } finally {
        if (mountedRef.current) setAvatarSaving(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAvatarRemove = async () => {
    setAvatarError(null);
    setAvatarSaving(true);
    try {
      const res = await api.patch<{ user: User }>('/profile', { avatar: null });
      if (!mountedRef.current) return;
      updateUser(res.user);
      showToast('Фото профиля удалено', 'info');
    } catch (err) {
      if (mountedRef.current) setAvatarError(api.errorMessage(err));
    } finally {
      if (mountedRef.current) setAvatarSaving(false);
    }
  };

  /* ------------------------------ Change password ------------------------------ */
  const handlePasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: typeof passwordErrors = {};
    if (!currentPassword) next.current = 'Введите текущий пароль';
    if (!newPassword) next.next = 'Придумайте новый пароль';
    else if (newPassword.length < 6) next.next = 'Новый пароль должен содержать не менее 6 символов';
    else if (newPassword.length > 72) next.next = 'Пароль слишком длинный (максимум 72 символа)';
    else if (newPassword === currentPassword) next.next = 'Новый пароль должен отличаться от текущего';
    if (!confirmPassword) next.confirm = 'Повторите новый пароль';
    else if (confirmPassword !== newPassword) next.confirm = 'Пароли не совпадают';
    setPasswordErrors(next);
    if (Object.keys(next).length) return;

    setSavingPassword(true);
    try {
      await api.post('/profile/password', { currentPassword, newPassword });
      if (!mountedRef.current) return;
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswords(false);
      showToast('Пароль изменён — используйте его при следующем входе');
    } catch (err) {
      setPasswordErrors({ form: api.errorMessage(err) });
    } finally {
      if (mountedRef.current) setSavingPassword(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/auth', { replace: true });
  };

  const displayName = userDisplayName(user);
  const passwordType = showPasswords ? 'text' : 'password';

  return (
    <div>
      <PageIntro
        title="Профиль"
        subtitle="Эти данные подставляются в отчёт по опросу. Их можно менять в любой момент — например, после визита к врачу."
      />

      <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:gap-6">
        {/* Left column: identity + survey + logout */}
        <div className="min-w-0 space-y-4 sm:space-y-5">
          <section className="card overflow-hidden" aria-label="Карточка профиля">
            <div className="relative bg-gradient-to-br from-forest-600 via-forest-700 to-forest-900 px-5 pb-12 pt-6 text-white">
              <div
                className="pointer-events-none absolute inset-0 opacity-70"
                style={{
                  background:
                    'radial-gradient(220px 160px at 90% 0%, rgba(52,199,166,0.3), transparent 70%), radial-gradient(180px 140px at 0% 100%, rgba(255,176,32,0.14), transparent 70%)',
                }}
                aria-hidden="true"
              />
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-mint-200/90">Личный кабинет</p>
                  <p className="mt-1 truncate font-display text-xl font-extrabold leading-tight">{displayName}</p>
                </div>
                {user.role === 'admin' && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold ring-1 ring-white/15">
                    <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                    Админ
                  </span>
                )}
              </div>
            </div>

            <div className="relative px-5 pb-5">
              <div className="-mt-10 flex items-end justify-between gap-3">
                <div className="relative">
                  {user.avatar ? (
                    <img
                      src={user.avatar}
                      alt={`Фото профиля: ${displayName}`}
                      className="h-24 w-24 rounded-3xl border-4 border-surface bg-surface object-cover shadow-card"
                    />
                  ) : (
                    <span
                      className="flex h-24 w-24 items-center justify-center rounded-3xl border-4 border-surface font-display text-3xl font-extrabold text-white shadow-card"
                      style={{ backgroundColor: avatarColor(user.contact) }}
                      aria-hidden="true"
                    >
                      {initials(user.name, user.contact)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={avatarSaving}
                    aria-label="Изменить фото профиля"
                    className="absolute -bottom-1.5 -right-1.5 flex h-10 w-10 items-center justify-center rounded-2xl border-2 border-surface bg-forest text-white shadow-card transition hover:bg-forest-700 disabled:opacity-60"
                  >
                    {avatarSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={handleAvatarPick}
                  />
                </div>
                <div className="flex flex-wrap justify-end gap-1.5 pb-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={avatarSaving}
                    className="btn btn-outline btn-sm !min-h-[38px]"
                  >
                    {user.avatar ? 'Заменить фото' : 'Загрузить фото'}
                  </button>
                  {user.avatar && (
                    <button
                      type="button"
                      onClick={() => void handleAvatarRemove()}
                      disabled={avatarSaving}
                      className="btn btn-ghost btn-sm !min-h-[38px] !px-2.5 !text-muted hover:!text-[#9A4433] dark:hover:!text-[#F0A493]"
                      aria-label="Удалить фото профиля"
                      title="Удалить фото"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted">PNG, JPG или WebP до 1,5 МБ. Фото видно только вам и администратору сервиса.</p>
              {avatarError && (
                <p role="alert" className="mt-2 rounded-xl bg-[#C46A55]/10 px-3 py-2 text-xs font-medium text-[#9A4433] dark:text-[#F0A493]">
                  {avatarError}
                </p>
              )}

              <dl className="mt-4 space-y-2 border-t border-line/50 pt-4 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-muted">Контакт</dt>
                  <dd className="min-w-0 break-all text-right font-semibold text-ink">{formatContact(user.contact, user.contactType)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-muted">В VitaPulse с</dt>
                  <dd className="text-right font-semibold text-ink">{formatDateRu(user.createdAt.slice(0, 10), { year: true })}</dd>
                </div>
              </dl>

              {user.role === 'admin' && (
                <Link to="/admin" className="btn btn-primary mt-4 w-full">
                  <Shield className="h-4 w-4" />
                  Панель администратора
                </Link>
              )}
            </div>
          </section>

          {/* Survey report card */}
          <section className="card p-5" aria-label="Отчёт по опросу">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
                <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-base font-bold text-ink">Отчёт по опросу</h2>
                {surveyLoading ? (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Загружаем…
                  </p>
                ) : survey ? (
                  <>
                    <p className="mt-0.5 text-xs text-muted">
                      Составлен {formatDateRu(survey.completedAt.slice(0, 10), { year: true })} ·{' '}
                      {survey.report.focus.length} {plural(survey.report.focus.length, ['тема', 'темы', 'тем'])} для разговора с врачом
                    </p>
                    {survey.report.focus.length > 0 && (
                      <ul className="mt-2.5 space-y-1.5">
                        {survey.report.focus.slice(0, 3).map((f) => (
                          <li key={f.key} className="flex items-start gap-1.5 text-[13px] leading-snug text-ink/85">
                            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-mint-400" aria-hidden="true" />
                            <span className="min-w-0">{f.title}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <Link to="/survey" className="btn btn-outline btn-sm mt-3 w-full">
                      Открыть отчёт
                    </Link>
                  </>
                ) : (
                  <>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">
                      Опрос ещё не пройден. 6 коротких вопросов — и вы получите базовый отчёт-подсказку без назначений и доз.
                    </p>
                    <Link to="/survey" className="btn btn-cta btn-sm mt-3 w-full">
                      Пройти опрос
                    </Link>
                  </>
                )}
              </div>
            </div>
          </section>

          <button type="button" onClick={() => void handleLogout()} className="btn btn-outline w-full">
            <LogOut className="h-4 w-4" />
            Выйти из аккаунта
          </button>
        </div>

        {/* Right column: forms */}
        <div className="min-w-0 space-y-4 sm:space-y-5">
          {/* Personal data */}
          <section className="card p-4 sm:p-6" aria-label="Личные данные">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-mint-200">
                <UserRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="section-title">Личные данные</h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">Подставляются в отчёт по опросу и используются в обращениях.</p>
              </div>
            </div>

            <form onSubmit={handleProfileSubmit} noValidate className="mt-5 space-y-4">
              {profileErrors.form && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[#C46A55]/40 bg-[#C46A55]/10 px-4 py-3 text-sm font-medium leading-relaxed text-[#9A4433] dark:text-[#F0A493]"
                >
                  {profileErrors.form}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="profile-name" className="label">
                    ФИО или имя
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (profileErrors.name || profileErrors.form) setProfileErrors((prev) => ({ ...prev, name: undefined, form: undefined }));
                    }}
                    maxLength={120}
                    autoComplete="name"
                    placeholder="Например, Анна Петрова"
                    className={cn('input', profileErrors.name && 'input-error')}
                  />
                  {profileErrors.name && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                      {profileErrors.name}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="profile-contact" className="label">
                    E-mail или телефон
                  </label>
                  <input
                    id="profile-contact"
                    type="text"
                    value={contact}
                    onChange={(e) => {
                      setContact(e.target.value);
                      if (profileErrors.contact || profileErrors.form) setProfileErrors((prev) => ({ ...prev, contact: undefined, form: undefined }));
                    }}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    className={cn('input', profileErrors.contact && 'input-error')}
                  />
                  {profileErrors.contact && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                      {profileErrors.contact}
                    </p>
                  )}
                  {!profileErrors.contact && (
                    <p className="hint mt-1.5">Этот же e-mail или телефон вы используете для входа.</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
                <fieldset>
                  <legend className="label">Пол</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {(['female', 'male', 'unspecified'] as Gender[]).map((value) => {
                      const active = gender === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setGender(value)}
                          className={cn(
                            'min-h-[46px] rounded-2xl border px-2 text-[13px] font-semibold transition',
                            active
                              ? 'border-forest bg-forest text-white'
                              : 'border-line bg-surface text-ink hover:border-forest/40 hover:bg-surface2/60',
                          )}
                        >
                          {GENDER_LABELS[value]}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
                <div>
                  <label htmlFor="profile-age" className="label">
                    Возраст
                  </label>
                  <input
                    id="profile-age"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={120}
                    value={age}
                    onChange={(e) => {
                      setAge(e.target.value);
                      if (profileErrors.age || profileErrors.form) setProfileErrors((prev) => ({ ...prev, age: undefined, form: undefined }));
                    }}
                    placeholder="Например, 34"
                    className={cn('input', profileErrors.age && 'input-error')}
                  />
                  {profileErrors.age && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                      {profileErrors.age}
                    </p>
                  )}
                </div>
              </div>

              <fieldset>
                <legend className="label">Цели</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {GOAL_OPTIONS.map((goal) => {
                    const active = goals.includes(goal.value);
                    return (
                      <button
                        key={goal.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleGoal(goal.value)}
                        className={cn(
                          'flex min-h-[54px] items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition',
                          active
                            ? 'border-forest bg-forest-50 shadow-[inset_0_0_0_1px_#1F6F5C] dark:bg-forest-400/15 dark:shadow-[inset_0_0_0_1px_#4A9B84]'
                            : 'border-line bg-surface hover:border-forest/40 hover:bg-surface2/50',
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition',
                            active ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-transparent',
                          )}
                          aria-hidden="true"
                        >
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                        <span className="text-[13.5px] font-semibold leading-snug text-ink">{goal.label}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button type="submit" disabled={savingProfile} className="btn btn-primary">
                  {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {savingProfile ? 'Сохраняем…' : 'Сохранить изменения'}
                </button>
              </div>
            </form>
          </section>

          {/* Change password */}
          <section className="card p-4 sm:p-6" aria-label="Смена пароля">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-citrus-50 text-citrus-600 dark:bg-citrus-400/15 dark:text-citrus-300">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="section-title">Смена пароля</h2>
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-muted transition hover:bg-surface2 hover:text-ink"
                    aria-pressed={showPasswords}
                  >
                    {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    {showPasswords ? 'Скрыть пароли' : 'Показать пароли'}
                  </button>
                </div>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">Новый пароль — от 6 до 72 символов. После смены сессия останется активной.</p>
              </div>
            </div>

            <form onSubmit={handlePasswordSubmit} noValidate className="mt-5 space-y-4">
              {passwordErrors.form && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[#C46A55]/40 bg-[#C46A55]/10 px-4 py-3 text-sm font-medium leading-relaxed text-[#9A4433] dark:text-[#F0A493]"
                >
                  {passwordErrors.form}
                </div>
              )}

              <div>
                <label htmlFor="pwd-current" className="label">
                  Текущий пароль
                </label>
                <input
                  id="pwd-current"
                  type={passwordType}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    if (passwordErrors.current || passwordErrors.form) setPasswordErrors((prev) => ({ ...prev, current: undefined, form: undefined }));
                  }}
                  autoComplete="current-password"
                  className={cn('input', passwordErrors.current && 'input-error')}
                />
                {passwordErrors.current && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                    {passwordErrors.current}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="pwd-new" className="label">
                    Новый пароль
                  </label>
                  <input
                    id="pwd-new"
                    type={passwordType}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (passwordErrors.next || passwordErrors.form) setPasswordErrors((prev) => ({ ...prev, next: undefined, form: undefined }));
                    }}
                    autoComplete="new-password"
                    className={cn('input', passwordErrors.next && 'input-error')}
                  />
                  {passwordErrors.next && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                      {passwordErrors.next}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="pwd-confirm" className="label">
                    Повторите новый пароль
                  </label>
                  <input
                    id="pwd-confirm"
                    type={passwordType}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (passwordErrors.confirm || passwordErrors.form) setPasswordErrors((prev) => ({ ...prev, confirm: undefined, form: undefined }));
                    }}
                    autoComplete="new-password"
                    className={cn('input', passwordErrors.confirm && 'input-error')}
                  />
                  {passwordErrors.confirm && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                      {passwordErrors.confirm}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button type="submit" disabled={savingPassword} className="btn btn-outline">
                  {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  {savingPassword ? 'Меняем пароль…' : 'Изменить пароль'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
