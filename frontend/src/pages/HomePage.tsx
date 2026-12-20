import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ClipboardList,
  Flame,
  Loader2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import ProgressRing from '../components/ProgressRing';
import EmptyState from '../components/EmptyState';
import NotesPanel from '../components/NotesPanel';
import TypeBadge, { DoctorBadge } from '../components/TypeBadge';
import { IntakeIconBubble } from '../components/IntakeIcon';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import {
  addDays,
  formatDateChip,
  formatDateRu,
  formatDateShort,
  formatDayLabel,
  todayLocal,
} from '../lib/date';
import { cn, firstName, plural as pluralWord } from '../lib/utils';
import type { DayData, DayItem, Intake } from '../types';

function timeOf(iso: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(dt);
}

function progressMessage(taken: number, total: number, isToday: boolean): string {
  if (total === 0) return 'На этот день приёмов нет — самое время добавить что-то в расписание.';
  if (taken === total) return 'Все приёмы отмечены. Отличная работа — берегите этот ритм!';
  if (!isToday) {
    if (taken === 0) return 'В этот день приёмов не отмечено. Если что-то принимали — отметьте задним числом.';
    return `Отмечено ${taken} из ${total}. Если остальные приёмы были — отметьте их задним числом.`;
  }
  if (taken === 0) return 'День только начинается. Отмечайте приёмы по мере того, как они сделаны.';
  const percent = Math.round((taken / total) * 100);
  if (percent >= 50) return 'Больше половины пути пройдено — вы уверенно идёте к цели.';
  return 'Хорошее начало! Остальные приёмы ждут своего времени.';
}

export default function HomePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const today = todayLocal();

  const [selectedDate, setSelectedDate] = useState(today);
  const [day, setDay] = useState<DayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());

  const requestSeq = useRef(0);
  const selectedRef = useRef(selectedDate);
  selectedRef.current = selectedDate;

  const loadDay = useCallback(async (date: string, silent = false) => {
    const seq = ++requestSeq.current;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (seq === requestSeq.current) {
        setLoading(false);
        setDay((prev) => (prev && prev.date === date ? prev : prev));
      }
      return;
    }
    if (!silent) setLoading(true);
    try {
      const data = await api.get<DayData>(`/day?date=${encodeURIComponent(date)}`);
      if (seq !== requestSeq.current) return;
      setDay(data);
      setError(null);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setError(api.errorMessage(err));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPending(new Set());
    setError(null);
    void loadDay(selectedDate);
  }, [selectedDate, loadDay]);

  // Keep the current day fresh (statuses change as time passes) and update after sleep/offline.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void loadDay(selectedRef.current, true);
      }
    };
    const interval = window.setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [loadDay]);

  const stripDays = useMemo(() => {
    const result: string[] = [];
    for (let i = 6; i >= 0; i -= 1) result.push(addDays(today, -i));
    return result;
  }, [today]);

  const isToday = selectedDate === today;
  const data = day && day.date === selectedDate ? day : null;

  const handleToggle = async (item: DayItem) => {
    if (pending.has(item.key)) return;
    // Future slots of today cannot be marked as taken yet (the server enforces this as well).
    if (item.date === today && item.status !== 'taken' && item.slotTime > (data?.nowTime || '')) return;
    setPending((prev) => new Set(prev).add(item.key));
    try {
      if (item.status === 'taken') {
        if (!item.logId) return;
        await api.delete(`/marks/${item.logId}`);
        showToast('Отметка снята — приём снова в списке ожидающих', 'info');
      } else {
        const res = await api.post<{ log: { id: number; backfilled: boolean }; created: boolean }>(
          `/intakes/${item.intake.id}/marks`,
          { date: item.date, slotTime: item.slotTime },
        );
        if (!res.created) {
          showToast('Этот приём уже отмечен', 'info');
        } else if (item.date < today) {
          showToast('Приём отмечен задним числом — сохранили с пометкой', 'success');
        } else {
          const allDone = data && data.progress.taken + 1 >= data.progress.total;
          showToast(allDone ? 'Все приёмы на сегодня отмечены. Так держать!' : 'Приём отмечен — так держать!', 'success');
        }
      }
      await loadDay(selectedDate, true);
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      setPending((prev) => {
        const next = new Set(prev);
        next.delete(item.key);
        return next;
      });
    }
  };

  const greetingName = firstName(user?.name, user?.contact);
  const title = isToday ? `Здравствуйте, ${greetingName}!` : formatDayLabel(selectedDate, today);
  const subtitle = isToday
    ? 'Отметьте выполненные приёмы — так проще видеть картину дня и не держать всё в голове.'
    : 'Можно отметить приём задним числом: он сохранится в истории с пометкой «задним числом».';

  const items = data?.items ?? [];
  const takenCount = data?.progress.taken ?? 0;
  const totalCount = data?.progress.total ?? 0;
  const percent = data?.progress.percent ?? 0;
  const streak = data?.streak ?? 0;
  const dueCount = items.filter((i) => i.due).length;
  const missedCount = items.filter((i) => i.status === 'missed').length;

  return (
    <div>
      <PageIntro
        title={title}
        subtitle={subtitle}
        actions={
          <Link to="/intakes?new=1" className="btn btn-cta">
            <Plus className="h-4 w-4" />
            Добавить приём
          </Link>
        }
      />

      {/* Date navigation */}
      <section aria-label="Выбор даты" className="card mb-4 p-3.5 sm:mb-5 sm:p-4">
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {stripDays.map((date) => {
            const chip = formatDateChip(date);
            const active = date === selectedDate;
            const isCurrent = date === today;
            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelectedDate(date)}
                aria-pressed={active}
                aria-label={`${formatDateRu(date, { weekday: true })}${isCurrent ? ', сегодня' : ''}`}
                className={cn(
                  'relative flex min-h-[64px] flex-col items-center justify-center gap-0.5 rounded-2xl border px-1 py-2 transition',
                  active
                    ? 'border-forest bg-forest text-white shadow-[0_10px_20px_-12px_rgba(31,111,92,0.9)]'
                    : isCurrent
                      ? 'border-forest/35 bg-forest-50/70 text-forest hover:bg-forest-50 dark:bg-forest-400/10 dark:text-mint-200'
                      : 'border-line/70 bg-surface text-ink hover:border-forest/30 hover:bg-surface2/60',
                )}
              >
                <span
                  className={cn(
                    'text-[10.5px] font-bold uppercase tracking-wide',
                    active ? 'text-white/75' : 'text-muted',
                  )}
                >
                  {chip.weekday}
                </span>
                <span className="font-display text-[19px] font-extrabold leading-none">{chip.day}</span>
                {isCurrent && (
                  <span
                    className={cn('mt-1 h-1.5 w-1.5 rounded-full', active ? 'bg-mint-300' : 'bg-mint-500')}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line/50 pt-3">
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            aria-label="Предыдущий день"
            className="icon-btn h-10 w-10 rounded-xl border border-line bg-surface text-muted hover:text-ink"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <label className="sr-only" htmlFor="home-date">
            Выбрать дату
          </label>
          <input
            id="home-date"
            type="date"
            value={selectedDate}
            max={today}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="input min-h-[44px] w-[152px] px-3 py-2 text-sm font-medium"
          />
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            disabled={selectedDate >= today}
            aria-label="Следующий день"
            className="icon-btn h-10 w-10 rounded-xl border border-line bg-surface text-muted hover:text-ink"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <span className="hidden min-w-0 flex-1 truncate px-1 text-sm font-semibold text-ink sm:block">
            {formatDateRu(selectedDate, { weekday: true, year: selectedDate.slice(0, 4) !== today.slice(0, 4) })}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadDay(selectedDate, true)}
              aria-label="Обновить данные"
              title="Обновить"
              className="icon-btn h-10 w-10 rounded-xl border border-line bg-surface text-muted hover:text-ink"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            </button>
            {!isToday && (
              <button type="button" onClick={() => setSelectedDate(today)} className="btn btn-primary btn-sm min-h-[40px]">
                <CalendarCheck className="h-4 w-4" />
                Сегодня
              </button>
            )}
          </div>
        </div>
      </section>

      {error && !data && (
        <div className="card flex flex-col items-center gap-3 p-8 text-center">
          <p className="text-sm font-medium text-ink">{error}</p>
          <button type="button" onClick={() => void loadDay(selectedDate)} className="btn btn-primary btn-sm">
            <RefreshCw className="h-4 w-4" />
            Попробовать снова
          </button>
        </div>
      )}

      {loading && !data && !error && (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-muted">
          <Loader2 className="h-7 w-7 animate-spin text-forest dark:text-mint-300" />
          <p className="text-sm">Загружаем расписание…</p>
        </div>
      )}

      {!data && !loading && !error && (
        <div className="card p-8 text-center text-sm text-muted">Не удалось загрузить данные. Обновите страницу.</div>
      )}

      {data && (
        <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,370px)] lg:gap-6">
          {/* Left column: summary + intake list */}
          <div className="min-w-0 space-y-4 sm:space-y-5">
            {error && (
              <div className="rounded-2xl border border-citrus-400/40 bg-citrus-50 px-4 py-3 text-sm font-medium text-[#7A4E00] dark:bg-citrus-400/10 dark:text-citrus-200">
                {error}
              </div>
            )}

            {/* Summary card */}
            <section
              aria-label="Прогресс дня"
              className="card relative overflow-hidden bg-gradient-to-br from-mint-50/80 via-surface to-surface p-4 sm:p-6 dark:from-mint-400/[0.08] dark:via-surface dark:to-surface"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
                <ProgressRing
                  percent={percent}
                  size={116}
                  stroke={10}
                  ariaLabel={`Выполнено ${percent}%: принято ${takenCount} из ${totalCount}`}
                  className="mx-auto sm:mx-0"
                >
                  <span className="font-display text-[26px] font-extrabold leading-none text-ink">
                    {takenCount}
                    <span className="text-lg font-bold text-muted">/{totalCount}</span>
                  </span>
                  <span className="mt-0.5 text-[10.5px] font-bold uppercase tracking-wide text-muted">
                    {isToday ? 'принято' : 'отмечено'}
                  </span>
                </ProgressRing>

                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                    <h2 className="font-display text-lg font-bold tracking-tight text-ink sm:text-xl">
                      {isToday ? 'Прогресс дня' : `Итог: ${formatDateShort(selectedDate)}`}
                    </h2>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-citrus-400/45 bg-citrus-50 px-2.5 py-1 text-xs font-bold text-[#8A5A00] dark:bg-citrus-400/10 dark:text-citrus-200">
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                      {streak > 0
                        ? `${streak} ${pluralWord(streak, 'день', 'дня', 'дней')} подряд`
                        : 'Серия только начинается'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    {progressMessage(takenCount, totalCount, isToday)}
                  </p>

                  {(dueCount > 0 || missedCount > 0) && (
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                      {dueCount > 0 && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-citrus px-3 py-1.5 text-xs font-bold text-[#14201C]">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          Пора принять: {dueCount}
                        </span>
                      )}
                      {missedCount > 0 && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-surface px-3 py-1.5 text-xs font-semibold text-muted">
                          Пропущено: {missedCount} — можно отметить{isToday ? '' : ' задним числом'}
                        </span>
                      )}
                    </div>
                  )}
                  {isToday && streak > 0 && (
                    <p className="mt-2 hidden text-xs leading-relaxed text-muted sm:block">
                      Серия не сбросится, пока день не закончился: отметить приёмы можно до полуночи.
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Intake list */}
            <section aria-label="Приёмы на выбранный день" className="card p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="section-title truncate">
                    {isToday ? 'Приёмы на сегодня' : `Приёмы: ${formatDayLabel(selectedDate, today).toLowerCase()}`}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    {totalCount > 0
                      ? `Отмечено ${takenCount} из ${totalCount} · ${pluralWord(totalCount, 'приём', 'приёма', 'приёмов')} по расписанию`
                      : 'По расписанию на этот день приёмов нет'}
                  </p>
                </div>
                <Link to="/intakes" className="btn btn-ghost btn-sm hidden shrink-0 sm:inline-flex">
                  Все приёмы
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </div>

              {items.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title={isToday ? 'На сегодня приёмов нет' : 'В этот день приёмов не было'}
                  description={
                    isToday
                      ? 'Добавьте витамин, минерал, добавку или лекарство — и оно появится в расписании с напоминанием.'
                      : 'Если вы что-то принимали в этот день, добавьте приём с нужной датой начала — он появится в расписании.'
                  }
                  action={
                    <Link to="/intakes?new=1" className="btn btn-primary btn-sm">
                      <Plus className="h-4 w-4" />
                      Добавить приём
                    </Link>
                  }
                />
              ) : (
                <ul className="space-y-2.5">
                  {items.map((item) => {
                    const isPending = pending.has(item.key);
                    const taken = item.status === 'taken';
                    const missed = item.status === 'missed';
                    const due = item.due && !taken;
                    const locked = isToday && !taken && !due && item.slotTime > (data?.nowTime || '');
                    return (
                      <li
                        key={item.key}
                        className={cn(
                          'flex items-center gap-3 rounded-2xl border p-3 transition sm:p-3.5',
                          taken
                            ? 'border-mint-400/45 bg-mint-50/50 dark:border-mint-400/25 dark:bg-mint-400/[0.06]'
                            : missed
                              ? 'border-citrus-400/40 bg-citrus-50/40 dark:border-citrus-400/25 dark:bg-citrus-400/[0.05]'
                              : due
                                ? 'border-forest/30 bg-surface shadow-card'
                                : 'border-line/60 bg-surface',
                        )}
                      >
                        <IntakeIconBubble icon={item.intake.icon} color={item.intake.color} />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Link
                              to={`/intakes/${item.intake.id}`}
                              className="min-w-0 truncate text-[15px] font-bold leading-tight text-ink transition hover:text-forest dark:hover:text-mint-200"
                            >
                              {item.intake.name}
                            </Link>
                            <TypeBadge type={item.intake.type} />
                            {(item.intake.byDoctor || item.intake.type === 'medicine') && (
                              <DoctorBadge className="hidden sm:inline-flex" />
                            )}
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] leading-snug text-muted">
                            <span className="inline-flex items-center gap-1 font-semibold text-ink/80">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              {item.slotTime}
                            </span>
                            <span className="text-line">•</span>
                            <span className="break-words">{item.intake.dose}</span>
                          </p>
                          <p
                            className={cn(
                              'mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] leading-snug',
                              taken
                                ? 'font-semibold text-forest-700 dark:text-mint-200'
                                : missed
                                  ? 'font-semibold text-[#8A5A00] dark:text-citrus-200'
                                  : due
                                    ? 'font-bold text-[#8A5A00] dark:text-citrus-200'
                                    : 'text-muted',
                            )}
                          >
                            {taken ? (
                              <>
                                <span>
                                  {item.backfilled ? 'Отмечено' : 'Принято'}
                                  {item.takenAt ? ` в ${timeOf(item.takenAt)}` : ''}
                                </span>
                                {item.backfilled && (
                                  <span className="inline-flex items-center rounded-full bg-citrus-100 px-2 py-0.5 text-[10.5px] font-bold text-[#7A4E00] dark:bg-citrus-400/20 dark:text-citrus-200">
                                    задним числом
                                  </span>
                                )}
                                <span className="font-normal text-muted">· нажмите ✓, чтобы снять</span>
                              </>
                            ) : missed ? (
                              <span>Пропущено — отметьте, если приём всё же был</span>
                            ) : due ? (
                              <span>Пора принять — нажмите ✓, когда примете</span>
                            ) : (
                              <span>Запланировано на {item.slotTime}</span>
                            )}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleToggle(item)}
                          disabled={isPending || locked}
                          aria-label={
                            taken
                              ? `Снять отметку о приёме «${item.intake.name}» в ${item.slotTime}`
                              : locked
                                ? `Приём «${item.intake.name}» в ${item.slotTime} — время ещё не наступило`
                                : `Отметить приём «${item.intake.name}» в ${item.slotTime}`
                          }
                          aria-pressed={taken}
                          title={taken ? 'Снять отметку' : locked ? 'Время приёма ещё не наступило' : missed ? 'Отметить задним числом' : 'Отметить приём'}
                          className={cn(
                            'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-60',
                            taken
                              ? 'bg-mint-500 text-white shadow-[0_10px_20px_-10px_rgba(31,111,92,0.8)] hover:bg-mint-600'
                              : locked
                                ? 'cursor-not-allowed border-2 border-line bg-surface2 text-muted'
                                : due
                                  ? 'bg-citrus text-[#14201C] shadow-[0_10px_20px_-8px_rgba(255,176,32,0.85)] hover:bg-citrus-300'
                                  : missed
                                    ? 'border-2 border-citrus-400/70 bg-citrus-50 text-citrus-600 hover:bg-citrus-100 dark:bg-citrus-400/10 dark:text-citrus-300'
                                    : 'border-2 border-forest/25 bg-surface text-forest hover:border-forest/50 hover:bg-forest-50 dark:text-mint-200 dark:hover:bg-forest-400/10',
                          )}
                        >
                          {isPending ? (
                            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="h-5 w-5" strokeWidth={3} aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Right column: upcoming + notes */}
          <div className="min-w-0 space-y-4 sm:space-y-5">
            {(data.upcoming.length > 0 || (isToday && totalCount > 0 && takenCount === totalCount)) && (
              <section aria-label="Ближайшие напоминания" className="card p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-citrus-50 text-citrus-600 dark:bg-citrus-400/15 dark:text-citrus-300">
                    <BellRing className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-ink sm:text-lg">Ближайшие напоминания</h2>
                    <p className="text-xs text-muted">Что дальше по расписанию</p>
                  </div>
                </div>
                {data.upcoming.length === 0 ? (
                  <p className="mt-4 rounded-2xl bg-surface2/60 px-4 py-3 text-sm leading-relaxed text-muted">
                    На сегодня всё отмечено — следующих напоминаний в ближайшие дни нет. Спокойного вечера!
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {data.upcoming.map((up) => (
                      <li key={up.key} className="flex items-center gap-3 rounded-2xl border border-line/60 bg-surface2/40 p-3">
                        <IntakeIconBubble icon={up.intake.icon} color={up.intake.color} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-ink">{up.intake.name}</p>
                          <p className="mt-0.5 text-xs text-muted">
                            {up.date === today ? 'Сегодня' : up.date === addDays(today, 1) ? 'Завтра' : formatDateShort(up.date)} · {up.slotTime}
                          </p>
                        </div>
                        {up.due && (
                          <span className="shrink-0 rounded-full bg-citrus px-2.5 py-1 text-[11px] font-bold text-[#14201C]">Пора</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            <NotesPanel
              date={selectedDate}
              title={isToday ? 'Заметки о самочувствии' : `Заметки за ${formatDateShort(selectedDate)}`}
              subtitle={
                isToday
                  ? 'Коротко запишите, как прошёл день: сон, энергия, аппетит, настроение. Это поможет заметить закономерности.'
                  : `Как вы себя чувствовали ${formatDateRu(selectedDate)}? Заметка сохранится за этой датой.`
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
