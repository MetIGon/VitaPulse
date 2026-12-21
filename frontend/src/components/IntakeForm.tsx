import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Info, Loader2, Stethoscope } from 'lucide-react';
import {
  DAYS_SHORT,
  DEFAULT_COLOR_BY_TYPE,
  DEFAULT_ICON_BY_TYPE,
  INTAKE_COLORS,
  INTAKE_ICONS,
  INTAKE_TYPES,
} from '../lib/constants';
import { addDays, minutesToTime, timeToMinutes, todayLocal } from '../lib/date';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import Toggle from './Toggle';
import IntakeIcon from './IntakeIcon';
import type { CatalogCategory, Intake, IntakeInput, IntakeType } from '../types';

interface IntakeFormProps {
  initial?: Intake | null;
  onSubmit: (values: IntakeInput) => Promise<void>;
  onCancel: () => void;
  submitLabel?: string;
}

type FieldErrors = Partial<Record<'name' | 'dose' | 'times' | 'days' | 'dates' | 'form', string>>;

const FREQ_LABELS = ['1 раз', '2 раза', '3 раза', '4 раза', '5 раз', '6 раз'];
const DEFAULT_TIME_SLOTS = ['08:00', '14:00', '19:00', '21:30', '11:00', '16:30'];

function extendTimes(current: string[], nextCount: number): string[] {
  if (nextCount <= current.length) return current.slice(0, nextCount);
  const result = [...current];
  const valid = result.filter((t) => /^\d{2}:\d{2}$/.test(t));
  while (result.length < nextCount) {
    let candidate = DEFAULT_TIME_SLOTS[result.length] || '12:00';
    if (valid.length) {
      const last = valid[valid.length - 1];
      candidate = minutesToTime(timeToMinutes(last) + 240);
    }
    let guard = 0;
    while (result.includes(candidate) && guard < 24) {
      candidate = minutesToTime(timeToMinutes(candidate) + 60);
      guard += 1;
    }
    result.push(candidate);
    valid.push(candidate);
  }
  return result;
}

export default function IntakeForm({ initial, onSubmit, onCancel, submitLabel }: IntakeFormProps) {
  const today = todayLocal();
  const isEdit = !!initial;

  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<IntakeType>(initial?.type ?? 'vitamin');
  const [dose, setDose] = useState(initial?.dose ?? '');
  const [frequency, setFrequency] = useState(initial?.frequency ?? 1);
  const [times, setTimes] = useState<string[]>(
    initial?.times?.length ? [...initial.times].sort() : ['09:00'],
  );
  const [days, setDays] = useState<number[]>(
    initial?.daysOfWeek?.length ? [...initial.daysOfWeek].sort((a, b) => a - b) : [1, 2, 3, 4, 5, 6, 7],
  );
  const [startDate, setStartDate] = useState(initial?.startDate ?? today);
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [byDoctor, setByDoctor] = useState(initial?.byDoctor ?? false);
  const [reminderEnabled, setReminderEnabled] = useState(initial?.reminderEnabled ?? true);
  const [color, setColor] = useState(initial?.color ?? DEFAULT_COLOR_BY_TYPE[initial?.type ?? 'vitamin']);
  const [icon, setIcon] = useState(initial?.icon ?? DEFAULT_ICON_BY_TYPE[initial?.type ?? 'vitamin']);

  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [catalog, setCatalog] = useState<CatalogCategory[]>([]);

  useEffect(() => {
    let mounted = true;
    api
      .get<{ items: CatalogCategory[] }>('/catalog')
      .then((data) => {
        if (mounted) setCatalog(data.items);
      })
      .catch(() => {
        /* the catalog is only a helper; the form works without it */
      });
    return () => {
      mounted = false;
    };
  }, []);

  const suggestions = useMemo(() => catalog.filter((c) => c.type === type).slice(0, 8), [catalog, type]);
  const showDoctorNote = type === 'medicine' || byDoctor;

  const clearError = (field: keyof FieldErrors) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleTypeChange = (next: IntakeType) => {
    if (next === type) return;
    setType(next);
    setColor(DEFAULT_COLOR_BY_TYPE[next]);
    setIcon(DEFAULT_ICON_BY_TYPE[next]);
    if (next === 'medicine') setByDoctor(true);
  };

  const changeFrequency = (next: number) => {
    setFrequency(next);
    setTimes((prev) => extendTimes(prev, next));
    clearError('times');
  };

  const setTimeAt = (index: number, value: string) => {
    setTimes((prev) => prev.map((t, i) => (i === index ? value : t)));
    clearError('times');
  };

  const toggleDay = (day: number) => {
    setDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)));
    clearError('days');
  };

  const applyDaysPreset = (preset: number[]) => {
    setDays(preset);
    clearError('days');
  };

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    if (!name.trim()) next.name = 'Укажите название приёма';
    else if (name.trim().length > 100) next.name = 'Название должно быть не длиннее 100 символов';
    if (!dose.trim()) next.dose = 'Укажите дозу так, как она написана в инструкции или назначении';
    else if (dose.trim().length > 60) next.dose = 'Доза должна быть не длиннее 60 символов';
    if (times.length !== frequency) next.times = 'Количество времён приёма должно совпадать с кратностью';
    else if (times.some((t) => !/^\d{2}:\d{2}$/.test(t))) next.times = 'Укажите время для каждого приёма';
    else if (new Set(times).size !== times.length) next.times = 'Время приёма не должно повторяться';
    if (!days.length) next.days = 'Выберите хотя бы один день недели';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) next.dates = 'Укажите дату начала курса';
    else if (endDate && endDate < startDate) next.dates = 'Дата окончания не может быть раньше даты начала';
    return next;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const payload: IntakeInput = {
      name: name.trim(),
      type,
      dose: dose.trim(),
      frequency,
      times: [...times].sort(),
      daysOfWeek: [...days].sort((a, b) => a - b),
      startDate,
      endDate: endDate || null,
      byDoctor,
      color,
      icon,
      reminderEnabled,
    };

    setSaving(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      setFormError(api.errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const errorText = (message?: string) =>
    message ? (
      <p role="alert" className="mt-1.5 text-xs font-medium text-citrus-700 dark:text-citrus-300">
        {message}
      </p>
    ) : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {formError && (
        <div
          role="alert"
          className="rounded-2xl border border-citrus-500/45 bg-citrus-400/10 px-4 py-3 text-sm font-medium text-citrus-700 dark:text-citrus-300"
        >
          {formError}
        </div>
      )}

      {/* Name */}
      <div>
        <label htmlFor="intake-name" className="label">
          Название <span className="text-citrus-700">*</span>
        </label>
        <input
          id="intake-name"
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            clearError('name');
          }}
          maxLength={100}
          placeholder="Например, Витамин D3"
          autoComplete="off"
          className={cn('input', errors.name && 'input-error')}
        />
        {errorText(errors.name)}
        {suggestions.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-muted">Из справочника:</span>
            {suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setName(item.name);
                  clearError('name');
                }}
                title={item.description || item.name}
                className={cn(
                  'chip !min-h-[30px] !px-2.5 !py-1 !text-[11.5px] hover:border-forest/40 hover:bg-forest-50 dark:hover:bg-forest-400/10',
                  name.trim().toLowerCase() === item.name.toLowerCase() && '!border-forest !bg-forest-50 dark:!bg-forest-400/15',
                )}
              >
                {item.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Type */}
      <fieldset>
        <legend className="label">
          Тип <span className="text-citrus-700">*</span>
        </legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {INTAKE_TYPES.map((option) => {
            const active = type === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => handleTypeChange(option.value)}
                className={cn(
                  'flex min-h-[58px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition',
                  active
                    ? 'border-forest bg-forest-50 shadow-[inset_0_0_0_1px_#1F6F5C] dark:bg-forest-400/15 dark:shadow-[inset_0_0_0_1px_#4A9B84]'
                    : 'border-line bg-surface hover:border-forest/40 hover:bg-surface2/60',
                )}
              >
                <span className={cn('text-[13.5px] font-bold leading-tight', active ? 'text-forest-700 dark:text-mint-200' : 'text-ink')}>
                  {option.label}
                </span>
                <span className="mt-0.5 text-[11px] leading-tight text-muted">{option.hint}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {showDoctorNote && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-sage/30 dark:border-sage/20 dark:bg-sage/10 px-4 py-3 text-[13px] leading-relaxed text-ink/75 dark:dark:text-cloud/80">
          <Stethoscope className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Дозу и схему приёма определяет только врач. VitaPulse помогает не забывать о приёме и не подбирает лечение.
          </span>
        </div>
      )}

      {/* Dose */}
      <div>
        <label htmlFor="intake-dose" className="label">
          Доза <span className="text-citrus-700">*</span>
        </label>
        <input
          id="intake-dose"
          type="text"
          value={dose}
          onChange={(e) => {
            setDose(e.target.value);
            clearError('dose');
          }}
          maxLength={60}
          placeholder="Например: 1 капсула, 1000 МЕ, 400 мг"
          autoComplete="off"
          className={cn('input', errors.dose && 'input-error')}
        />
        {errorText(errors.dose)}
        {!errors.dose && <p className="hint mt-1.5">Как в инструкции или назначении врача — приложение не проверяет и не подбирает дозы.</p>}
      </div>

      {/* Frequency */}
      <fieldset>
        <legend className="label">Кратность в день</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {FREQ_LABELS.map((label, index) => {
            const value = index + 1;
            const active = frequency === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => changeFrequency(value)}
                className={cn(
                  'min-h-[44px] rounded-2xl border px-2 text-[13px] font-semibold transition',
                  active
                    ? 'border-forest bg-forest text-white'
                    : 'border-line bg-surface text-ink hover:border-forest/40 hover:bg-surface2/60',
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Times */}
      <fieldset>
        <legend className="label">
          Время приёма <span className="text-citrus-700">*</span>
        </legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {times.map((value, index) => (
            <div key={index} className="relative">
              <label htmlFor={`intake-time-${index}`} className="sr-only">
                Время приёма №{index + 1}
              </label>
              <input
                id={`intake-time-${index}`}
                type="time"
                value={value}
                onChange={(e) => setTimeAt(index, e.target.value)}
                className={cn('input !pr-3', errors.times && 'input-error')}
              />
              <span className="pointer-events-none absolute -top-2 left-3 rounded-full bg-surface px-1.5 text-[10px] font-bold uppercase tracking-wide text-muted">
                Приём {index + 1}
              </span>
            </div>
          ))}
        </div>
        {errorText(errors.times)}
        {!errors.times && (
          <p className="hint mt-1.5">Напоминание придёт в это время; если отметить приём вовремя не получится, после него придёт мягкое напоминание о пропуске.</p>
        )}
      </fieldset>

      {/* Days of week */}
      <fieldset>
        <legend className="label">
          Дни недели <span className="text-citrus-700">*</span>
        </legend>
        <div className="grid grid-cols-7 gap-1.5">
          {DAYS_SHORT.map((label, index) => {
            const day = index + 1;
            const active = days.includes(day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={active}
                aria-label={label}
                onClick={() => toggleDay(day)}
                className={cn(
                  'flex h-11 items-center justify-center rounded-2xl border text-[13px] font-bold transition',
                  active
                    ? 'border-forest bg-forest text-white'
                    : 'border-line bg-surface text-muted hover:border-forest/40 hover:text-ink',
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" onClick={() => applyDaysPreset([1, 2, 3, 4, 5, 6, 7])} className="chip !min-h-[34px] hover:border-forest/40">
            Каждый день
          </button>
          <button type="button" onClick={() => applyDaysPreset([1, 2, 3, 4, 5])} className="chip !min-h-[34px] hover:border-forest/40">
            По будням
          </button>
          <button type="button" onClick={() => applyDaysPreset([6, 7])} className="chip !min-h-[34px] hover:border-forest/40">
            По выходным
          </button>
        </div>
        {errorText(errors.days)}
      </fieldset>

      {/* Course dates */}
      <fieldset>
        <legend className="label">Курс приёма</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="intake-start" className="mb-1 block text-xs font-semibold text-muted">
              Начало
            </label>
            <input
              id="intake-start"
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                clearError('dates');
              }}
              className={cn('input', errors.dates && 'input-error')}
            />
          </div>
          <div>
            <label htmlFor="intake-end" className="mb-1 block text-xs font-semibold text-muted">
              Окончание <span className="font-normal">— необязательно</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="intake-end"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  clearError('dates');
                }}
                className={cn('input', errors.dates && 'input-error')}
              />
              {endDate && (
                <button
                  type="button"
                  onClick={() => {
                    setEndDate('');
                    clearError('dates');
                  }}
                  className="btn btn-ghost btn-sm shrink-0 px-2.5"
                  aria-label="Убрать дату окончания"
                  title="Бессрочный приём"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[
            { label: '30 дней', days: 29 },
            { label: '3 месяца', days: 89 },
          ].map((preset) => {
            const base = startDate || today;
            const target = addDays(base, preset.days);
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setEndDate(target);
                  clearError('dates');
                }}
                className="chip !min-h-[34px] hover:border-forest/40"
              >
                {preset.label}
              </button>
            );
          })}
          {endDate && (
            <button type="button" onClick={() => setEndDate('')} className="chip !min-h-[34px] hover:border-forest/40">
              Бессрочно
            </button>
          )}
        </div>
        {errorText(errors.dates)}
        {!errors.dates && (
          <p className="hint mt-1.5">Если дата окончания не указана, приём считается бессрочным. О конце курса придёт уведомление.</p>
        )}
      </fieldset>

      {/* Color and icon */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <fieldset>
          <legend className="label">Цвет</legend>
          <div className="flex flex-wrap items-center gap-2.5">
            {INTAKE_COLORS.map((value) => {
              const active = color.toUpperCase() === value.toUpperCase();
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setColor(value)}
                  aria-label={`Цвет ${value}`}
                  aria-pressed={active}
                  className={cn(
                    'flex h-11 w-11 items-center justify-center rounded-2xl border-2 transition',
                    active ? 'border-ink scale-105 shadow-card' : 'border-transparent hover:scale-105',
                  )}
                  style={{ backgroundColor: value }}
                >
                  {active && <Check className="h-5 w-5 text-white drop-shadow" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">Иконка</legend>
          <div className="flex flex-wrap gap-2">
            {INTAKE_ICONS.map((value) => {
              const active = icon === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setIcon(value)}
                  aria-label={`Иконка ${value}`}
                  aria-pressed={active}
                  className={cn(
                    'flex h-11 w-11 items-center justify-center rounded-2xl border transition',
                    active ? 'border-transparent shadow-card' : 'border-line bg-surface text-muted hover:border-forest/40 hover:text-ink',
                  )}
                  style={active ? { backgroundColor: `${color}22`, color, boxShadow: `inset 0 0 0 2px ${color}` } : undefined}
                >
                  <IntakeIcon name={value} className="h-5 w-5" />
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>

      {/* Toggles */}
      <div className="space-y-3.5 rounded-2xl border border-line/70 bg-surface2/40 p-4">
        <Toggle
          id="intake-by-doctor"
          checked={byDoctor}
          onChange={setByDoctor}
          label="По назначению врача"
          description="Отметьте, если приём согласован с врачом. Это помогает отделять назначения от самостоятельных добавок."
        />
        <div className="h-px bg-line/60" />
        <Toggle
          id="intake-reminder"
          checked={reminderEnabled}
          onChange={setReminderEnabled}
          label="Напоминать о приёме"
          description="Уведомление в выбранное время, если включены push-уведомления. Напоминания не приходят в тихие часы."
        />
      </div>

      <div className="flex items-start gap-2 rounded-2xl bg-surface2/60 px-3.5 py-3 text-xs leading-relaxed text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>VitaPulse — дневник приёма, а не медицинская рекомендация. Не начинайте, не отменяйте и не меняйте дозы без разговора с врачом.</span>
      </div>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} disabled={saving} className="btn btn-outline">
          Отмена
        </button>
        <button type="submit" disabled={saving} className="btn btn-primary">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {submitLabel || (isEdit ? 'Сохранить изменения' : 'Добавить приём')}
        </button>
      </div>
    </form>
  );
}
