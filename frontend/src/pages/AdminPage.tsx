import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Ban,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  Info,
  Leaf,
  Loader2,
  LockOpen,
  LogIn,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import PageIntro from '../components/PageIntro';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { TYPE_LABELS } from '../lib/constants';
import { avatarColor, cn, formatContact, initials, userDisplayName } from '../lib/utils';
import { ageLabel, formatDateRu, formatDateTime, plural, timeAgo, todayLocal } from '../lib/date';
import type {
  AdminEvent,
  AdminOverview,
  AdminUser,
  CatalogCategory,
  Role,
  User,
} from '../types';

/* --------------------------------- Shared --------------------------------- */

type AdminTab = 'analytics' | 'users' | 'catalog';
type CatalogType = CatalogCategory['type'];
type Tone = 'mint' | 'forest' | 'citrus';

const TABS: { value: AdminTab; label: string; icon: LucideIcon }[] = [
  { value: 'analytics', label: 'Аналитика', icon: BarChart3 },
  { value: 'users', label: 'Пользователи', icon: Users },
  { value: 'catalog', label: 'Справочник', icon: BookOpen },
];

const TONE_BUBBLES: Record<Tone, string> = {
  mint: 'bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200',
  forest: 'bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-mint-200',
  citrus: 'bg-citrus-50 text-[#8A5A00] dark:bg-citrus-400/10 dark:text-citrus-300',
};

const numberFormatter = new Intl.NumberFormat('ru-RU');

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

function pluralUsers(n: number): string {
  return plural(n, ['пользователь', 'пользователя', 'пользователей']);
}

function pluralEvents(n: number): string {
  return plural(n, ['событие', 'события', 'событий']);
}

const ERROR_BANNER_CLASSES =
  'rounded-2xl border border-[#C46A55]/40 bg-[#C46A55]/10 px-4 py-3 text-sm font-medium leading-relaxed text-[#9A4433] dark:text-[#F0A493]';
const FIELD_ERROR_CLASSES = 'mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]';

function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-2xl border border-[#C46A55]/40 bg-[#C46A55]/10 px-4 py-3.5 text-sm font-medium leading-relaxed text-[#9A4433] dark:text-[#F0A493] sm:flex-row sm:items-center sm:justify-between"
    >
      <span className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn btn-outline btn-sm shrink-0">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Повторить
        </button>
      )}
    </div>
  );
}

function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-line bg-surface/60 px-6 py-14 text-center text-sm text-muted">
      <Loader2 className="h-6 w-6 animate-spin text-forest dark:text-mint-300" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function CardHeader({
  icon: Icon,
  title,
  subtitle,
  tone = 'mint',
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  tone?: Tone;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl', TONE_BUBBLES[tone])}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h2 className="font-display text-base font-bold tracking-tight text-ink sm:text-lg">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{subtitle}</p>}
      </div>
    </div>
  );
}

/* -------------------------------- Analytics -------------------------------- */

function KpiCard({
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  hint?: string;
  tone: Tone;
}) {
  return (
    <div className="card-flat flex min-w-0 flex-col p-3.5 sm:p-4">
      <div className="flex items-center gap-2">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', TONE_BUBBLES[tone])}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <p className="min-w-0 text-[11.5px] font-semibold leading-tight text-muted sm:text-xs">{label}</p>
      </div>
      <p className="mt-2.5 font-display text-[26px] font-extrabold leading-none tracking-tight text-ink tabular-nums sm:text-[28px]">
        {formatNumber(value)}
      </p>
      {hint && <p className="mt-1.5 text-[11px] leading-snug text-muted">{hint}</p>}
    </div>
  );
}

const EXPORT_TYPES: { type: string; label: string; hint: string; icon: LucideIcon }[] = [
  { type: 'users', label: 'Пользователи', hint: 'профили и роли', icon: Users },
  { type: 'intakes', label: 'Приёмы', hint: 'все приёмы и курсы', icon: ClipboardList },
  { type: 'logs', label: 'Отметки', hint: 'журнал приёмов', icon: CheckCircle2 },
  { type: 'events', label: 'События', hint: 'аналитика', icon: Activity },
  { type: 'analyses', label: 'Анализы', hint: 'метаданные PDF', icon: FileText },
];

function eventDot(eventName: string): string {
  if (eventName === 'register' || eventName === 'login') return 'bg-forest dark:bg-mint-300';
  if (eventName.includes('missed')) return 'bg-citrus-400';
  if (eventName.includes('deleted') || eventName.includes('unsubscribed')) return 'bg-[#C46A55]';
  if (
    eventName.includes('taken') ||
    eventName.includes('completed') ||
    eventName.includes('uploaded') ||
    eventName.includes('added') ||
    eventName.includes('subscribed')
  ) {
    return 'bg-mint-400';
  }
  return 'bg-sage dark:bg-forest-400';
}

function eventActor(ev: AdminEvent): string {
  const name = ev.userName?.trim();
  const contact = ev.userContact
    ? formatContact(ev.userContact, ev.userContact.includes('@') ? 'email' : 'phone')
    : null;
  if (name && contact) return `${name} · ${contact}`;
  if (name) return name;
  if (contact) return contact;
  if (ev.userId != null) return `Пользователь #${ev.userId}`;
  return 'Система';
}

function summarizeProps(props: Record<string, unknown> | null | undefined): string {
  const entries = Object.entries(props || {});
  if (!entries.length) return '';
  const parts: string[] = [];
  let total = 0;
  for (const [key, value] of entries) {
    let text: string;
    if (Array.isArray(value)) text = value.map(String).join(', ');
    else if (value && typeof value === 'object') text = JSON.stringify(value);
    else text = String(value);
    if (text.length > 32) text = `${text.slice(0, 30)}…`;
    const part = `${key}: ${text}`;
    if (total + part.length > 110) {
      parts.push('…');
      break;
    }
    parts.push(part);
    total += part.length + 3;
  }
  return parts.join(' · ');
}

function AnalyticsTab() {
  const { showToast } = useToast();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await api.get<AdminOverview>('/admin/overview');
        if (!mountedRef.current) return;
        setOverview(data);
        setError(null);
      } catch (err) {
        if (!mountedRef.current) return;
        if (silent) showToast(api.errorMessage(err), 'error');
        else setError(api.errorMessage(err));
      } finally {
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [showToast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const handleExport = async (type: string, label: string) => {
    if (exporting) return;
    setExporting(type);
    try {
      await api.download(`/admin/export?type=${type}`, `vitapulse-${type}.csv`);
      showToast(`CSV-файл «${label}» скачан`);
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setExporting(null);
    }
  };

  if (loading && !overview) return <LoadingBlock label="Считаем аналитику…" />;
  if (error && !overview) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (!overview) return null;

  const { totals, funnel, retention, activity, recentEvents } = overview;
  const today = todayLocal();
  const maxActivity = Math.max(1, ...activity.map((p) => p.count));
  const total14 = activity.reduce((sum, p) => sum + p.count, 0);
  const peak14 = activity.reduce((max, p) => Math.max(max, p.count), 0);

  const kpis: { label: string; value: number; hint: string; icon: LucideIcon; tone: Tone }[] = [
    { label: 'Пользователи', value: totals.users, hint: 'с ролью «пользователь»', icon: Users, tone: 'forest' },
    { label: 'Активны за 7 дней', value: totals.active7d, hint: 'были события за неделю', icon: TrendingUp, tone: 'mint' },
    { label: 'Входы', value: totals.logins, hint: 'события входа в аккаунт', icon: LogIn, tone: 'mint' },
    { label: 'Приёмы', value: totals.intakes, hint: 'создано пользователями', icon: ClipboardList, tone: 'forest' },
    { label: 'Отметки', value: totals.marks, hint: 'приёмов принято', icon: CheckCircle2, tone: 'mint' },
    { label: 'Пропуски', value: totals.missed, hint: 'событий пропуска', icon: AlertCircle, tone: 'citrus' },
    { label: 'Опросы', value: totals.surveys, hint: 'пройдено опросов', icon: ClipboardCheck, tone: 'mint' },
    { label: 'PDF-анализы', value: totals.pdfs, hint: 'загружено файлов', icon: FileText, tone: 'forest' },
    { label: 'События', value: totals.events, hint: 'всего записей аналитики', icon: Activity, tone: 'forest' },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          Обновлено: {formatDateTime(overview.generatedAt) || 'только что'}
        </p>
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={refreshing || loading}
          className="btn btn-outline btn-sm"
        >
          {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {refreshing ? 'Обновляем…' : 'Обновить данные'}
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {/* KPI */}
      <section aria-label="Ключевые показатели" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.label} {...kpi} />
        ))}
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Funnel */}
        <section className="card min-w-0 p-4 sm:p-5 lg:col-span-7" aria-label="Воронка пользователей">
          <CardHeader
            icon={TrendingUp}
            title="Воронка пользователей"
            subtitle="Сколько зарегистрированных дошли до каждого шага"
          />
          {funnel.length === 0 ? (
            <p className="mt-4 text-sm text-muted">Пока нет данных для построения воронки.</p>
          ) : (
            <ol className="mt-5 space-y-4">
              {funnel.map((step, index) => {
                const width = Math.max(0, Math.min(100, step.conversionFromStart));
                return (
                  <li key={step.key}>
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-[11px] font-bold text-forest dark:bg-forest-400/20 dark:text-mint-200">
                          {index + 1}
                        </span>
                        <span className="min-w-0 truncate text-sm font-semibold text-ink">{step.label}</span>
                      </div>
                      <span className="shrink-0 whitespace-nowrap">
                        <span className="font-display text-base font-extrabold tabular-nums text-ink">
                          {formatNumber(step.users)}
                        </span>
                        <span className="ml-1 text-[11px] text-muted">чел.</span>
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface2">
                      <div
                        className={cn(
                          'h-full rounded-full transition-[width] duration-500',
                          index === 0 ? 'bg-forest' : 'bg-mint-400',
                        )}
                        style={{ width: `${width}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                      {index === 0
                        ? 'База воронки: все зарегистрированные пользователи (100%)'
                        : step.users === 0
                          ? '0% от регистраций · пока ни один пользователь не дошёл до этого шага'
                          : `${step.conversionFromStart}% от регистраций · ${step.conversionFromPrev ?? 0}% от предыдущего шага`}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Retention */}
        <section className="card min-w-0 p-4 sm:p-5 lg:col-span-5" aria-label="Retention по дням">
          <CardHeader
            icon={Users}
            title="Retention"
            subtitle="Возвращаемость пользователей на 1-й, 7-й и 30-й день после регистрации"
            tone="forest"
          />
          <div className="mt-4 space-y-2.5">
            {retention.map((row) => (
              <div key={row.days} className="rounded-2xl border border-line/60 bg-surface2/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-7 shrink-0 items-center justify-center rounded-lg bg-forest px-2 text-[11px] font-bold text-white">
                      {row.label}
                    </span>
                    <span className="min-w-0 truncate text-[13px] font-semibold text-ink">{row.title}</span>
                  </div>
                  <span className="shrink-0 font-display text-lg font-extrabold tabular-nums leading-none text-ink">
                    {row.percent}%
                  </span>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-mint-400 transition-[width] duration-500"
                    style={{ width: `${Math.max(0, Math.min(100, row.percent))}%` }}
                  />
                </div>
                <p className="mt-2 text-[11.5px] leading-snug text-muted">
                  {row.eligible > 0
                    ? `Вернулись ${row.returned} из ${row.eligible} · база: регистрации старше ${row.days} ${plural(row.days, ['дня', 'дней', 'дней'])}`
                    : `Пока мало данных: нужны пользователи, зарегистрированные более ${row.days} ${plural(row.days, ['дня', 'дней', 'дней'])} назад`}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Возврат засчитывается, если у пользователя было любое событие в сервисе на N-й день или позже.
          </p>
        </section>

        {/* Activity chart */}
        <section className="card min-w-0 p-4 sm:p-5 lg:col-span-7" aria-label="Активность за 14 дней">
          <CardHeader
            icon={Activity}
            title="Активность за 14 дней"
            subtitle={
              total14 > 0
                ? `События аналитики по дням · всего ${formatNumber(total14)}, максимум за день — ${formatNumber(peak14)}`
                : 'События аналитики по дням · пока ни одного события'
            }
          />
          <div
            role="img"
            aria-label={`Столбчатый график активности за последние 14 дней: всего ${total14} ${pluralEvents(total14)}, максимум ${peak14} за день`}
            className="mt-5"
          >
            <div className="flex items-end gap-1 sm:gap-2" aria-hidden="true">
              {activity.map((point) => {
                const isToday = point.date === today;
                const height = point.count > 0 ? Math.max(6, Math.round((point.count / maxActivity) * 100)) : 0;
                return (
                  <div
                    key={point.date}
                    className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
                    title={`${formatDateRu(point.date)}: ${point.count} ${pluralEvents(point.count)}`}
                  >
                    <span
                      className={cn(
                        'max-w-full truncate text-[10px] font-semibold leading-none tabular-nums',
                        isToday ? 'text-forest dark:text-mint-200' : 'text-muted',
                      )}
                    >
                      {point.count > 0 ? point.count : '\u00A0'}
                    </span>
                    <div className="flex h-32 w-full items-end sm:h-40">
                      <div
                        className={cn(
                          'w-full rounded-t-md transition-[height] duration-500',
                          point.count === 0
                            ? 'rounded-full bg-line'
                            : isToday
                              ? 'bg-forest dark:bg-mint-400'
                              : 'bg-mint-400/75 dark:bg-mint-400/50',
                        )}
                        style={{ height: point.count > 0 ? `${height}%` : '3px' }}
                      />
                    </div>
                    <span
                      className={cn(
                        'text-[10px] leading-none tabular-nums',
                        isToday ? 'font-bold text-ink' : 'text-muted',
                      )}
                    >
                      {point.date.slice(8, 10)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
            Под числами — день месяца. Тёмным выделен сегодняшний день, числа над столбцами — количество событий за день.
          </p>
        </section>

        {/* CSV export */}
        <section className="card flex min-w-0 flex-col p-4 sm:p-5 lg:col-span-5" aria-label="Выгрузка данных в CSV">
          <CardHeader
            icon={FileDown}
            title="Выгрузка данных"
            subtitle="CSV с BOM — корректно открывается в Excel и Google Таблицах"
            tone="forest"
          />
          <div className="mt-4 grid flex-1 grid-cols-1 content-start gap-2 min-[420px]:grid-cols-2">
            {EXPORT_TYPES.map((item) => {
              const Icon = item.icon;
              const busy = exporting === item.type;
              return (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => void handleExport(item.type, item.label)}
                  disabled={!!exporting}
                  className="flex min-h-[54px] min-w-0 items-center gap-2.5 rounded-2xl border border-line bg-surface px-3 py-2 text-left transition hover:border-forest/40 hover:bg-surface2/60 disabled:opacity-60"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface2 text-forest dark:bg-forest-400/20 dark:text-mint-200">
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-ink">{item.label}</span>
                    <span className="block truncate text-[11px] text-muted">{item.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            В выгрузку попадают данные всех пользователей. Файл формируется на сервере в момент нажатия.
          </p>
        </section>

        {/* Recent events */}
        <section className="card min-w-0 p-4 sm:p-5 lg:col-span-12" aria-label="Последние события">
          <CardHeader
            icon={Activity}
            title="Последние события"
            subtitle="Что пользователи делали в сервисе: регистрации, входы, приёмы, опросы и загрузки PDF"
          />
          {recentEvents.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed border-line bg-surface2/40 px-4 py-6 text-center text-sm leading-relaxed text-muted">
              Событий пока нет — они появятся, как только пользователи начнут действовать в сервисе.
            </p>
          ) : (
            <ul className="mt-4 grid grid-cols-1 gap-x-8 lg:grid-cols-2">
              {recentEvents.map((ev) => {
                const summary = summarizeProps(ev.properties);
                return (
                  <li
                    key={ev.id}
                    className="flex min-w-0 items-start gap-3 border-b border-line/50 py-2.5 last:border-b-0 lg:[&:nth-last-child(2)]:border-b-0"
                  >
                    <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', eventDot(ev.eventName))} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <p className="min-w-0 text-[13.5px] font-semibold leading-snug text-ink">{ev.label}</p>
                        <span className="shrink-0 text-[11.5px] text-muted" title={formatDateTime(ev.createdAt)}>
                          {timeAgo(ev.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 break-words text-[12px] leading-relaxed text-muted">
                        {eventActor(ev)}
                        {summary && <span className="text-muted/80"> · {summary}</span>}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
            Показаны последние {recentEvents.length} {plural(recentEvents.length, ['событие', 'события', 'событий'])}. Полная история доступна в выгрузке «События».
          </p>
        </section>
      </div>
    </div>
  );
}

/* ---------------------------------- Users ---------------------------------- */

function UserCard({
  user,
  isSelf,
  onBlockToggle,
  onRoleToggle,
}: {
  user: AdminUser;
  isSelf: boolean;
  onBlockToggle: () => void;
  onRoleToggle: () => void;
}) {
  const displayName = user.name?.trim() || 'Без имени';
  const contact = formatContact(user.contact, user.contactType);
  const stats: { label: string; value: number }[] = [
    { label: 'Приёмы', value: user.stats.intakes },
    { label: 'Отметки', value: user.stats.marks },
    { label: 'Опросы', value: user.stats.surveys },
    { label: 'PDF', value: user.stats.analyses },
  ];

  return (
    <li className={cn('card flex min-w-0 flex-col p-4 sm:p-5', user.isBlocked && 'border-citrus-400/60')}>
      <div className="flex items-start gap-3">
        {user.avatar ? (
          <img src={user.avatar} alt="" className="h-11 w-11 shrink-0 rounded-2xl object-cover" />
        ) : (
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-display text-sm font-extrabold text-white"
            style={{ backgroundColor: avatarColor(user.contact) }}
            aria-hidden="true"
          >
            {initials(user.name, user.contact)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="min-w-0 break-words font-display text-[15px] font-bold leading-tight text-ink">
              {displayName}
            </p>
            {user.role === 'admin' && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-forest-300/50 bg-forest-50 px-2 py-0.5 text-[10.5px] font-bold text-forest-700 dark:border-forest-400/40 dark:bg-forest-400/15 dark:text-mint-200">
                <Shield className="h-3 w-3" aria-hidden="true" />
                Админ
              </span>
            )}
            {isSelf && (
              <span className="shrink-0 rounded-full border border-line bg-surface2 px-2 py-0.5 text-[10.5px] font-semibold text-muted">
                Это вы
              </span>
            )}
            {user.isBlocked && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-citrus-400/50 bg-citrus-50 px-2 py-0.5 text-[10.5px] font-bold text-[#8A5A00] dark:border-citrus-400/30 dark:bg-citrus-400/10 dark:text-citrus-200">
                <Ban className="h-3 w-3" aria-hidden="true" />
                Заблокирован
              </span>
            )}
          </div>
          <p className="mt-1 break-all text-[13px] leading-snug text-muted">{contact}</p>
          <p className="mt-1 text-[11.5px] leading-snug text-muted">
            С нами с {formatDateRu(user.createdAt.slice(0, 10), { year: true })}
            {user.age ? ` · ${ageLabel(user.age)}` : ''}
          </p>
        </div>
      </div>

      <dl className="mt-3.5 grid grid-cols-4 gap-1.5 rounded-2xl bg-surface2/60 p-2 text-center">
        {stats.map((stat) => (
          <div key={stat.label} className="flex min-w-0 flex-col-reverse">
            <dt className="truncate text-[10.5px] font-medium text-muted">{stat.label}</dt>
            <dd className="font-display text-base font-extrabold leading-tight text-ink tabular-nums">
              {formatNumber(stat.value)}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 flex items-center gap-1.5 text-[11.5px] leading-snug text-muted">
        <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {user.stats.lastActivity
          ? `Последняя активность: ${timeAgo(user.stats.lastActivity)}`
          : 'Активности пока не было'}
      </p>

      <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line/50 pt-3.5">
        {isSelf ? (
          <p className="text-[11.5px] leading-relaxed text-muted">
            Это ваш аккаунт — роль и блокировку изменить нельзя.
          </p>
        ) : (
          <>
            <button
              type="button"
              onClick={onBlockToggle}
              aria-label={`${user.isBlocked ? 'Разблокировать' : 'Заблокировать'}: ${displayName}`}
              className={cn('btn btn-sm', user.isBlocked ? 'btn-primary' : 'btn-outline')}
            >
              {user.isBlocked ? (
                <LockOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Ban className="h-4 w-4" aria-hidden="true" />
              )}
              {user.isBlocked ? 'Разблокировать' : 'Заблокировать'}
            </button>
            <button
              type="button"
              onClick={onRoleToggle}
              aria-label={`${user.role === 'admin' ? 'Сделать пользователем' : 'Сделать администратором'}: ${displayName}`}
              className="btn btn-outline btn-sm"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
              {user.role === 'admin' ? 'Сделать пользователем' : 'Сделать админом'}
            </button>
          </>
        )}
      </div>
    </li>
  );
}

function CreateUserModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (user: User) => void;
}) {
  const [contact, setContact] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<Role>('user');
  const [errors, setErrors] = useState<{ contact?: string; name?: string; password?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setContact('');
    setName('');
    setPassword('');
    setShowPassword(false);
    setRole('user');
    setErrors({});
    setSaving(false);
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const next: typeof errors = {};
    const cleanContact = contact.trim();
    if (!cleanContact) next.contact = 'Укажите e-mail или телефон';
    if (name.trim().length > 120) next.name = 'ФИО не должно быть длиннее 120 символов';
    if (!password) next.password = 'Придумайте пароль для входа';
    else if (password.length < 6) next.password = 'Пароль должен содержать не менее 6 символов';
    else if (password.length > 72) next.password = 'Пароль слишком длинный (максимум 72 символа)';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const res = await api.post<{ user: User }>('/admin/users', {
        contact: cleanContact,
        name: name.trim(),
        password,
        role,
      });
      onCreated(res.user);
    } catch (err) {
      if (mountedRef.current) setErrors({ form: api.errorMessage(err) });
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const passwordType = showPassword ? 'text' : 'password';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Новый пользователь"
      description="Аккаунт создаётся сразу активным — передайте пользователю e-mail или телефон и пароль для входа."
      size="md"
      dismissible={!saving}
      footer={
        <>
          <button type="button" className="btn btn-outline w-full sm:w-auto" onClick={onClose} disabled={saving}>
            Отмена
          </button>
          <button type="submit" form="admin-create-user-form" className="btn btn-primary w-full sm:w-auto" disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            {saving ? 'Создаём…' : 'Создать пользователя'}
          </button>
        </>
      }
    >
      <form id="admin-create-user-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && (
          <div role="alert" className={ERROR_BANNER_CLASSES}>
            {errors.form}
          </div>
        )}

        <div>
          <label htmlFor="new-user-contact" className="label">
            E-mail или телефон <span className="text-[#B0503B]">*</span>
          </label>
          <input
            id="new-user-contact"
            type="text"
            value={contact}
            onChange={(e) => {
              setContact(e.target.value);
              if (errors.contact || errors.form) setErrors((prev) => ({ ...prev, contact: undefined, form: undefined }));
            }}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="name@example.com или +7 999 123-45-67"
            className={cn('input', errors.contact && 'input-error')}
          />
          {errors.contact ? (
            <p role="alert" className={FIELD_ERROR_CLASSES}>
              {errors.contact}
            </p>
          ) : (
            <p className="hint mt-1.5">Этот контакт пользователь будет вводить при входе.</p>
          )}
        </div>

        <div>
          <label htmlFor="new-user-name" className="label">
            ФИО или имя
          </label>
          <input
            id="new-user-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name || errors.form) setErrors((prev) => ({ ...prev, name: undefined, form: undefined }));
            }}
            maxLength={120}
            autoComplete="off"
            placeholder="Например, Анна Петрова"
            className={cn('input', errors.name && 'input-error')}
          />
          {errors.name ? (
            <p role="alert" className={FIELD_ERROR_CLASSES}>
              {errors.name}
            </p>
          ) : (
            <p className="hint mt-1.5">Необязательно — пользователь сможет указать имя сам в профиле.</p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="new-user-password" className="label !mb-0">
              Пароль <span className="text-[#B0503B]">*</span>
            </label>
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-muted transition hover:bg-surface2 hover:text-ink"
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              {showPassword ? 'Скрыть' : 'Показать'}
            </button>
          </div>
          <input
            id="new-user-password"
            type={passwordType}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (errors.password || errors.form) setErrors((prev) => ({ ...prev, password: undefined, form: undefined }));
            }}
            autoComplete="new-password"
            placeholder="Не короче 6 символов"
            className={cn('input mt-1.5', errors.password && 'input-error')}
          />
          {errors.password ? (
            <p role="alert" className={FIELD_ERROR_CLASSES}>
              {errors.password}
            </p>
          ) : (
            <p className="hint mt-1.5">От 6 до 72 символов. Придумайте временный пароль и передайте его пользователю.</p>
          )}
        </div>

        <fieldset>
          <legend className="label">Роль</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['user', 'admin'] as Role[]).map((value) => {
              const active = role === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRole(value)}
                  className={cn(
                    'min-h-[56px] rounded-2xl border px-3 py-2 text-left transition',
                    active
                      ? 'border-forest bg-forest text-white'
                      : 'border-line bg-surface text-ink hover:border-forest/40 hover:bg-surface2/60',
                  )}
                >
                  <span className="block text-[13px] font-semibold leading-tight">
                    {value === 'admin' ? 'Администратор' : 'Пользователь'}
                  </span>
                  <span className={cn('mt-0.5 block text-[11px] font-medium leading-snug', active ? 'text-white/75' : 'text-muted')}>
                    {value === 'admin' ? 'Доступ к админ-панели' : 'Трекер приёмов и анализов'}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

type UserAction = { kind: 'block' | 'unblock' | 'role'; user: AdminUser };

function UsersTab() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [action, setAction] = useState<UserAction | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  const firstLoadRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [q]);

  const load = useCallback(
    async (mode: 'initial' | 'search' | 'refresh' = 'initial') => {
      const seq = ++seqRef.current;
      if (mode === 'initial') setLoading(true);
      else setRefreshing(true);
      try {
        const query = debouncedQ ? `?q=${encodeURIComponent(debouncedQ)}` : '';
        const res = await api.get<{ items: AdminUser[]; total: number }>(`/admin/users${query}`);
        if (seq !== seqRef.current || !mountedRef.current) return;
        setItems(res.items);
        setTotal(res.total);
        setError(null);
      } catch (err) {
        if (seq !== seqRef.current || !mountedRef.current) return;
        if (mode === 'initial') setError(api.errorMessage(err));
        else showToast(api.errorMessage(err), 'error');
      } finally {
        if (seq === seqRef.current && mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [debouncedQ, showToast],
  );

  useEffect(() => {
    const mode = firstLoadRef.current ? 'initial' : 'search';
    firstLoadRef.current = false;
    void load(mode);
  }, [load]);

  const handleCreated = (created: User) => {
    setCreateOpen(false);
    showToast(`Пользователь «${userDisplayName(created)}» создан`);
    if (debouncedQ) {
      // Drop the search filter so the new user is visible in the list.
      setQ('');
      setDebouncedQ('');
    } else {
      void load('refresh');
    }
  };

  const runAction = async () => {
    if (!action || actionLoading) return;
    const target = action.user;
    setActionLoading(true);
    try {
      if (action.kind === 'role') {
        const nextRole: Role = target.role === 'admin' ? 'user' : 'admin';
        const res = await api.patch<{ user: User }>(`/admin/users/${target.id}`, { role: nextRole });
        setItems((prev) => prev.map((u) => (u.id === target.id ? { ...u, ...res.user } : u)));
        showToast(
          nextRole === 'admin'
            ? `${userDisplayName(res.user)} теперь администратор`
            : `${userDisplayName(res.user)} теперь пользователь`,
        );
      } else {
        const nextBlocked = action.kind === 'block';
        const res = await api.patch<{ user: User }>(`/admin/users/${target.id}`, { isBlocked: nextBlocked });
        setItems((prev) => prev.map((u) => (u.id === target.id ? { ...u, ...res.user } : u)));
        showToast(
          nextBlocked
            ? `Аккаунт «${userDisplayName(res.user)}» заблокирован — вход закрыт`
            : `Аккаунт «${userDisplayName(res.user)}» разблокирован — вход снова доступен`,
        );
      }
      if (mountedRef.current) setAction(null);
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setActionLoading(false);
    }
  };

  const dialogTitle = !action
    ? ''
    : action.kind === 'block'
      ? 'Заблокировать пользователя?'
      : action.kind === 'unblock'
        ? 'Разблокировать пользователя?'
        : action.user.role === 'admin'
          ? 'Снять права администратора?'
          : 'Назначить администратора?';

  const dialogConfirmLabel = !action
    ? 'Подтвердить'
    : action.kind === 'block'
      ? 'Заблокировать'
      : action.kind === 'unblock'
        ? 'Разблокировать'
        : action.user.role === 'admin'
          ? 'Сделать пользователем'
          : 'Сделать администратором';

  const dialogTone =
    action?.kind === 'block' || (action?.kind === 'role' && action.user.role === 'admin') ? 'danger' : 'primary';

  const showFullLoader = loading && items.length === 0;
  const showError = !!error && items.length === 0 && !loading;
  const hasQuery = debouncedQ.length > 0;
  const totalLabel = hasQuery
    ? `Найдено: ${total} ${pluralUsers(total)}`
    : `Всего: ${total} ${pluralUsers(total)}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            inputMode="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Поиск по имени или контакту"
            aria-label="Поиск пользователей по имени или контакту"
            className="input !pl-10 !pr-11"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ('')}
              aria-label="Очистить поиск"
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-muted transition hover:bg-surface2 hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load('refresh')}
            disabled={refreshing}
            aria-label="Обновить список пользователей"
            title="Обновить список"
            className="btn btn-outline min-w-0 shrink-0 !px-3.5"
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="sm:hidden">Обновить</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="btn btn-primary min-w-0 flex-1 sm:flex-none"
          >
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Создать пользователя</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{loading && items.length === 0 ? 'Загружаем список…' : totalLabel}</span>
        {refreshing && !showFullLoader && (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Обновляем…
          </span>
        )}
      </div>

      {error && !showError && <ErrorBanner message={error} onRetry={() => void load('initial')} />}

      {showFullLoader ? (
        <LoadingBlock label="Загружаем пользователей…" />
      ) : showError ? (
        <ErrorBanner message={error || 'Не удалось загрузить пользователей'} onRetry={() => void load('initial')} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={hasQuery ? Search : Users}
          title={hasQuery ? 'Никого не нашли' : 'Пользователей пока нет'}
          description={
            hasQuery
              ? 'Попробуйте изменить запрос: поиск идёт по имени, e-mail и телефону.'
              : 'Создайте первый аккаунт — или дождитесь, пока кто-нибудь зарегистрируется сам.'
          }
          action={
            hasQuery ? (
              <button type="button" onClick={() => setQ('')} className="btn btn-outline">
                <X className="h-4 w-4" aria-hidden="true" />
                Сбросить поиск
              </button>
            ) : (
              <button type="button" onClick={() => setCreateOpen(true)} className="btn btn-primary">
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Создать пользователя
              </button>
            )
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:gap-4 xl:grid-cols-2">
          {items.map((item) => (
            <UserCard
              key={item.id}
              user={item}
              isSelf={item.id === currentUser?.id}
              onBlockToggle={() => setAction({ kind: item.isBlocked ? 'unblock' : 'block', user: item })}
              onRoleToggle={() => setAction({ kind: 'role', user: item })}
            />
          ))}
        </ul>
      )}

      <CreateUserModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={handleCreated} />

      <ConfirmDialog
        open={!!action}
        title={dialogTitle}
        description={
          action
            ? `${userDisplayName(action.user)} · ${formatContact(action.user.contact, action.user.contactType)}`
            : undefined
        }
        confirmLabel={dialogConfirmLabel}
        tone={dialogTone}
        loading={actionLoading}
        onConfirm={() => void runAction()}
        onCancel={() => {
          if (!actionLoading) setAction(null);
        }}
      >
        {action?.kind === 'block' && (
          <span>
            Пользователь не сможет войти в аккаунт, пока вы не снимете блокировку. Его приёмы, история и анализы
            сохранятся.
          </span>
        )}
        {action?.kind === 'unblock' && (
          <span>Пользователь снова сможет войти в VitaPulse со своим паролем. Возможно, стоит напомнить ему пароль.</span>
        )}
        {action?.kind === 'role' &&
          (action.user.role === 'admin' ? (
            <span>Пользователь потеряет доступ к админ-панели, аналитике и справочнику. Остальные данные сохранятся.</span>
          ) : (
            <span>Пользователь получит доступ к админ-панели: управлению пользователями, справочнику, аналитике и выгрузке CSV.</span>
          ))}
      </ConfirmDialog>
    </div>
  );
}

/* --------------------------------- Catalog --------------------------------- */

const CATALOG_TYPES: CatalogType[] = ['vitamin', 'mineral', 'supplement'];

const CATALOG_PLURAL: Record<CatalogType, string> = {
  vitamin: 'Витамины',
  mineral: 'Минералы',
  supplement: 'Добавки',
};

const CATALOG_TYPE_STYLES: Record<CatalogType, { icon: LucideIcon; bubble: string; chip: string }> = {
  vitamin: {
    icon: Sun,
    bubble: 'bg-citrus-50 text-citrus-600 dark:bg-citrus-400/15 dark:text-citrus-300',
    chip: 'border-citrus-400/40 bg-citrus-50 text-[#8A5A00] dark:border-citrus-400/30 dark:bg-citrus-400/10 dark:text-citrus-200',
  },
  mineral: {
    icon: Leaf,
    bubble: 'bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-mint-200',
    chip: 'border-forest-300/50 bg-forest-50 text-forest-700 dark:border-forest-400/40 dark:bg-forest-400/15 dark:text-forest-100',
  },
  supplement: {
    icon: Sparkles,
    bubble: 'bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200',
    chip: 'border-mint-400/50 bg-mint-50 text-forest-700 dark:border-mint-400/30 dark:bg-mint-400/15 dark:text-mint-200',
  },
};

function CatalogRow({
  item,
  onEdit,
  onDelete,
}: {
  item: CatalogCategory;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const style = CATALOG_TYPE_STYLES[item.type];
  const Icon = style.icon;
  return (
    <li className="flex min-w-0 items-start gap-3 rounded-2xl border border-line/60 bg-surface p-3.5 shadow-card sm:p-4">
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl', style.bubble)}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 break-words font-display text-[15px] font-bold leading-snug text-ink">{item.name}</p>
          <span
            className={cn(
              'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold leading-tight',
              style.chip,
            )}
          >
            {TYPE_LABELS[item.type]}
          </span>
        </div>
        {item.description ? (
          <p className="mt-1 break-words text-[12.5px] leading-relaxed text-muted">{item.description}</p>
        ) : (
          <p className="mt-1 text-[12.5px] italic leading-relaxed text-muted/70">Без описания</p>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Редактировать категорию «${item.name}»`}
          title="Редактировать"
          className="icon-btn !h-9 !w-9 !rounded-xl text-muted hover:text-ink"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Удалить категорию «${item.name}»`}
          title="Удалить"
          className="icon-btn !h-9 !w-9 !rounded-xl text-muted hover:!text-[#9A4433] dark:hover:!text-[#F0A493]"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

function CatalogFormModal({
  open,
  initial,
  defaultType,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: CatalogCategory | null;
  defaultType: CatalogType;
  onClose: () => void;
  onSaved: (item: CatalogCategory, created: boolean) => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<CatalogType>(defaultType);
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<{ name?: string; description?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setName(initial?.name || '');
    setType(initial?.type || defaultType);
    setDescription(initial?.description || '');
    setErrors({});
    setSaving(false);
  }, [open, initial, defaultType]);

  const creating = !initial;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const next: typeof errors = {};
    const cleanName = name.trim();
    if (cleanName.length < 2) next.name = 'Название должно содержать минимум 2 символа';
    else if (cleanName.length > 80) next.name = 'Название не должно быть длиннее 80 символов';
    if (description.trim().length > 400) next.description = 'Описание не должно быть длиннее 400 символов';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const body = { name: cleanName, type, description: description.trim() };
      const res = initial
        ? await api.patch<{ item: CatalogCategory }>(`/admin/catalog/${initial.id}`, body)
        : await api.post<{ item: CatalogCategory }>('/admin/catalog', body);
      onSaved(res.item, !initial);
    } catch (err) {
      if (mountedRef.current) setErrors({ form: api.errorMessage(err) });
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={creating ? 'Новая категория' : 'Редактировать категорию'}
      description={
        creating
          ? 'Категория появится в подсказках у пользователей при добавлении приёма.'
          : 'Изменения сразу увидят все пользователи в подсказках при добавлении приёма.'
      }
      size="md"
      dismissible={!saving}
      footer={
        <>
          <button type="button" className="btn btn-outline w-full sm:w-auto" onClick={onClose} disabled={saving}>
            Отмена
          </button>
          <button type="submit" form="admin-catalog-form" className="btn btn-primary w-full sm:w-auto" disabled={saving}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : creating ? (
              <Plus className="h-4 w-4" />
            ) : (
              <Pencil className="h-4 w-4" />
            )}
            {saving ? 'Сохраняем…' : creating ? 'Добавить категорию' : 'Сохранить изменения'}
          </button>
        </>
      }
    >
      <form id="admin-catalog-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && (
          <div role="alert" className={ERROR_BANNER_CLASSES}>
            {errors.form}
          </div>
        )}

        <div>
          <label htmlFor="catalog-name" className="label">
            Название <span className="text-[#B0503B]">*</span>
          </label>
          <input
            id="catalog-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name || errors.form) setErrors((prev) => ({ ...prev, name: undefined, form: undefined }));
            }}
            maxLength={80}
            autoComplete="off"
            placeholder="Например, Витамин D3"
            className={cn('input', errors.name && 'input-error')}
          />
          {errors.name ? (
            <p role="alert" className={FIELD_ERROR_CLASSES}>
              {errors.name}
            </p>
          ) : (
            <p className="hint mt-1.5">От 2 до 80 символов. Название должно быть понятным без пояснений.</p>
          )}
        </div>

        <fieldset>
          <legend className="label">Тип категории</legend>
          <div className="grid grid-cols-3 gap-2">
            {CATALOG_TYPES.map((value) => {
              const active = type === value;
              const Icon = CATALOG_TYPE_STYLES[value].icon;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setType(value)}
                  className={cn(
                    'flex min-h-[48px] min-w-0 items-center justify-center gap-1.5 rounded-2xl border px-2 text-[13px] font-semibold transition',
                    active
                      ? 'border-forest bg-forest text-white'
                      : 'border-line bg-surface text-ink hover:border-forest/40 hover:bg-surface2/60',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{TYPE_LABELS[value]}</span>
                </button>
              );
            })}
          </div>
          <p className="hint mt-1.5">
            Лекарства по назначению врача пользователи добавляют сами — в справочник они не входят.
          </p>
        </fieldset>

        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="catalog-description" className="label">
              Описание
            </label>
            <span className="mb-1.5 text-[11px] tabular-nums text-muted">{description.length} / 400</span>
          </div>
          <textarea
            id="catalog-description"
            rows={3}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (errors.description || errors.form) {
                setErrors((prev) => ({ ...prev, description: undefined, form: undefined }));
              }
            }}
            maxLength={400}
            placeholder="Коротко: для чего обычно используют и на что обратить внимание"
            className={cn('input min-h-[96px] resize-y', errors.description && 'input-error')}
          />
          {errors.description ? (
            <p role="alert" className={FIELD_ERROR_CLASSES}>
              {errors.description}
            </p>
          ) : (
            <p className="hint mt-1.5">Необязательно. Короткая подсказка для пользователей, без назначений и доз.</p>
          )}
        </div>
      </form>
    </Modal>
  );
}

function CatalogTab() {
  const { showToast } = useToast();
  const [items, setItems] = useState<CatalogCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | CatalogType>('all');
  const [formState, setFormState] = useState<{ item: CatalogCategory | null; defaultType: CatalogType } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CatalogCategory | null>(null);
  const [deleting, setDeleting] = useState(false);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(
    async (silent = false) => {
      const seq = ++seqRef.current;
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await api.get<{ items: CatalogCategory[] }>('/admin/catalog');
        if (seq !== seqRef.current || !mountedRef.current) return;
        setItems(res.items);
        setError(null);
      } catch (err) {
        if (seq !== seqRef.current || !mountedRef.current) return;
        if (silent) showToast(api.errorMessage(err), 'error');
        else setError(api.errorMessage(err));
      } finally {
        if (seq === seqRef.current && mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [showToast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const counts: Record<CatalogType, number> = {
    vitamin: items.filter((i) => i.type === 'vitamin').length,
    mineral: items.filter((i) => i.type === 'mineral').length,
    supplement: items.filter((i) => i.type === 'supplement').length,
  };
  const filters: { value: 'all' | CatalogType; label: string; count: number }[] = [
    { value: 'all', label: 'Все', count: items.length },
    ...CATALOG_TYPES.map((value) => ({ value, label: CATALOG_PLURAL[value], count: counts[value] })),
  ];
  const visible = filter === 'all' ? items : items.filter((i) => i.type === filter);
  const defaultType: CatalogType = filter === 'all' ? 'vitamin' : filter;

  const openCreate = () => setFormState({ item: null, defaultType });
  const openEdit = (item: CatalogCategory) => setFormState({ item, defaultType: item.type });

  const handleSaved = (item: CatalogCategory, created: boolean) => {
    setFormState(null);
    showToast(created ? `Категория «${item.name}» добавлена` : `Категория «${item.name}» обновлена`);
    void load(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/catalog/${deleteTarget.id}`);
      const name = deleteTarget.name;
      setItems((prev) => prev.filter((i) => i.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast(`Категория «${name}» удалена`);
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setDeleting(false);
    }
  };

  const showFullLoader = loading && items.length === 0;
  const showError = !!error && items.length === 0 && !loading;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap" role="group" aria-label="Фильтр категорий по типу">
          {filters.map((item) => {
            const active = filter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.value)}
                className={cn(
                  'inline-flex min-h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-2xl border px-3 text-[13px] font-semibold transition',
                  active
                    ? 'border-forest bg-forest text-white shadow-[0_8px_20px_-12px_rgba(31,111,92,0.9)]'
                    : 'border-line bg-surface text-ink hover:border-forest/40 hover:bg-surface2/60',
                )}
              >
                <span className="truncate">{item.label}</span>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold leading-none tabular-nums',
                    active ? 'bg-white/20 text-white' : 'bg-surface2 text-muted',
                  )}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={refreshing}
            aria-label="Обновить справочник"
            title="Обновить справочник"
            className="btn btn-outline min-w-0 shrink-0 !px-3.5"
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="lg:hidden">Обновить</span>
          </button>
          <button type="button" onClick={openCreate} className="btn btn-primary min-w-0 flex-1 lg:flex-none">
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Добавить категорию</span>
          </button>
        </div>
      </div>

      <p className="flex items-start gap-2 rounded-2xl border border-line/60 bg-surface2/40 px-3.5 py-2.5 text-xs leading-relaxed text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-forest dark:text-mint-300" aria-hidden="true" />
        <span>
          Справочник подсказывает пользователям названия и типы при добавлении приёма. Удаление категории не меняет уже
          созданные приёмы — оно влияет только на будущие подсказки.
        </span>
      </p>

      {error && !showError && <ErrorBanner message={error} onRetry={() => void load()} />}

      {showFullLoader ? (
        <LoadingBlock label="Загружаем справочник…" />
      ) : showError ? (
        <ErrorBanner message={error || 'Не удалось загрузить справочник'} onRetry={() => void load()} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={items.length === 0 ? 'Справочник пока пуст' : 'В этой группе пока нет категорий'}
          description={
            items.length === 0
              ? 'Добавьте первые категории — например, витамин D3, магний или омега-3. Они появятся в подсказках у пользователей.'
              : 'Добавьте категорию в выбранную группу или загляните в другие разделы справочника.'
          }
          action={
            <button type="button" onClick={openCreate} className="btn btn-primary">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Добавить категорию
            </button>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 lg:gap-3">
          {visible.map((item) => (
            <CatalogRow
              key={item.id}
              item={item}
              onEdit={() => openEdit(item)}
              onDelete={() => setDeleteTarget(item)}
            />
          ))}
        </ul>
      )}

      <CatalogFormModal
        open={!!formState}
        initial={formState?.item ?? null}
        defaultType={formState?.defaultType ?? 'vitamin'}
        onClose={() => setFormState(null)}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Удалить категорию?"
        description={deleteTarget ? `${deleteTarget.name} · ${TYPE_LABELS[deleteTarget.type]}` : undefined}
        confirmLabel="Удалить"
        tone="danger"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      >
        <span>
          Категория исчезнет из подсказок при добавлении приёмов. Уже созданные приёмы и их история сохранятся.
        </span>
      </ConfirmDialog>
    </div>
  );
}

/* ---------------------------------- Page ----------------------------------- */

export default function AdminPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: AdminTab = tabParam === 'users' || tabParam === 'catalog' ? tabParam : 'analytics';

  const setTab = (next: AdminTab) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'analytics') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  if (!user || user.role !== 'admin') return null;

  return (
    <div>
      <PageIntro
        eyebrow="Администрирование"
        title="Панель администратора"
        subtitle="Пользователи, справочник категорий и продуктовая аналитика: видно, как люди проходят путь от регистрации до загрузки анализов."
      />

      <div className="mb-4 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-center sm:justify-between">
        <nav
          aria-label="Разделы админ-панели"
          className="grid grid-cols-3 gap-1 rounded-2xl border border-line/60 bg-surface2/70 p-1 sm:inline-flex"
        >
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setTab(item.value)}
                className={cn(
                  'inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition sm:gap-2 sm:px-4 sm:text-[13px]',
                  active
                    ? 'bg-surface text-forest shadow-card dark:bg-forest-400/20 dark:text-mint-200'
                    : 'text-muted hover:bg-surface/60 hover:text-ink',
                )}
              >
                <Icon className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <p className="hidden items-center gap-1.5 text-xs leading-relaxed text-muted lg:flex">
          <Shield className="h-3.5 w-3.5 shrink-0 text-forest dark:text-mint-300" aria-hidden="true" />
          Раздел виден только администраторам
        </p>
      </div>

      {tab === 'analytics' && <AnalyticsTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'catalog' && <CatalogTab />}
    </div>
  );
}
