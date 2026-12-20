import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  BellOff,
  BellRing,
  CalendarClock,
  Check,
  ChevronLeft,
  Clock,
  Flame,
  Info,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import ConfirmDialog from '../components/ConfirmDialog';
import IntakeForm from '../components/IntakeForm';
import NotesPanel from '../components/NotesPanel';
import TypeBadge from '../components/TypeBadge';
import { IntakeIconBubble } from '../components/IntakeIcon';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import {
  addDays,
  formatDateRu,
  formatDateTime,
  formatDaysOfWeek,
  frequencyLabel,
  plural,
  todayLocal,
} from '../lib/date';
import { cn } from '../lib/utils';
import type { HistoryDay, IntakeDetailData, IntakeInput } from '../types';
import type { IntakesOutletContext } from './IntakesPage';

const DAY_STATUS_LABELS: Record<HistoryDay['status'], string> = {
  none: 'Нет приёма',
  complete: 'Все приёмы выполнены',
  partial: 'Выполнено частично',
  missed: 'Пропущено',
  upcoming: 'Запланировано',
};

const DAY_CELL_CLASSES: Record<HistoryDay['status'], string> = {
  none: 'border border-line/40 bg-surface2/40 text-muted/50',
  complete: 'bg-mint-500 text-white',
  partial: 'bg-mint-200 text-forest-900 dark:bg-mint-600/60 dark:text-white',
  missed: 'bg-citrus-200 text-[#6B4400] dark:bg-citrus-400/25 dark:text-citrus-100',
  upcoming: 'border border-forest/25 bg-surface text-forest dark:border-mint-400/30 dark:text-mint-200',
};

function formattedTime(iso: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(dt);
}

export default function IntakeDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const outlet = useOutletContext<IntakesOutletContext | undefined>();

  const [data, setData] = useState<IntakeDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pending, setPending] = useState<Set<string>>(new Set());

  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshList = outlet?.refreshList;

  const load = useCallback(
    async (silent = false) => {
      if (!id) return;
      const seq = ++seqRef.current;
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await api.get<IntakeDetailData>(`/intakes/${id}`);
        if (seq !== seqRef.current || !mountedRef.current) return;
        setData(res);
        setError(null);
      } catch (err) {
        if (seq !== seqRef.current || !mountedRef.current) return;
        if (!silent || !data) setError(api.errorMessage(err));
      } finally {
        if (seq === seqRef.current && mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id],
  );

  useEffect(() => {
    setData(null);
    setError(null);
    setEditing(false);
    setPending(new Set());
    setDeleteOpen(false);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleUpdate = async (values: IntakeInput) => {
    if (!id) return;
    const res = await api.patch<IntakeDetailData>(`/intakes/${id}`, values);
    if (!mountedRef.current) return;
    setData(res);
    setEditing(false);
    showToast('Изменения сохранены');
    void refreshList?.(true);
  };

  const handleDelete = async () => {
    if (!id || !data) return;
    setDeleting(true);
    try {
      await api.delete(`/intakes/${id}`);
      showToast(`Приём «${data.intake.name}» удалён`, 'info');
      setDeleteOpen(false);
      navigate('/intakes', { replace: true });
      void refreshList?.(true);
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setDeleting(false);
    }
  };

  const toggleSlot = async (day: HistoryDay, slotIndex: number) => {
    if (!data || !id) return;
    const slot = day.slots[slotIndex];
    if (!slot) return;
    // Future slots of today cannot be marked as taken yet (the server enforces this as well).
    if (
      slot.status !== 'taken' &&
      day.date === todayLocal() &&
      slot.slotTime > (data.generatedFor?.time || '')
    ) {
      return;
    }
    const key = `${day.date}|${slot.slotTime}`;
    if (pending.has(key)) return;
    setPending((prev) => new Set(prev).add(key));
    try {
      if (slot.status === 'taken') {
        if (!slot.log) return;
        await api.delete(`/marks/${slot.log.id}`);
        showToast('Отметка снята', 'info');
      } else {
        const res = await api.post<{ created: boolean }>(`/intakes/${id}/marks`, {
          date: day.date,
          slotTime: slot.slotTime,
        });
        if (!res.created) showToast('Этот приём уже отмечен', 'info');
        else if (day.date < todayLocal()) showToast('Отмечено задним числом — сохранили с пометкой', 'success');
        else showToast('Приём отмечен — так держать!', 'success');
      }
      await load(true);
      void refreshList?.(true);
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) {
        setPending((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    }
  };

  const historyDesc = useMemo(() => {
    if (!data) return [] as HistoryDay[];
    return [...data.history].reverse();
  }, [data]);

  const scheduledHistory = useMemo(() => historyDesc.filter((d) => d.scheduled), [historyDesc]);

  if (loading && !data) {
    return (
      <div className="card flex flex-col items-center justify-center gap-3 p-12 text-muted">
        <Loader2 className="h-7 w-7 animate-spin text-forest dark:text-mint-200" />
        <p className="text-sm">Загружаем карточку приёма…</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-medium text-ink">{error}</p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={() => void load()} className="btn btn-primary btn-sm">
            <RefreshCw className="h-4 w-4" />
            Попробовать снова
          </button>
          <Link to="/intakes" className="btn btn-outline btn-sm">
            <ChevronLeft className="h-4 w-4" />
            Все приёмы
          </Link>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { intake, today, streak, course } = data;
  const today2 = todayLocal();
  const nowTime = data.generatedFor?.time || '';
  const isMedicine = intake.type === 'medicine' || intake.byDoctor;
  const isEnded = !!intake.endDate && intake.endDate < today2;

  const todayLine = !today.scheduled
    ? 'Сегодня приём не запланирован'
    : today.status === 'taken'
      ? `Сегодня принято: ${today.taken} из ${today.total}`
      : today.status === 'partial'
        ? `Сегодня принято ${today.taken} из ${today.total} — осталось ещё ${today.total - today.taken}`
        : today.status === 'missed'
          ? `Сегодня пропущено: ${today.missed} из ${today.total} — можно отметить задним числом`
          : today.due > 0
            ? 'Пора принять — отметьте приём в истории ниже'
            : `Сегодня по плану: ${today.total} ${plural(today.total, ['приём', 'приёма', 'приёмов'])}`;

  const courseLine = course
    ? course.daysLeft < 0
      ? `Курс завершён ${formatDateRu(intake.endDate || '', { year: true })}`
      : course.daysLeft === 0
        ? 'Сегодня последний день курса'
        : course.daysLeft <= 3
          ? `Курс заканчивается через ${course.daysLeft} ${plural(course.daysLeft, ['день', 'дня', 'дней'])}`
          : `Осталось ${course.daysLeft} ${plural(course.daysLeft, ['день', 'дня', 'дней'])}`
    : 'Бессрочный приём';

  return (
    <div className="space-y-4 sm:space-y-5">
      <div>
        <Link
          to="/intakes"
          className="mb-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg text-sm font-semibold text-forest transition hover:text-forest-700 dark:text-mint-200"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Все приёмы
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <IntakeIconBubble icon={intake.icon} color={intake.color} size="lg" />
            <div className="min-w-0">
              <h1 className="break-words font-display text-[24px] font-extrabold leading-tight tracking-tight text-ink sm:text-[28px]">
                {intake.name}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <TypeBadge type={intake.type} />
                {intake.byDoctor && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#5B7C99]/30 bg-[#5B7C99]/10 px-2 py-0.5 text-[11px] font-semibold leading-tight text-[#40607C] dark:text-[#B7CDDF]">
                    <Stethoscope className="h-3 w-3" aria-hidden="true" />
                    По назначению врача
                  </span>
                )}
                {isEnded && (
                  <span className="rounded-full border border-line/70 bg-surface2 px-2 py-0.5 text-[11px] font-semibold leading-tight text-muted">
                    Курс завершён
                  </span>
                )}
              </div>
            </div>
          </div>
          {!editing && (
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => setEditing(true)} className="btn btn-outline btn-sm min-h-[44px] flex-1 sm:flex-none">
                <Pencil className="h-4 w-4" />
                Изменить
              </button>
              <button
                type="button"
                onClick={() => setDeleteOpen(true)}
                className="btn btn-outline btn-sm min-h-[44px] flex-1 !text-[#9A4433] hover:!border-[#C46A55]/50 hover:!bg-[#C46A55]/10 sm:flex-none dark:!text-[#F0A493]"
              >
                <Trash2 className="h-4 w-4" />
                Удалить
              </button>
            </div>
          )}
        </div>
      </div>

      {editing ? (
        <section className="card p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="section-title">Редактирование приёма</h2>
              <p className="mt-0.5 text-sm text-muted">Изменения в расписании сразу отразятся в напоминаниях и истории.</p>
            </div>
            {refreshing && <Loader2 className="h-4 w-4 animate-spin text-muted" />}
          </div>
          <IntakeForm
            key={`edit-${intake.id}-${intake.updatedAt}`}
            initial={intake}
            onSubmit={handleUpdate}
            onCancel={() => setEditing(false)}
            submitLabel="Сохранить изменения"
          />
        </section>
      ) : (
        <>
          {/* Summary card */}
          <section className="card p-4 sm:p-6" aria-label="Основная информация о приёме">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              <div className="rounded-2xl bg-surface2/60 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Доза</p>
                <p className="mt-1 break-words text-sm font-bold leading-snug text-ink">{intake.dose}</p>
              </div>
              <div className="rounded-2xl bg-surface2/60 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Кратность</p>
                <p className="mt-1 break-words text-sm font-bold leading-snug text-ink">{frequencyLabel(intake.frequency)}</p>
              </div>
              <div className="rounded-2xl bg-surface2/60 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Дни недели</p>
                <p className="mt-1 break-words text-sm font-bold leading-snug text-ink">{formatDaysOfWeek(intake.daysOfWeek)}</p>
              </div>
              <div className="rounded-2xl bg-surface2/60 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Серия</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-bold leading-snug text-ink">
                  <Flame className={cn('h-4 w-4 shrink-0', streak > 0 ? 'text-citrus-500' : 'text-muted/60')} aria-hidden="true" />
                  {streak > 0 ? `${streak} ${plural(streak, ['день', 'дня', 'дней'])} подряд` : 'Пока нет серии'}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-line/60 p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Время приёма
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {intake.times.map((time) => (
                    <span
                      key={time}
                      className="inline-flex min-h-[34px] items-center rounded-xl bg-forest-50 px-3 text-[13px] font-bold text-forest-700 dark:bg-forest-400/15 dark:text-mint-200"
                    >
                      {time}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl border border-line/60 p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  Курс
                </p>
                <p className="mt-2 text-sm font-bold leading-snug text-ink">
                  {formatDateRu(intake.startDate, { year: true })}
                  {' — '}
                  {intake.endDate ? formatDateRu(intake.endDate, { year: true }) : 'бессрочно'}
                </p>
                <p className="mt-1 text-xs text-muted">{courseLine}</p>
              </div>
            </div>

            {course && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs font-semibold text-muted">
                  <span>Прогресс курса</span>
                  <span>
                    День {course.elapsed} из {course.totalDays} · {course.percent}%
                  </span>
                </div>
                <div
                  className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-surface2"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={course.percent}
                  aria-label="Прогресс курса"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-mint-400 to-forest transition-[width] duration-500"
                    style={{ width: `${course.percent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p
                className={cn(
                  'rounded-2xl px-3.5 py-2.5 text-[13px] font-semibold leading-snug',
                  today.scheduled && today.status === 'taken'
                    ? 'bg-mint-50 text-forest-700 dark:bg-mint-400/15 dark:text-mint-200'
                    : today.due > 0
                      ? 'bg-citrus-50 text-[#8A5A00] dark:bg-citrus-400/10 dark:text-citrus-200'
                      : 'bg-surface2/70 text-muted',
                )}
              >
                {todayLine}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-muted sm:shrink-0">
                {intake.reminderEnabled ? (
                  <>
                    <BellRing className="h-4 w-4 text-forest dark:text-mint-200" aria-hidden="true" />
                    Напоминания включены
                  </>
                ) : (
                  <>
                    <BellOff className="h-4 w-4" aria-hidden="true" />
                    Напоминания выключены
                  </>
                )}
              </p>
            </div>
          </section>

          {isMedicine && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#5B7C99]/30 bg-[#5B7C99]/[0.08] px-4 py-3.5 text-[13px] leading-relaxed text-[#3D5A73] dark:text-[#C2D5E4]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Дозу, схему и отмену препарата определяет только врач. Если вы заметили необычную реакцию или сомневаетесь в приёме,
                обсудите это со специалистом, а не меняйте режим самостоятельно. Заметки о самочувствии помогут ничего не забыть.
              </span>
            </div>
          )}

          {/* History 30 days */}
          <section className="card p-4 sm:p-6" aria-label="История за 30 дней">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="section-title">История за 30 дней</h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
                  Нажмите на время, чтобы отметить приём или снять отметку. Для прошедших дней отметка сохраняется с пометкой «задним числом».
                </p>
              </div>
              <button
                type="button"
                onClick={() => void load(true)}
                disabled={refreshing}
                className="btn btn-ghost btn-sm shrink-0 self-start"
              >
                <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
                Обновить
              </button>
            </div>

            {/* 30-day visual strip */}
            <div className="mt-4 grid grid-cols-10 gap-1.5" aria-hidden="true">
              {historyDesc.map((day) => {
                const d = new Date(`${day.date}T00:00:00`);
                return (
                  <div
                    key={day.date}
                    title={`${formatDateRu(day.date)} — ${DAY_STATUS_LABELS[day.status]}`}
                    className={cn(
                      'flex h-9 items-center justify-center rounded-xl text-[11.5px] font-bold transition',
                      DAY_CELL_CLASSES[day.status],
                    )}
                  >
                    {d.getDate()}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-md bg-mint-500" aria-hidden="true" />
                Принято
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-md bg-mint-200 dark:bg-mint-600/60" aria-hidden="true" />
                Частично
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-md bg-citrus-200 dark:bg-citrus-400/30" aria-hidden="true" />
                Пропущено
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-md border border-forest/30 bg-surface" aria-hidden="true" />
                Ожидается
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-md border border-line/50 bg-surface2/50" aria-hidden="true" />
                Нет приёма
              </span>
            </div>

            {/* Scheduled days with interactive slots */}
            {scheduledHistory.length === 0 ? (
              <p className="mt-4 rounded-2xl border border-dashed border-line bg-surface2/40 px-4 py-5 text-center text-sm text-muted">
                За последние 30 дней приёмов по расписанию не было. Если курс только начинается — записи появятся здесь с первого дня.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-line/50">
                {scheduledHistory.map((day) => (
                  <li key={day.date} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold leading-snug text-ink">
                        {day.date === today2
                          ? 'Сегодня'
                          : day.date === addDays(today2, -1)
                            ? 'Вчера'
                            : formatDateRu(day.date, { weekday: true })}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {formatDateRu(day.date, { year: day.date.slice(0, 4) !== today2.slice(0, 4) })} · {DAY_STATUS_LABELS[day.status]}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                      {day.slots.map((slot, index) => {
                        const key = `${day.date}|${slot.slotTime}`;
                        const isPending = pending.has(key);
                        const taken = slot.status === 'taken';
                        const missed = slot.status === 'missed';
                        const locked = day.date === today2 && !taken && slot.slotTime > nowTime;
                        return (
                          <button
                            key={slot.slotTime}
                            type="button"
                            disabled={isPending || locked}
                            onClick={() => void toggleSlot(day, index)}
                            aria-pressed={taken}
                            aria-label={
                              taken
                                ? `Снять отметку ${formatDateRu(day.date)} в ${slot.slotTime}`
                                : locked
                                  ? `Приём ${formatDateRu(day.date)} в ${slot.slotTime} — время ещё не наступило`
                                  : `Отметить приём ${formatDateRu(day.date)} в ${slot.slotTime}`
                            }
                            title={
                              taken
                                ? `Принято${slot.log ? ` в ${formattedTime(slot.log.takenAt)}` : ''}${slot.log?.backfilled ? ' (задним числом)' : ''} — нажмите, чтобы снять`
                                : locked
                                  ? 'Время приёма ещё не наступило'
                                  : missed
                                    ? 'Пропущено — нажмите, чтобы отметить задним числом'
                                    : 'Нажмите, чтобы отметить приём'
                            }
                            className={cn(
                              'inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-[12.5px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-60',
                              taken
                                ? 'border-transparent bg-mint-500 text-white shadow-[0_8px_16px_-10px_rgba(31,111,92,0.9)] hover:bg-mint-600'
                                : locked
                                  ? 'cursor-not-allowed border-line bg-surface2 text-muted'
                                  : missed
                                    ? 'border-citrus-400/60 bg-citrus-50 text-[#8A5A00] hover:bg-citrus-100 dark:bg-citrus-400/10 dark:text-citrus-200 dark:hover:bg-citrus-400/20'
                                    : 'border-line bg-surface text-forest hover:border-forest/40 hover:bg-forest-50 dark:text-mint-200 dark:hover:bg-forest-400/10',
                            )}
                          >
                            {isPending ? (
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : taken ? (
                              <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
                            ) : (
                              <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                            )}
                            {slot.slotTime}
                            {taken && slot.log?.backfilled && (
                              <span className="rounded-md bg-white/25 px-1.5 py-0.5 text-[10px] font-bold leading-none">задним числом</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {intake.updatedAt && (
              <p className="mt-4 text-[11.5px] text-muted/80">Карточка обновлена {formatDateTime(intake.updatedAt)}</p>
            )}
          </section>

          {/* Notes for this intake */}
          <div className="card p-5 sm:p-6">
            <NotesPanel
              intakeId={intake.id}
              compact
              title="Заметки по приёму"
              subtitle="Как переносится приём, как вы себя чувствуете, что стоит обсудить с врачом. Дату можно выбрать — например, вчерашнюю."
            />
          </div>
        </>
      )}

      <ConfirmDialog
        open={deleteOpen}
        title="Удалить приём?"
        description={`«${intake.name}» и вся история отметок по нему будут удалены. Заметки о самочувствии останутся в дневнике.`}
        confirmLabel="Удалить приём"
        cancelLabel="Оставить"
        tone="danger"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => !deleting && setDeleteOpen(false)}
      />
    </div>
  );
}
