/* Shared helpers: errors, dates, validation, CSV. */

export class HttpError extends Error {
  constructor(status, message, details = undefined) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Wrap async route handlers so rejected promises reach Express error middleware. */
export function ah(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function nowIso() {
  return new Date().toISOString();
}

/* ----------------------------- Date utilities ----------------------------- */

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function timeToMinutes(value) {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(minutes) {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parseUtcDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(dateStr, days) {
  const dt = parseUtcDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDays(dateA, dateB) {
  return Math.round((parseUtcDate(dateA).getTime() - parseUtcDate(dateB).getTime()) / 86400000);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function weekdayISO(dateStr) {
  const day = parseUtcDate(dateStr).getUTCDay();
  return day === 0 ? 7 : day;
}

export function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatRuDate(dateStr) {
  if (!isValidDate(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-');
  return `${d}.${m}.${y}`;
}

export function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

/** Current date/time in a user's IANA timezone. */
export function getZonedNow(tz = 'Europe/Moscow', date = new Date()) {
  const safeTz = isValidTimezone(tz) ? tz : 'Europe/Moscow';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const map = {};
  for (const part of parts) map[part.type] = part.value;
  const hour = map.hour === '24' ? '00' : map.hour;
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const timeStr = `${hour}:${map.minute}`;
  return {
    date: dateStr,
    time: timeStr,
    minutes: Number(hour) * 60 + Number(map.minute),
  };
}

/* ----------------------------- Contact utils ----------------------------- */

/**
 * Accepts an e-mail or a phone number and returns a normalized form.
 * Russian numbers are normalized to +7XXXXXXXXXX; other phone formats keep digits.
 */
export function normalizeContact(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;

  if (value.includes('@')) {
    const email = value.toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
    return { contact: email, type: 'email' };
  }

  let digits = value.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10 && digits.startsWith('9')) digits = `7${digits}`;
  else if (digits.length === 11 && digits.startsWith('8')) digits = `7${digits.slice(1)}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return { contact: `+${digits}`, type: 'phone' };
}

/* ----------------------------- Validation ----------------------------- */

export function cleanString(value, { max = 255, min = 0 } = {}) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\u0000/g, '');
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function toBoolInt(value) {
  return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0;
}

export function parseJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function pluralRu(n, one, few, many) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

/* ----------------------------- CSV export ----------------------------- */

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  let str = typeof value === 'string' ? value : String(value);
  // Protect spreadsheet apps from formula injection.
  if (/^[=+\-@\t\r]/.test(str) && str.length > 0) {
    // Phone numbers and plain negative numbers are safe enough to keep readable.
    if (!/^[+-]?\d[\d\s()-]*$/.test(str)) str = `'${str}`;
  }
  if (/[",;\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function toCsv(rows, columns) {
  const header = columns.map((c) => csvEscape(c.label)).join(';');
  const lines = rows.map((row) =>
    columns.map((c) => csvEscape(typeof c.value === 'function' ? c.value(row) : row[c.key])).join(';'),
  );
  return `${header}\r\n${lines.join('\r\n')}\r\n`;
}
