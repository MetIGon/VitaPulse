import { DAYS_SHORT } from './constants';

/** Local (not UTC) YYYY-MM-DD for a Date. */
export function toLocalDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayLocal(): string {
  return toLocalDate(new Date());
}

export function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function isValidDateStr(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseDate(dateStr);
  dt.setDate(dt.getDate() + days);
  return toLocalDate(dt);
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseDate(a).getTime() - parseDate(b).getTime()) / 86400000);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function weekdayISO(dateStr: string): number {
  const day = parseDate(dateStr).getDay();
  return day === 0 ? 7 : day;
}

export function formatDateRu(dateStr: string, opts: { year?: boolean; weekday?: boolean } = {}): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      ...(opts.year ? { year: 'numeric' } : {}),
      ...(opts.weekday ? { weekday: 'long' } : {}),
    })
      .format(parseDate(dateStr))
      .replace(' г.', '');
  } catch {
    return dateStr;
  }
}

export function formatDateShort(dateStr: string): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' })
      .format(parseDate(dateStr))
      .replace('.', '');
  } catch {
    return dateStr;
  }
}

export function formatDayLabel(dateStr: string, today = todayLocal()): string {
  if (dateStr === today) return 'Сегодня';
  if (dateStr === addDays(today, -1)) return 'Вчера';
  if (dateStr === addDays(today, 1)) return 'Завтра';
  return formatDateRu(dateStr, { weekday: false });
}

export function formatDateChip(dateStr: string): { weekday: string; day: string } {
  const dt = parseDate(dateStr);
  const weekday = DAYS_SHORT[weekdayISO(dateStr) - 1];
  return { weekday, day: String(dt.getDate()) };
}

export function formatDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function timeAgo(iso: string): string {
  const dt = new Date(iso).getTime();
  if (Number.isNaN(dt)) return '';
  const seconds = Math.max(0, Math.round((Date.now() - dt) / 1000));
  if (seconds < 60) return 'только что';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} ${plural(minutes, ['минуту', 'минуты', 'минут'])} назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${plural(hours, ['час', 'часа', 'часов'])} назад`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'вчера';
  if (days < 7) return `${days} ${plural(days, ['день', 'дня', 'дней'])} назад`;
  return formatDateTime(iso);
}

export function plural(n: number, forms: [string, string, string]): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

export function frequencyLabel(n: number): string {
  return `${n} ${plural(n, ['раз', 'раза', 'раз'])} в день`;
}

export function ageLabel(age: number | null | undefined): string {
  if (!age) return 'Возраст не указан';
  return `${age} ${plural(age, ['год', 'года', 'лет'])}`;
}

export function formatDaysOfWeek(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.length === 7) return 'Ежедневно';
  if (sorted.length === 5 && sorted.every((d) => d >= 1 && d <= 5)) return 'По будням';
  if (sorted.length === 2 && sorted[0] === 6 && sorted[1] === 7) return 'По выходным';
  return sorted.map((d) => DAYS_SHORT[d - 1]).join(', ');
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 КБ';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ`;
}

export function minutesToTime(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}
