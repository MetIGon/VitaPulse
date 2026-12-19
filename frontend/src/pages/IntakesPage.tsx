import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useMatch, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ClipboardList,
  Flame,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import Modal from '../components/Modal';
import IntakeForm from '../components/IntakeForm';
import PageIntro from '../components/PageIntro';
import EmptyState from '../components/EmptyState';
import IntakeIcon, { IntakeIconBubble } from '../components/IntakeIcon';
import TypeBadge from '../components/TypeBadge';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { TYPE_LABELS } from '../lib/constants';
import {
  diffDays,
  formatDateRu,
  formatDateShort,
  formatDaysOfWeek,
  plural,
  todayLocal,
} from '../lib/date';
import { cn } from '../lib/utils';
import type { Intake, IntakeDetailData, IntakeInput, IntakeType } from '../types';

export interface IntakesOutletContext {
  refreshList: (silent?: boolean) => Promise<void>;
  intakes: Intake[];
  loading: boolean;
}

type TypeFilter = 'all' | IntakeType;
type StatusFilter = 'all' | 'active' | 'ended';

const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Все типы' },
  { value: 'vitamin', label: 'Витамины' },
  { value: 'mineral', label: 'Минералы' },
  { value: 'supplement', label: 'Добавки' },
  { value: 'medicine', label: 'Лекарства' },
];

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'active', label: 'Активные' },
  { value: 'ended', label: 'Завершённые' },
];

function courseText(intake: Intake): string {
  const start = formatDateShort(intake.startDate);
  if (!intake.endDate) return `с ${start} · бессрочно`;
  return `${start} — ${formatDateShort(intake.endDate)}`;
}

function todayStatus(intake: Intake): { label: string; tone: 'mint' | 'forest' | 'citrus' | 'muted' } {
  const t = intake.today;
  if (intake.isEnded) return { label: 'Курс завершён', tone: 'muted' };
  if (!t || !t.scheduled) return { label: 'Сегодня не по расписанию', tone: 'muted' };
  if (t.status === 'taken') return { label: 'Сегодня принято', tone: 'mint' };
  if (t.status === 'partial') return { label: `Сегодня: ${t.taken} из ${t.total}`, tone: 'forest' };
  if (t.status === 'missed') return { label: 'Пропущено сегодня', tone: 'citrus' };
  if (t.due > 0) return { label: 'Пора принять', tone: 'citrus' };
  return { label: `Сегодня по плану: ${t.total} ${plural(t.total, ['приём', 'приёма', 'приёмов'])}`, tone: 'muted' };
}

const TONE_CLASSES: Record<string, string> = {
  mint: 'border-mint-400/50 bg-mint-50 text-forest-700 dark:bg-mint-400/15 dark:text-mint-200',
  forest: 'border-forest-300/50 bg-forest-50 text-forest-700 dark:bg-forest-400/15 dark:text-forest-100',
  citrus: 'border-citrus-400/50 bg-citrus-50 text-[#8A5A00] dark:bg-citrus-400/10 dark:text-citrus-200',
  muted: 'border-line/70 bg-surface2/70 text-muted',
};

export default function IntakesPage() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const params = useParams();
  const isDetail = !!useMatch('/intakes/:id');
  const [searchParams, setSearchParams] = useSearchParams();
  const createOpen = searchParams.get('new') === '1';

  const [intakes, setIntakes] = useState<Intake[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(q.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [q]);

  const refreshList = useCallback(
    async (silent = false) => {
      const seq = ++seqRef.current;
      if (!silent) setLoading(true);
      try {
        const query = new URLSearchParams();
        if (debouncedQ) query.set('q', debouncedQ);
        if (typeFilter !== 'all') query.set('type', typeFilter);
        if (statusFilter !== 'all') query.set('status', statusFilter);
        const qs = query.toString();
        const data = await api.get<{ items: Intake[]; date: string; today: string }>(
          `/intakes${qs ? `?${qs}` : ''}`,
        );
        if (seq !== seqRef.current || !mountedRef.current) return;
        setIntakes(data.items);
        setListError(null);
      } catch (err) {
        if (seq !== seqRef.current || !mountedRef.current) return;
        setListError(api.errorMessage(err));
      } finally {
        if (seq === seqRef.current && mountedRef.current) setLoading(false);
      }
    },
    [debouncedQ, typeFilter, statusFilter],
  );

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  // Refresh the list whenever the user opens/closes the create dialog or returns from details.
  useEffect(() => {
    if (!isDetail) void refreshList(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDetail, params.id]);

  const openCreate = () => {
    const next = new URLSearchParams(searchParams);
    next.set('new', '1');
    setSearchParams(next, { replace: false });
  };

  const closeCreate = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
  };

  const handleCreate = async (values: IntakeInput) => {
    const res = await api.post<IntakeDetailData & { ok: boolean }>('/intakes', values);
    showToast(`«${res.intake.name}» добавлен в расписание`);
    closeCreate();
    await refreshList(true);
    navigate(`/intakes/${res.intake.id}`);
  };

  const hasFilters = debouncedQ !== '' || typeFilter !== 'all' || statusFilter !== 'all';
  const resetFilters = () => {
    setQ('');
    setDebouncedQ('');
    setTypeFilter('all');
    setStatusFilter('all');
  };

  const outletContext = useMemo<IntakesOutletContext>(
    () => ({ refreshList, intakes, loading }),
    [refreshList, intakes, loading],
  );

  const today = todayLocal();
  const activeCount = intakes.filter((i) => !i.isEnded).length;

  return (
    <div>
      {!isDetail && (
        <PageIntro
          title="Мои приёмы"
          subtitle="Витамины, минералы, добавки и лекарства по назначению — всё в одном расписании. Выберите приём, чтобы открыть историю и заметки."
          actions={
            <button type="button" onClick={openCreate} className="btn btn-cta">
              <Plus className="h-4 w-4" />
              Добавить приём
            </button>
          }
        />
      )}

      <div
        className={cn(
          'grid grid-cols-1 items-start gap-5',
          isDetail && 'lg:grid-cols-[minmax(320px,370px)_minmax(0,1fr)] lg:gap-6',
        )}
      >
        {/* List column: on mobile it is hidden while a detail page is open */}
        <section
          aria-label="Список приёмов"
          className={cn('min-w-0', isDetail && 'hidden lg:block')}
        >
          <div className={cn('card p-4 sm:p-5', isDetail && 'lg:sticky lg:top-[84px]')}>
            {/* Search & filters */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70"
                aria-hidden="true"
              />
              <label htmlFor="intakes-search" className="sr-only">
                Поиск по названию
              </label>
              <input
                id="intakes-search"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Поиск по названию…"
                className="input !pl-10 !pr-10"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Очистить поиск"
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-muted hover:bg-surface2 hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Фильтр по типу">
              {TYPE_FILTERS.map((option) => {
                const active = typeFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTypeFilter(option.value)}
                    className={cn(
                      'inline-flex min-h-[36px] items-center rounded-full border px-3 text-xs font-semibold transition',
                      active
                        ? 'border-forest bg-forest text-white'
                        : 'border-line/80 bg-surface text-muted hover:border-forest/40 hover:text-ink',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="grid flex-1 grid-cols-3 gap-1 rounded-2xl bg-surface2 p-1" role="group" aria-label="Фильтр по статусу курса">
                {STATUS_FILTERS.map((option) => {
                  const active = statusFilter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(option.value)}
                      className={cn(
                        'min-h-[38px] rounded-xl px-2 text-xs font-bold transition',
                        active ? 'bg-surface text-forest shadow-card dark:text-mint-200' : 'text-muted hover:text-ink',
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => void refreshList(true)}
                aria-label="Обновить список"
                title="Обновить"
                className="icon-btn h-10 w-10 rounded-xl border border-line bg-surface text-muted hover:text-ink"
              >
                <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
              <span>
                {loading && intakes.length === 0
                  ? 'Загружаем…'
                  : `Найдено: ${intakes.length}${hasFilters ? ' (фильтры)' : ''} · активных: ${activeCount}`}
              </span>
              {hasFilters && (
                <button type="button" onClick={resetFilters} className="font-semibold text-forest hover:underline dark:text-mint-200">
                  Сбросить фильтры
                </button>
              )}
            </div>

            {/* List */}
            <div className="mt-3">
              {loading && intakes.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-muted">
                  <Loader2 className="h-6 w-6 animate-spin text-forest dark:text-mint-200" />
                  Загружаем приёмы…
                </div>
              ) : listError && intakes.length === 0 ? (
                <div className="rounded-2xl border border-line bg-surface2/50 px-4 py-6 text-center text-sm text-muted">
                  <p>{listError}</p>
                  <button type="button" onClick={() => void refreshList()} className="btn btn-outline btn-sm mt-3">
                    Повторить
                  </button>
                </div>
              ) : intakes.length === 0 ? (
                hasFilters ? (
                  <EmptyState
                    icon={Search}
                    title="Ничего не нашлось"
                    description="Попробуйте изменить запрос или сбросить фильтры — возможно, приём называется иначе."
                    action={
                      <button type="button" onClick={resetFilters} className="btn btn-outline btn-sm">
                        Сбросить фильтры
                      </button>
                    }
                    className="!py-7"
                  />
                ) : (
                  <EmptyState
                    icon={ClipboardList}
                    title="Пока нет ни одного приёма"
                    description="Добавьте витамин, минерал, добавку или лекарство — приложение напомнит о приёме и сохранит историю."
                    action={
                      <button type="button" onClick={openCreate} className="btn btn-primary btn-sm">
                        <Plus className="h-4 w-4" />
                        Добавить первый приём
                      </button>
                    }
                    className="!py-7"
                  />
                )
              ) : (
                <ul className="space-y-2.5">
                  {listError && (
                    <li className="rounded-xl bg-citrus-50 px-3 py-2 text-xs font-medium text-[#7A4E00] dark:bg-citrus-400/10 dark:text-citrus-200">
                      {listError}
                    </li>
                  )}
                  {intakes.map((intake) => {
                    const status = todayStatus(intake);
                    const active = params.id === String(intake.id);
                    return (
                      <li key={intake.id}>
                        <Link
                          to={`/intakes/${intake.id}`}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'block rounded-2xl border p-3.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint',
                            active
                              ? 'border-forest bg-forest-50/70 shadow-card dark:bg-forest-400/10'
                              : 'border-line/60 bg-surface hover:border-forest/35 hover:bg-surface2/40 hover:shadow-card',
                            intake.isEnded && !active && 'opacity-80',
                          )}
                        >
                          <div className="flex items-start gap-3">
                            <IntakeIconBubble icon={intake.icon} color={intake.color} />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="min-w-0 break-words text-[15px] font-bold leading-tight text-ink">
                                  {intake.name}
                                </span>
                                <TypeBadge type={intake.type} />
                              </div>
                              <p className="mt-1 text-[12.5px] leading-snug text-muted">
                                <span className="font-medium text-ink/80">{intake.dose}</span>
                                <span className="mx-1.5 text-line">•</span>
                                {formatDaysOfWeek(intake.daysOfWeek)} · {intake.times.join(', ')}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight',
                                    TONE_CLASSES[status.tone],
                                  )}
                                >
                                  {status.label}
                                </span>
                                {intake.streak !== undefined && intake.streak > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-line/70 bg-surface px-2 py-0.5 text-[11px] font-semibold leading-tight text-ink/80">
                                    <Flame className="h-3 w-3 text-citrus-500" aria-hidden="true" />
                                    {intake.streak} {plural(intake.streak, ['день', 'дня', 'дней'])}
                                  </span>
                                )}
                              </div>
                              <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[11.5px] text-muted">
                                <span>
                                  Курс: {courseText(intake)}
                                  {intake.endDate && !intake.isEnded && intake.startDate <= today && (
                                    <>
                                      {' '}
                                      · осталось {Math.max(0, diffDays(intake.endDate, today))}{' '}
                                      {plural(Math.max(0, diffDays(intake.endDate, today)), ['день', 'дня', 'дней'])}
                                    </>
                                  )}
                                </span>
                              </p>
                            </div>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* Detail column */}
        <div className={cn('min-w-0', !isDetail && 'hidden lg:block')}>
          {isDetail ? (
            <Outlet context={outletContext} />
          ) : (
            <div className="card flex min-h-[440px] flex-col items-center justify-center p-8 text-center">
              <span className="flex h-20 w-20 items-center justify-center rounded-[28px] bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
                <IntakeIcon name="pill" className="h-9 w-9" strokeWidth={1.7} />
              </span>
              <h2 className="mt-5 font-display text-xl font-bold tracking-tight text-ink">Выберите приём из списка</h2>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
                Здесь появится карточка приёма: расписание, прогресс курса, история отметок за 30 дней и заметки о самочувствии.
              </p>
              <button type="button" onClick={openCreate} className="btn btn-primary mt-5">
                <Plus className="h-4 w-4" />
                Добавить приём
              </button>
              <p className="mt-4 text-xs text-muted">
                Например: {TYPE_LABELS.vitamin.toLowerCase()} D3, магний, омега-3 или лекарство по назначению врача.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Create dialog */}
      <Modal
        open={createOpen}
        onClose={closeCreate}
        title="Новый приём"
        description="Укажите название, дозу и расписание так, как они написаны в инструкции или назначении врача."
        size="lg"
      >
        {createOpen && <IntakeForm onSubmit={handleCreate} onCancel={closeCreate} submitLabel="Добавить приём" />}
      </Modal>
    </div>
  );
}
