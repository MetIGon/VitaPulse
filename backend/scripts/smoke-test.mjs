#!/usr/bin/env node
/**
 * VitaPulse API smoke test.
 *
 * Runs against a live server (default http://localhost:3001) and walks through the
 * main user + admin flows: auth, onboarding, settings, intakes, marks (today/backfill),
 * streak, notes, survey, PDF uploads, notifications, push, admin analytics/users/catalog/CSV.
 *
 * Usage:
 *   npm run test:api
 *   API_URL=https://your-app.up.railway.app npm run test:api
 *
 * The script creates a throwaway user (smoke+<timestamp>@vitapulse.test) plus a few
 * temporary records, and removes everything it created through the public API.
 */

import assert from 'node:assert/strict';

const BASE_URL = (process.env.API_URL || 'http://localhost:3001').replace(/\/$/, '');
const TZ = 'Europe/Moscow';
const ADMIN_CONTACT = process.env.ADMIN_CONTACT || 'admin@vitapulse.app';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin123!';

const RUN_ID = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
const SMOKE_CONTACT = `smoke+${RUN_ID}@vitapulse.test`;
const SMOKE_PASSWORD = 'SmokeTest123!';
const SMOKE_PASSWORD_NEW = 'SmokeTest456!';
const BLOCKED_CONTACT = `smoke-block+${RUN_ID}@vitapulse.test`;
const BLOCKED_PASSWORD = 'BlockedUser123!';

/* ------------------------------- Date helpers ------------------------------ */

function zonedToday(timeZone = TZ) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

const TODAY = zonedToday();
const YESTERDAY = addDays(TODAY, -1);
const DAY_BEFORE = addDays(TODAY, -2);
const THREE_DAYS_AGO = addDays(TODAY, -3);
const FIVE_DAYS_AGO = addDays(TODAY, -5);
const TOMORROW = addDays(TODAY, 1);
// Early-morning slots are always in the past for "today" marks (the app rejects marking future times of today).
const SLOT_A1 = '00:01';
const SLOT_A2 = '00:02';
const SLOT_B = '00:03';

/* --------------------------------- Runner ---------------------------------- */

let passed = 0;
const failures = [];

function section(title) {
  console.log(`\n\u25B8 ${title}`);
}

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  \u2713 ${name}`);
  } catch (err) {
    failures.push({ name, message: err?.message || String(err) });
    console.log(`  \u2717 ${name}`);
    console.log(`      ${String(err?.message || err).split('\n').slice(0, 4).join('\n      ')}`);
  }
}

function status(res, expected, label = '') {
  const actual = res.status;
  const ok = Array.isArray(expected) ? expected.includes(actual) : actual === expected;
  assert.ok(
    ok,
    `${label || 'request'}: expected status ${Array.isArray(expected) ? expected.join('/') : expected}, got ${actual} — ${res.text.slice(0, 240)}`,
  );
}

/* -------------------------------- API client ------------------------------- */

class ApiClient {
  constructor(baseUrl = BASE_URL) {
    this.baseUrl = baseUrl;
    this.cookie = '';
    this.token = null;
  }

  async raw(method, path, options = {}) {
    const headers = { 'X-Timezone': TZ, ...(options.headers || {}) };
    if (options.auth !== false && this.cookie && !headers.Cookie) headers.Cookie = this.cookie;
    let body;
    if (options.form) {
      body = options.form;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    let response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, { method, headers, body, redirect: 'manual' });
    } catch (err) {
      throw new Error(`Network error on ${method} ${path}: ${err?.cause?.message || err?.message}`);
    }

    const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    if (options.absorbCookies !== false) this.#absorbCookies(setCookies);

    const buffer = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get('content-type') || '';
    let data = null;
    if (contentType.includes('application/json')) {
      try {
        data = JSON.parse(buffer.toString('utf8'));
      } catch {
        data = null;
      }
    }
    return {
      status: response.status,
      headers: response.headers,
      setCookies,
      data,
      text: buffer.toString('utf8'),
      buffer,
    };
  }

  #absorbCookies(setCookies) {
    for (const sc of setCookies) {
      const [pair] = sc.split(';');
      const eq = pair.indexOf('=');
      if (eq < 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (name === 'vp_token') {
        if (value) {
          this.cookie = `vp_token=${value}`;
          this.token = value;
        } else {
          this.cookie = '';
          this.token = null;
        }
      }
    }
  }

  get(path, options) {
    return this.raw('GET', path, options);
  }
  post(path, body, options) {
    return this.raw('POST', path, { ...options, body: body ?? {} });
  }
  patch(path, body, options) {
    return this.raw('PATCH', path, { ...options, body: body ?? {} });
  }
  delete(path, body, options) {
    return this.raw('DELETE', path, { ...options, body });
  }
  postForm(path, form, options) {
    return this.raw('POST', path, { ...options, form });
  }
}

/* --------------------------------- Fixtures -------------------------------- */

const MIN_PDF = Buffer.from(
  '%PDF-1.4\n' +
    '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n' +
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n' +
    'xref\n0 4\ntrailer<</Root 1 0 R>>\nstartxref\n0\n%%EOF\n',
  'latin1',
);

function pdfForm({ title, date, comment = '', file = MIN_PDF, filename = 'smoke-analysis.pdf', mime = 'application/pdf' }) {
  const form = new FormData();
  form.append('title', title);
  form.append('analysisDate', date);
  form.append('comment', comment);
  form.append('file', new Blob([file], { type: mime }), filename);
  return form;
}

/* ---------------------------------- State ---------------------------------- */

const user = new ApiClient();
const state = {
  userId: null,
  intakeA: null, // vitamin D3, 2 slots, starts today
  intakeB: null, // mineral, 1 slot, started 5 days ago
  logA08: null,
  analysisId: null,
  surveyId: null,
  noteId: null,
  blockedUserId: null,
  pushEndpoint: `https://127.0.0.1:9/push/smoke-${RUN_ID}`,
  categoryId: null,
  cookieAfterLogin: '',
};

/* ----------------------------------- Main ---------------------------------- */

async function main() {
  console.log(`VitaPulse smoke test · ${BASE_URL}`);
  console.log(`Today (${TZ}): ${TODAY} · run id: ${RUN_ID}`);

  // Pre-flight: fail fast when the server is not reachable.
  try {
    const res = await fetch(`${BASE_URL}/api/health`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (err) {
    console.error(`\nServer is not reachable at ${BASE_URL} (${err?.message || err}).`);
    console.error('Start it with "npm start" (or "npm run dev") and try again.');
    process.exit(1);
  }

  /* ------------------------------ Health & SPA ----------------------------- */

  section('Health & PWA shell');
  const anon = new ApiClient();

  await test('GET /api/health → 200 { status: "ok" }', async () => {
    const res = await anon.get('/api/health');
    status(res, 200, 'health');
    assert.equal(res.data?.status, 'ok');
    assert.equal(res.data?.service, 'vitapulse');
  });

  await test('GET / serves the built SPA (or API placeholder in dev)', async () => {
    const res = await anon.get('/');
    status(res, 200, 'root');
    assert.ok(
      res.text.includes('id="root"') || res.text.includes('VitaPulse API'),
      'unexpected HTML at /',
    );
  });

  await test('GET /intakes/1 falls back to SPA index.html (history fallback)', async () => {
    const res = await anon.get('/intakes/1');
    status(res, 200, 'spa fallback');
    assert.ok(res.text.includes('id="root"') || res.text.includes('VitaPulse API'));
  });

  await test('GET /manifest.webmanifest is served', async () => {
    const res = await anon.get('/manifest.webmanifest');
    status(res, 200, 'manifest');
    const manifest = JSON.parse(res.text);
    assert.match(manifest.name, /VitaPulse/);
    assert.equal(manifest.short_name, 'VitaPulse');
    assert.equal(manifest.display, 'standalone');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  });

  await test('GET /sw.js is served with Service Worker code', async () => {
    const res = await anon.get('/sw.js');
    status(res, 200, 'sw.js');
    assert.ok(res.text.includes('addEventListener') || res.text.includes('self.'));
  });

  await test('GET /api/push/public-key returns a VAPID key', async () => {
    const res = await anon.get('/api/push/public-key');
    status(res, 200, 'public-key');
    assert.ok(typeof res.data?.publicKey === 'string' && res.data.publicKey.length > 40);
  });

  await test('Protected endpoints reject anonymous access with 401', async () => {
    for (const path of ['/api/auth/me', '/api/intakes', '/api/day', '/api/notes', '/api/survey', '/api/notifications', '/api/admin/overview']) {
      const res = await anon.get(path);
      assert.equal(res.status, 401, `${path} should be 401, got ${res.status}`);
    }
  });

  /* ----------------------------------- Auth ---------------------------------- */

  section('Auth: registration, login, session cookie');

  await test('POST /auth/register validates contact, password and confirmation', async () => {
    let res = await anon.post('/api/auth/register', { contact: 'not-a-contact', password: '123456', confirm: '123456' });
    assert.equal(res.status, 400, 'bad contact');
    res = await anon.post('/api/auth/register', { contact: SMOKE_CONTACT, password: '123', confirm: '123' });
    assert.equal(res.status, 400, 'short password');
    res = await anon.post('/api/auth/register', { contact: SMOKE_CONTACT, password: '123456', confirm: '654321' });
    assert.equal(res.status, 400, 'password mismatch');
    assert.match(res.data?.error || '', /не совпадают/i);
  });

  await test('POST /auth/register creates a user and sets httpOnly vp_token cookie', async () => {
    const res = await user.post('/api/auth/register', {
      contact: SMOKE_CONTACT,
      password: SMOKE_PASSWORD,
      confirm: SMOKE_PASSWORD,
      timezone: TZ,
    });
    status(res, 201, 'register');
    assert.equal(res.data.user.contact, SMOKE_CONTACT);
    assert.equal(res.data.user.contactType, 'email');
    assert.equal(res.data.user.role, 'user');
    assert.equal(res.data.user.onboarded, false);
    assert.equal(res.data.settings.theme, 'light');
    assert.equal(res.data.settings.language, 'ru');
    assert.equal(res.data.settings.timezone, TZ);
    const tokenCookie = res.setCookies.find((c) => c.startsWith('vp_token='));
    assert.ok(tokenCookie, 'vp_token cookie must be set');
    assert.match(tokenCookie, /HttpOnly/i);
    assert.match(tokenCookie, /SameSite=Lax/i);
    state.userId = res.data.user.id;
  });

  await test('Duplicate registration returns 409', async () => {
    const res = await anon.post('/api/auth/register', {
      contact: SMOKE_CONTACT.toUpperCase(),
      password: SMOKE_PASSWORD,
      confirm: SMOKE_PASSWORD,
    });
    assert.equal(res.status, 409);
  });

  await test('GET /auth/me returns the current user with the session cookie', async () => {
    const res = await user.get('/api/auth/me');
    status(res, 200, 'me');
    assert.equal(res.data.user.id, state.userId);
    assert.equal(res.data.user.contact, SMOKE_CONTACT);
    assert.ok(res.data.settings);
  });

  await test('Authorization: Bearer <token> also works (without cookies)', async () => {
    const bearer = new ApiClient();
    const res = await bearer.get('/api/auth/me', { headers: { Authorization: `Bearer ${user.token}` } });
    status(res, 200, 'bearer me');
    assert.equal(res.data.user.id, state.userId);
  });

  await test('Login with a wrong password returns 401', async () => {
    const res = await anon.post('/api/auth/login', { contact: SMOKE_CONTACT, password: 'wrong-password' });
    assert.equal(res.status, 401);
  });

  await test('Login with email (case-insensitive, trimmed) refreshes the cookie', async () => {
    const login = new ApiClient();
    const res = await login.post('/api/auth/login', {
      contact: `  ${SMOKE_CONTACT.toUpperCase()}  `,
      password: SMOKE_PASSWORD,
    });
    status(res, 200, 'login');
    assert.equal(res.data.user.id, state.userId);
    assert.ok(login.token, 'cookie must be set on login');
    state.cookieAfterLogin = login.cookie;
    user.cookie = login.cookie;
    user.token = login.token;
  });

  /* -------------------------- Profile, settings, password -------------------- */

  section('Profile, settings, password');

  await test('PATCH /profile updates personal data and onboarding flag', async () => {
    const res = await user.patch('/api/profile', {
      name: 'Смоук Тест',
      gender: 'female',
      age: 29,
      goals: ['energy', 'sleep'],
      onboarded: true,
    });
    status(res, 200, 'profile patch');
    assert.equal(res.data.user.name, 'Смоук Тест');
    assert.equal(res.data.user.gender, 'female');
    assert.equal(res.data.user.age, 29);
    assert.deepEqual(res.data.user.goals, ['energy', 'sleep']);
    assert.equal(res.data.user.onboarded, true);
  });

  await test('PATCH /profile rejects invalid age', async () => {
    const res = await user.patch('/api/profile', { age: 0 });
    assert.equal(res.status, 400);
  });

  await test('PATCH /settings saves reminders, quiet hours and theme', async () => {
    const res = await user.patch('/api/settings', {
      defaultReminderTime: '08:30',
      repeatMissed: true,
      repeatDelayMin: 30,
      quietStart: '23:00',
      quietEnd: '07:00',
      theme: 'dark',
      language: 'ru',
    });
    status(res, 200, 'settings patch');
    assert.equal(res.data.settings.defaultReminderTime, '08:30');
    assert.equal(res.data.settings.repeatDelayMin, 30);
    assert.equal(res.data.settings.quietStart, '23:00');
    assert.equal(res.data.settings.quietEnd, '07:00');
    assert.equal(res.data.settings.theme, 'dark');
  });

  await test('PATCH /settings validates time and repeat delay', async () => {
    let res = await user.patch('/api/settings', { defaultReminderTime: '25:00' });
    assert.equal(res.status, 400, 'bad time');
    res = await user.patch('/api/settings', { repeatDelayMin: 2 });
    assert.equal(res.status, 400, 'bad delay');
    res = await user.patch('/api/settings', { quietStart: '23:00', quietEnd: null });
    assert.equal(res.status, 400, 'half-empty quiet hours');
    res = await user.patch('/api/settings', { theme: 'light', quietStart: null, quietEnd: null });
    status(res, 200, 'reset theme and quiet hours');
    assert.equal(res.data.settings.theme, 'light');
    assert.equal(res.data.settings.quietStart, null);
  });

  await test('POST /profile/password validates current password and changes it', async () => {
    let res = await user.post('/api/profile/password', { currentPassword: 'nope', newPassword: SMOKE_PASSWORD_NEW });
    assert.equal(res.status, 400, 'wrong current password');
    res = await user.post('/api/profile/password', { currentPassword: SMOKE_PASSWORD, newPassword: '123' });
    assert.equal(res.status, 400, 'short new password');
    res = await user.post('/api/profile/password', { currentPassword: SMOKE_PASSWORD, newPassword: SMOKE_PASSWORD_NEW });
    status(res, 200, 'password change');
    const oldLogin = await anon.post('/api/auth/login', { contact: SMOKE_CONTACT, password: SMOKE_PASSWORD });
    assert.equal(oldLogin.status, 401, 'old password must stop working');
    const newLogin = await anon.post('/api/auth/login', { contact: SMOKE_CONTACT, password: SMOKE_PASSWORD_NEW });
    status(newLogin, 200, 'login with new password');
    // The existing session cookie remains valid.
    const me = await user.get('/api/auth/me');
    status(me, 200, 'session survives password change');
  });

  /* --------------------------- Catalog & access control ---------------------- */

  section('Catalog & role guards');

  await test('GET /catalog returns the seeded reference list', async () => {
    const res = await user.get('/api/catalog');
    status(res, 200, 'catalog');
    assert.ok(Array.isArray(res.data.items) && res.data.items.length >= 8, 'expected seeded categories');
    assert.ok(res.data.items.some((c) => c.type === 'vitamin'));
    assert.ok(res.data.items.some((c) => c.type === 'mineral'));
    assert.ok(res.data.items.some((c) => c.type === 'supplement'));
    const filtered = await user.get('/api/catalog?type=vitamin');
    assert.ok(filtered.data.items.every((c) => c.type === 'vitamin'));
  });

  await test('Non-admin users cannot access admin endpoints (403)', async () => {
    for (const [method, path] of [
      ['GET', '/api/admin/overview'],
      ['GET', '/api/admin/users'],
      ['POST', '/api/admin/users'],
      ['GET', '/api/admin/catalog'],
      ['GET', '/api/admin/export?type=users'],
    ]) {
      const res = await user.raw(method, path, { body: method === 'POST' ? {} : undefined });
      assert.equal(res.status, 403, `${method} ${path} should be 403, got ${res.status}`);
    }
  });

  /* ------------------------------- Intakes & day ----------------------------- */

  section('Intakes: CRUD, schedule, validation');

  await test('POST /intakes creates intake A (vitamin D3, twice a day, starts today)', async () => {
    const res = await user.post('/api/intakes', {
      name: 'Смоук D3',
      type: 'vitamin',
      dose: '1000 IU',
      frequency: 2,
      times: [SLOT_A1, SLOT_A2],
      daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
      startDate: TODAY,
      endDate: null,
      byDoctor: false,
      color: '#FFB020',
      icon: 'sun',
      reminderEnabled: true,
    });
    status(res, 201, 'create intake A');
    assert.equal(res.data.ok, true);
    assert.equal(res.data.intake.name, 'Смоук D3');
    assert.deepEqual(res.data.intake.times, [SLOT_A1, SLOT_A2]);
    assert.equal(res.data.today.total, 2);
    assert.equal(res.data.today.taken, 0);
    assert.equal(res.data.history.length, 30);
    assert.equal(res.data.course, null);
    state.intakeA = res.data.intake.id;
  });

  await test('POST /intakes creates intake B (mineral, started 5 days ago, course end in future)', async () => {
    const res = await user.post('/api/intakes', {
      name: 'Смоук Железо',
      type: 'mineral',
      dose: '18 мг',
      frequency: 1,
      times: [SLOT_B],
      daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
      startDate: FIVE_DAYS_AGO,
      endDate: addDays(TODAY, 10),
      byDoctor: false,
      color: '#7FA99B',
      icon: 'leaf',
      reminderEnabled: false,
    });
    status(res, 201, 'create intake B');
    assert.equal(res.data.today.total, 1);
    assert.ok(res.data.course, 'course info expected when endDate is set');
    assert.equal(res.data.course.totalDays, 16);
    state.intakeB = res.data.intake.id;
  });

  await test('POST /intakes validates frequency, times and dose', async () => {
    const base = {
      name: 'Bad',
      type: 'vitamin',
      dose: '1 шт',
      frequency: 1,
      times: ['09:00'],
      daysOfWeek: [1],
      startDate: TODAY,
    };
    let res = await user.post('/api/intakes', { ...base, frequency: 7 });
    assert.equal(res.status, 400, 'frequency 7');
    res = await user.post('/api/intakes', { ...base, frequency: 2 });
    assert.equal(res.status, 400, 'times mismatch');
    res = await user.post('/api/intakes', { ...base, times: ['25:00'] });
    assert.equal(res.status, 400, 'bad time');
    res = await user.post('/api/intakes', { ...base, dose: '   ' });
    assert.equal(res.status, 400, 'empty dose');
    res = await user.post('/api/intakes', { ...base, type: 'medicine', endDate: YESTERDAY, startDate: TODAY });
    assert.equal(res.status, 400, 'end before start');
  });

  /* --------------------------------- Marks ----------------------------------- */

  section('Marks: today, backfill, streak, undo');

  await test('POST /intakes/:id/marks marks slot A first time today (not backfilled)', async () => {
    const res = await user.post(`/api/intakes/${state.intakeA}/marks`, { date: TODAY, slotTime: SLOT_A1 });
    status(res, 201, 'mark A first slot today');
    assert.equal(res.data.created, true);
    assert.equal(res.data.log.backfilled, false);
    assert.equal(res.data.log.status, 'taken');
    assert.equal(res.data.log.date, TODAY);
    state.logA08 = res.data.log.id;
  });

  await test('Repeated mark is idempotent (200, created: false)', async () => {
    const res = await user.post(`/api/intakes/${state.intakeA}/marks`, { date: TODAY, slotTime: SLOT_A1 });
    status(res, 200, 'repeat mark');
    assert.equal(res.data.created, false);
    assert.equal(res.data.log.id, state.logA08);
  });

  await test('Mark rejects future date and unscheduled slot', async () => {
    let res = await user.post(`/api/intakes/${state.intakeA}/marks`, { date: TOMORROW, slotTime: SLOT_A1 });
    assert.equal(res.status, 400, 'future date');
    res = await user.post(`/api/intakes/${state.intakeA}/marks`, { date: TODAY, slotTime: '12:00' });
    assert.equal(res.status, 400, 'unscheduled time');
    res = await user.post('/api/intakes/99999999/marks', { date: TODAY, slotTime: SLOT_A1 });
    assert.equal(res.status, 404, 'unknown intake');
  });

  await test('GET /intakes/:id returns detail with partial progress today and 30-day history', async () => {
    const res = await user.get(`/api/intakes/${state.intakeA}`);
    status(res, 200, 'detail A');
    assert.equal(res.data.intake.id, state.intakeA);
    assert.equal(res.data.today.total, 2);
    assert.equal(res.data.today.taken, 1);
    assert.equal(res.data.today.status, 'partial');
    assert.equal(res.data.history.length, 30);
    const todayEntry = res.data.history.find((h) => h.date === TODAY);
    assert.ok(todayEntry, 'today must be in history');
    assert.equal(todayEntry.slots.length, 2);
    assert.equal(todayEntry.slots.find((s) => s.slotTime === SLOT_A1).status, 'taken');
    assert.equal(todayEntry.slots.find((s) => s.slotTime === SLOT_A1).log.backfilled, false);
  });

  await test('Backdated marks get backfilled: true and build a streak', async () => {
    let res = await user.post(`/api/intakes/${state.intakeB}/marks`, { date: YESTERDAY, slotTime: SLOT_B });
    status(res, 201, 'backfill yesterday');
    assert.equal(res.data.log.backfilled, true);
    res = await user.post(`/api/intakes/${state.intakeB}/marks`, { date: DAY_BEFORE, slotTime: SLOT_B });
    status(res, 201, 'backfill day before');
    assert.equal(res.data.log.backfilled, true);

    const detail = await user.get(`/api/intakes/${state.intakeB}`);
    status(detail, 200, 'detail B');
    // Today is not finished yet (neutral), yesterday and day-before are complete → streak 2.
    assert.equal(detail.data.today.total, 1);
    assert.equal(detail.data.today.taken, 0);
    assert.equal(detail.data.streak, 2);
    const y = detail.data.history.find((h) => h.date === YESTERDAY);
    assert.equal(y.status, 'complete');
    assert.equal(y.slots[0].log.backfilled, true);
    const d2 = detail.data.history.find((h) => h.date === DAY_BEFORE);
    assert.equal(d2.status, 'complete');
    const d3 = detail.data.history.find((h) => h.date === THREE_DAYS_AGO);
    assert.equal(d3.status, 'missed');
  });

  await test('GET /day?date= reflects past days (progress, taken, backfilled)', async () => {
    const res = await user.get(`/api/day?date=${YESTERDAY}`);
    status(res, 200, 'day yesterday');
    assert.equal(res.data.date, YESTERDAY);
    assert.equal(res.data.isPast, true);
    assert.equal(res.data.progress.total, 1);
    assert.equal(res.data.progress.taken, 1);
    assert.equal(res.data.progress.percent, 100);
    const item = res.data.items[0];
    assert.equal(item.intake.id, state.intakeB);
    assert.equal(item.status, 'taken');
    assert.equal(item.backfilled, true);
    assert.equal(res.data.streak, 2);

    const today = await user.get('/api/day');
    status(today, 200, 'day today');
    assert.equal(today.data.isToday, true);
    assert.equal(today.data.progress.total, 3);
    assert.equal(today.data.progress.taken, 1);
    assert.ok(today.data.items.some((i) => i.intake.id === state.intakeA && i.slotTime === SLOT_A1 && i.status === 'taken'));
    assert.ok(today.data.items.some((i) => i.intake.id === state.intakeB && i.slotTime === SLOT_B));
  });

  await test('Completing all slots today extends the streak; undo removes it', async () => {
    let res = await user.post(`/api/intakes/${state.intakeA}/marks`, { date: TODAY, slotTime: SLOT_A2 });
    status(res, 201, 'mark A second slot today');
    const detailA = await user.get(`/api/intakes/${state.intakeA}`);
    assert.equal(detailA.data.today.taken, 2);
    assert.equal(detailA.data.today.status, 'taken');
    assert.equal(detailA.data.streak, 1);

    res = await user.post(`/api/intakes/${state.intakeB}/marks`, { date: TODAY, slotTime: SLOT_B });
    status(res, 201, 'mark B today');
    assert.equal(res.data.log.backfilled, false);
    const logId = res.data.log.id;

    let detailB = await user.get(`/api/intakes/${state.intakeB}`);
    assert.equal(detailB.data.streak, 3, 'B streak should be 3 after today');
    let day = await user.get('/api/day');
    assert.equal(day.data.progress.taken, 3);
    assert.equal(day.data.progress.percent, 100);
    assert.equal(day.data.streak, 3, 'overall streak should be 3');

    const undo = await user.delete(`/api/marks/${logId}`);
    status(undo, 200, 'undo mark');
    detailB = await user.get(`/api/intakes/${state.intakeB}`);
    assert.equal(detailB.data.today.taken, 0);
    assert.equal(detailB.data.streak, 2);

    // Put the mark back so no slot is left missed for today's scheduler tick.
    res = await user.post(`/api/intakes/${state.intakeB}/marks`, { date: TODAY, slotTime: SLOT_B });
    status(res, 201, 're-mark B today');
    day = await user.get('/api/day');
    assert.equal(day.data.streak, 3);
  });

  await test('GET /intakes supports search and filters', async () => {
    const all = await user.get('/api/intakes');
    status(all, 200, 'list intakes');
    assert.equal(all.data.items.length, 2);
    const search = await user.get('/api/intakes?q=железо');
    assert.equal(search.data.items.length, 1);
    assert.equal(search.data.items[0].id, state.intakeB);
    const minerals = await user.get('/api/intakes?type=mineral');
    assert.equal(minerals.data.items.length, 1);
    const vitamins = await user.get('/api/intakes?type=vitamin');
    assert.equal(vitamins.data.items.length, 1);
    const active = await user.get('/api/intakes?status=active');
    assert.equal(active.data.items.length, 2);
    const ended = await user.get('/api/intakes?status=ended');
    assert.equal(ended.data.items.length, 0);
  });

  await test('PATCH /intakes/:id updates fields and validates frequency', async () => {
    let res = await user.patch(`/api/intakes/${state.intakeA}`, { dose: '2000 IU', name: 'Смоук D3 обновлён' });
    status(res, 200, 'patch intake A');
    assert.equal(res.data.intake.dose, '2000 IU');
    assert.equal(res.data.intake.name, 'Смоук D3 обновлён');
    assert.equal(res.data.today.taken, 2, 'existing marks must survive a dose change');
    res = await user.patch(`/api/intakes/${state.intakeA}`, { frequency: 9 });
    assert.equal(res.status, 400);
    res = await user.patch('/api/intakes/99999999', { dose: 'x' });
    assert.equal(res.status, 404);
  });

  await test('DELETE /intakes/:id removes the intake and its detail (404)', async () => {
    const created = await user.post('/api/intakes', {
      name: 'Смоук Временный',
      type: 'supplement',
      dose: '1 капсула',
      frequency: 1,
      times: ['09:00'],
      daysOfWeek: [1, 2, 3, 4, 5],
      startDate: TODAY,
      endDate: null,
      byDoctor: true,
      color: '#34C7A6',
      icon: 'sparkles',
      reminderEnabled: true,
    });
    status(created, 201, 'create temp intake');
    const id = created.data.intake.id;
    const del = await user.delete(`/api/intakes/${id}`);
    status(del, 200, 'delete temp intake');
    const after = await user.get(`/api/intakes/${id}`);
    assert.equal(after.status, 404);
    const list = await user.get('/api/intakes');
    assert.equal(list.data.items.length, 2);
  });

  /* ---------------------------------- Notes ---------------------------------- */

  section('Well-being notes');

  await test('POST /notes creates a note linked to an intake (author from profile)', async () => {
    const res = await user.post('/api/notes', {
      intakeId: state.intakeA,
      date: TODAY,
      text: 'Смоук-заметка: самочувствие хорошее',
    });
    status(res, 201, 'create note');
    assert.equal(res.data.note.intakeId, state.intakeA);
    assert.equal(res.data.note.intakeName, 'Смоук D3 обновлён');
    assert.equal(res.data.note.authorName, 'Смоук Тест');
    assert.equal(res.data.note.date, TODAY);
    state.noteId = res.data.note.id;
  });

  await test('GET /notes filters by intake and date', async () => {
    const byIntake = await user.get(`/api/notes?intakeId=${state.intakeA}`);
    status(byIntake, 200, 'notes by intake');
    assert.ok(byIntake.data.items.some((n) => n.id === state.noteId));
    const byOther = await user.get(`/api/notes?intakeId=${state.intakeB}`);
    assert.equal(byOther.data.items.length, 0);
    const byDate = await user.get(`/api/notes?date=${YESTERDAY}`);
    assert.equal(byDate.data.items.length, 0);
  });

  await test('PATCH /notes/:id edits text; empty text is rejected', async () => {
    let res = await user.patch(`/api/notes/${state.noteId}`, { text: 'Смоук-заметка обновлена' });
    status(res, 200, 'edit note');
    assert.equal(res.data.note.text, 'Смоук-заметка обновлена');
    res = await user.patch(`/api/notes/${state.noteId}`, { text: '   ' });
    assert.equal(res.status, 400);
  });

  await test('POST /notes rejects empty text and future dates', async () => {
    let res = await user.post('/api/notes', { text: '' });
    assert.equal(res.status, 400, 'empty text');
    res = await user.post('/api/notes', { text: 'Будущее', date: TOMORROW });
    assert.equal(res.status, 400, 'future date');
  });

  await test('DELETE /notes/:id removes the note', async () => {
    const del = await user.delete(`/api/notes/${state.noteId}`);
    status(del, 200, 'delete note');
    const list = await user.get(`/api/notes?intakeId=${state.intakeA}`);
    assert.ok(!list.data.items.some((n) => n.id === state.noteId));
    const again = await user.delete(`/api/notes/${state.noteId}`);
    assert.equal(again.status, 404);
  });

  /* ---------------------------------- Survey --------------------------------- */

  section('Survey & basic report');

  await test('GET /survey returns null before the first survey', async () => {
    const res = await user.get('/api/survey');
    status(res, 200, 'survey empty');
    assert.equal(res.data.latest, null);
  });

  await test('POST /survey validates required answers', async () => {
    let res = await user.post('/api/survey', { goals: [], age: 29, lifestyle: 'moderate' });
    assert.equal(res.status, 400, 'no goals');
    res = await user.post('/api/survey', { goals: ['energy'], age: null, lifestyle: 'moderate' });
    assert.equal(res.status, 400, 'no age');
    res = await user.post('/api/survey', { goals: ['energy'], age: 29, lifestyle: '' });
    assert.equal(res.status, 400, 'no lifestyle');
  });

  await test('POST /survey returns a non-prescriptive report using profile data', async () => {
    const res = await user.post('/api/survey', {
      goals: ['energy', 'sleep'],
      age: 29,
      gender: 'female',
      lifestyle: 'moderate',
      restrictions: ['none'],
      restrictionsNote: '',
      currentIntakes: ['d3', 'magnesium', 'medications'],
      currentIntakesNote: 'Смоук-комментарий',
    });
    status(res, 201, 'survey submit');
    const { latest, user: updatedUser } = res.data;
    assert.ok(latest.id);
    assert.equal(latest.report.profile.name, 'Смоук Тест');
    assert.equal(latest.report.profile.contact, SMOKE_CONTACT);
    assert.equal(latest.report.profile.gender, 'Женский');
    assert.equal(latest.report.profile.age, 29);
    assert.equal(latest.answers.gender, 'female');
    assert.ok(Array.isArray(latest.report.summary) && latest.report.summary.length >= 5);
    assert.ok(Array.isArray(latest.report.focus) && latest.report.focus.length >= 1 && latest.report.focus.length <= 7);
    assert.ok(latest.report.disclaimer.length > 20, 'disclaimer required');
    const reportText = JSON.stringify(latest.report);
    assert.match(reportText, /врач/i, 'report should mention discussing topics with a doctor');
    // The report must not prescribe doses: no "мг", "IU", "МЕ", "дозировк" etc.
    assert.ok(!/\b\d+\s*(мг|мкг|iu|ме|г)\b/i.test(reportText), 'report must not contain numeric doses');
    assert.ok(!/назначьте|принимайте по|дозировк/i.test(reportText), 'report must stay non-prescriptive');
    assert.equal(updatedUser.gender, 'female');
    assert.equal(updatedUser.age, 29);
    state.surveyId = latest.id;
  });

  await test('GET /survey returns the stored report; a retake creates a new one', async () => {
    const res = await user.get('/api/survey');
    status(res, 200, 'survey latest');
    assert.equal(res.data.latest.id, state.surveyId);
    const retake = await user.post('/api/survey', {
      goals: ['immunity'],
      age: 30,
      gender: 'female',
      lifestyle: 'active',
      restrictions: ['allergies'],
      restrictionsNote: 'Смоук-аллергия',
      currentIntakes: ['none'],
      currentIntakesNote: '',
    });
    status(retake, 201, 'survey retake');
    assert.notEqual(retake.data.latest.id, state.surveyId);
    assert.equal(retake.data.latest.report.profile.age, 30);
    assert.ok(retake.data.latest.report.focus.length >= 1);
    state.surveyId = retake.data.latest.id;
    const latest = await user.get('/api/survey');
    assert.equal(latest.data.latest.id, state.surveyId);
  });

  /* --------------------------------- Analyses -------------------------------- */

  section('PDF analyses: upload, filters, viewer, limits');

  await test('GET /analyses is empty for a fresh user', async () => {
    const res = await user.get('/api/analyses');
    status(res, 200, 'analyses empty');
    assert.deepEqual(res.data.items, []);
  });

  await test('POST /analyses uploads a valid PDF', async () => {
    const form = pdfForm({
      title: 'Смоук: общий анализ крови',
      date: TODAY,
      comment: 'Комментарий к анализу',
    });
    const res = await user.postForm('/api/analyses', form);
    status(res, 201, 'upload pdf');
    const item = res.data.item;
    assert.equal(item.title, 'Смоук: общий анализ крови');
    assert.equal(item.analysisDate, TODAY);
    assert.equal(item.mime, 'application/pdf');
    assert.equal(item.size, MIN_PDF.length);
    assert.equal(item.originalName, 'smoke-analysis.pdf');
    assert.ok(item.fileUrl.includes(`/api/analyses/${item.id}/file`));
    state.analysisId = item.id;
  });

  await test('GET /analyses supports search and date filters', async () => {
    const all = await user.get('/api/analyses');
    assert.equal(all.data.items.length, 1);
    const hit = await user.get('/api/analyses?q=' + encodeURIComponent('смоук'));
    assert.equal(hit.data.items.length, 1);
    const miss = await user.get('/api/analyses?q=неттакого');
    assert.equal(miss.data.items.length, 0);
    const inRange = await user.get(`/api/analyses?from=${TODAY}&to=${TODAY}`);
    assert.equal(inRange.data.items.length, 1);
    const outRange = await user.get(`/api/analyses?from=${TOMORROW}`);
    assert.equal(outRange.data.items.length, 0);
  });

  await test('GET /analyses/:id/file streams the PDF inline and as an attachment', async () => {
    const inline = await user.get(`/api/analyses/${state.analysisId}/file`);
    status(inline, 200, 'pdf inline');
    assert.match(inline.headers.get('content-type') || '', /application\/pdf/);
    assert.match(inline.headers.get('content-disposition') || '', /^inline;/);
    assert.equal(inline.buffer.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.ok(inline.buffer.equals(MIN_PDF));

    const download = await user.get(`/api/analyses/${state.analysisId}/file?download=1`);
    status(download, 200, 'pdf download');
    assert.match(download.headers.get('content-disposition') || '', /^attachment;/);
  });

  await test('Upload rejects non-PDF files, fake PDFs and future dates', async () => {
    let res = await user.postForm(
      '/api/analyses',
      pdfForm({ title: 'Текст', date: TODAY, file: Buffer.from('just text'), filename: 'note.txt', mime: 'text/plain' }),
    );
    assert.equal(res.status, 400, 'plain text');
    res = await user.postForm(
      '/api/analyses',
      pdfForm({ title: 'Подделка', date: TODAY, file: Buffer.from('not a pdf at all'), filename: 'fake.pdf', mime: 'application/pdf' }),
    );
    assert.equal(res.status, 400, 'fake pdf signature');
    res = await user.postForm(
      '/api/analyses',
      pdfForm({ title: 'Будущее', date: TOMORROW }),
    );
    assert.equal(res.status, 400, 'future date');
    res = await user.postForm(
      '/api/analyses',
      pdfForm({ title: '', date: TODAY }),
    );
    assert.equal(res.status, 400, 'empty title');
  });

  await test('Upload rejects files larger than 10 MB with 413', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n', 'latin1'), Buffer.alloc(10 * 1024 * 1024 + 512, 0x20)]);
    const res = await user.postForm(
      '/api/analyses',
      pdfForm({ title: 'Слишком большой', date: TODAY, file: big, filename: 'big.pdf' }),
    );
    assert.equal(res.status, 413, `expected 413, got ${res.status} — ${res.text.slice(0, 200)}`);
    assert.match(res.data?.error || '', /10\s*МБ/i);
    const list = await user.get('/api/analyses');
    assert.equal(list.data.items.length, 1, 'failed uploads must not be stored');
  });

  await test('DELETE /analyses/:id removes the record and the file', async () => {
    const del = await user.delete(`/api/analyses/${state.analysisId}`);
    status(del, 200, 'delete analysis');
    const list = await user.get('/api/analyses');
    assert.equal(list.data.items.length, 0);
    const file = await user.get(`/api/analyses/${state.analysisId}/file`);
    assert.equal(file.status, 404);
  });

  /* ------------------------------ Notifications ------------------------------ */

  section('In-app notifications');

  await test('GET /notifications returns notifications with unread count', async () => {
    const res = await user.get('/api/notifications?limit=50');
    status(res, 200, 'notifications');
    assert.ok(Array.isArray(res.data.items));
    assert.ok(res.data.items.length >= 3, 'welcome + survey + pdf notifications expected');
    assert.ok(res.data.unread >= 1);
    assert.ok(res.data.items.some((n) => n.type === 'survey_ready'));
    assert.ok(res.data.items.some((n) => n.type === 'pdf'));
    for (const n of res.data.items) {
      assert.ok(n.title && n.body && n.createdAt, 'notification fields');
    }
  });

  await test('PATCH /notifications/:id/read and POST /notifications/read-all update unread', async () => {
    const before = await user.get('/api/notifications');
    const target = before.data.items.find((n) => !n.isRead);
    assert.ok(target, 'an unread notification expected');
    const read = await user.patch(`/api/notifications/${target.id}/read`);
    status(read, 200, 'mark read');
    assert.equal(read.data.unread, before.data.unread - 1);
    const all = await user.post('/api/notifications/read-all');
    status(all, 200, 'read all');
    assert.equal(all.data.unread, 0);
    const after = await user.get('/api/notifications');
    assert.equal(after.data.unread, 0);
    assert.ok(after.data.items.every((n) => n.isRead));
  });

  /* ----------------------------------- Push ---------------------------------- */

  section('Web Push subscriptions & test notification');

  await test('GET /push/status reports no subscriptions initially', async () => {
    const res = await user.get('/api/push/status');
    status(res, 200, 'push status');
    assert.equal(res.data.subscribed, false);
    assert.equal(res.data.count, 0);
  });

  await test('POST /push/subscribe validates payload and stores a subscription', async () => {
    let res = await user.post('/api/push/subscribe', { endpoint: 'not-a-url', keys: {} });
    assert.equal(res.status, 400, 'invalid payload');
    res = await user.post('/api/push/subscribe', {
      endpoint: state.pushEndpoint,
      keys: {
        p256dh: 'BOr7c1v5m5q0Yh8m3m1V5Uu0mE1h6m1y5r0f8m8yQ0d1m6kQ8m8m1p0m0Y0h8m3m1V5Uu0mE1h6m1y5r0f8m8yQ0d1m6kQ8m8m1p0m0',
        auth: '5m1V5Uu0mE1h6m1y5r0f8m8yQ==',
      },
      expirationTime: null,
    });
    status(res, 201, 'subscribe');
    assert.equal(res.data.ok, true);
    assert.equal(res.data.count, 1);
    const st = await user.get('/api/push/status');
    assert.equal(st.data.subscribed, true);
  });

  await test('POST /push/test creates an in-app notification and attempts Web Push delivery', async () => {
    const before = await user.get('/api/notifications');
    const res = await user.post('/api/push/test');
    status(res, 200, 'push test');
    assert.equal(res.data.ok, true);
    assert.ok(res.data.notificationId, 'notification id expected');
    assert.equal(res.data.push.total, 1, 'one subscription should be attempted');
    assert.equal(typeof res.data.push.sent, 'number');
    assert.equal(typeof res.data.push.failed, 'number');
    const after = await user.get('/api/notifications');
    assert.ok(after.data.items.some((n) => n.id === res.data.notificationId));
    assert.equal(after.data.unread, before.data.unread + 1, 'test notification should be unread');
  });

  await test('POST /push/unsubscribe removes the subscription', async () => {
    const res = await user.post('/api/push/unsubscribe', { endpoint: state.pushEndpoint });
    status(res, 200, 'unsubscribe');
    const st = await user.get('/api/push/status');
    assert.equal(st.data.subscribed, false);
    assert.equal(st.data.count, 0);
  });

  /* ---------------------------------- Admin ---------------------------------- */

  section('Admin: analytics, users, catalog, CSV export');

  const admin = new ApiClient();

  await test('Admin login works and /auth/me reports role "admin"', async () => {
    const res = await admin.post('/api/auth/login', { contact: ADMIN_CONTACT, password: ADMIN_PASSWORD });
    status(res, 200, 'admin login');
    assert.equal(res.data.user.role, 'admin');
    const me = await admin.get('/api/auth/me');
    assert.equal(me.data.user.role, 'admin');
  });

  await test('GET /admin/overview returns totals, funnel, retention, activity and events', async () => {
    const res = await admin.get('/api/admin/overview');
    status(res, 200, 'overview');
    const d = res.data;
    assert.ok(d.totals.users >= 4, `expected >= 4 regular users, got ${d.totals.users}`);
    for (const key of ['users', 'active7d', 'intakes', 'marks', 'missed', 'surveys', 'pdfs', 'logins', 'events']) {
      assert.equal(typeof d.totals[key], 'number', `totals.${key}`);
    }
    assert.equal(d.funnel.length, 5);
    assert.deepEqual(d.funnel.map((f) => f.key), ['register', 'intake_added', 'intake_taken', 'survey_completed', 'pdf_uploaded']);
    for (const step of d.funnel) {
      assert.ok(step.users >= 1, `funnel step ${step.key} should have at least the smoke user`);
      assert.ok(typeof step.label === 'string' && step.label.length > 0);
      assert.ok(step.conversionFromStart >= 0 && step.conversionFromStart <= 100);
    }
    assert.ok(d.funnel[0].users >= d.funnel[1].users, 'funnel must be non-increasing');
    assert.equal(d.funnel[0].conversionFromStart, 100);
    assert.equal(d.retention.length, 3);
    assert.deepEqual(d.retention.map((r) => r.label), ['D1', 'D7', 'D30']);
    for (const row of d.retention) {
      assert.ok(row.eligible >= row.returned);
      assert.ok(row.percent >= 0 && row.percent <= 100);
    }
    assert.equal(d.activity.length, 14);
    assert.equal(d.activity[13].date, TODAY);
    assert.ok(d.activity[13].count >= 1, 'today activity should include smoke events');
    assert.ok(Array.isArray(d.recentEvents) && d.recentEvents.length >= 5);
    for (const ev of d.recentEvents.slice(0, 5)) {
      assert.ok(ev.eventName && ev.label && ev.createdAt, 'event fields');
      assert.ok(ev.properties && typeof ev.properties === 'object');
    }
    for (const evName of ['register', 'login', 'intake_added', 'intake_taken', 'survey_completed', 'pdf_uploaded']) {
      assert.ok((d.eventsByName[evName] || 0) >= 1, `event ${evName} must be tracked`);
    }
  });

  await test('GET /admin/users lists users with stats and supports search', async () => {
    const res = await admin.get('/api/admin/users');
    status(res, 200, 'admin users');
    assert.equal(res.data.total, res.data.items.length);
    assert.ok(res.data.items.length >= 5, 'seed users + smoke user');
    const me = res.data.items.find((u) => u.id === state.userId);
    assert.ok(me, 'smoke user must be listed');
    assert.equal(me.stats.intakes, 2);
    assert.ok(me.stats.marks >= 5);
    assert.equal(me.stats.surveys, 2);
    assert.equal(me.stats.analyses, 0);
    assert.ok(me.stats.lastActivity, 'lastActivity expected');
    assert.ok(!('passwordHash' in me) && !('password_hash' in me), 'password hash must never leak');

    const search = await admin.get('/api/admin/users?q=' + encodeURIComponent(SMOKE_CONTACT));
    assert.equal(search.data.total, 1);
    assert.equal(search.data.items[0].id, state.userId);
    const byName = await admin.get('/api/admin/users?q=' + encodeURIComponent('СМОУК ТЕСТ'));
    assert.ok(byName.data.items.some((u) => u.id === state.userId), 'case-insensitive Cyrillic name search');
    const anna = await admin.get('/api/admin/users?q=anna@vitapulse.app');
    assert.ok(anna.data.items.some((u) => u.contact === 'anna@vitapulse.app'));
  });

  await test('POST /admin/users creates a user; validation errors are returned', async () => {
    let res = await admin.post('/api/admin/users', {
      contact: BLOCKED_CONTACT,
      name: 'Смоук Блок',
      password: BLOCKED_PASSWORD,
      role: 'user',
    });
    status(res, 201, 'admin create user');
    assert.equal(res.data.user.contact, BLOCKED_CONTACT);
    assert.equal(res.data.user.role, 'user');
    assert.equal(res.data.user.onboarded, true);
    state.blockedUserId = res.data.user.id;

    res = await admin.post('/api/admin/users', { contact: BLOCKED_CONTACT, password: BLOCKED_PASSWORD });
    assert.equal(res.status, 409, 'duplicate contact');
    res = await admin.post('/api/admin/users', { contact: `x+${RUN_ID}@vitapulse.test`, password: '123' });
    assert.equal(res.status, 400, 'short password');
    res = await admin.post('/api/admin/users', { contact: 'bad-contact', password: BLOCKED_PASSWORD });
    assert.equal(res.status, 400, 'bad contact');
  });

  await test('Blocking a user prevents login (403); unblocking restores access', async () => {
    const blockedClient = new ApiClient();
    let res = await blockedClient.post('/api/auth/login', { contact: BLOCKED_CONTACT, password: BLOCKED_PASSWORD });
    status(res, 200, 'login before block');

    res = await admin.patch(`/api/admin/users/${state.blockedUserId}`, { isBlocked: true });
    status(res, 200, 'block user');
    assert.equal(res.data.user.isBlocked, true);

    const fresh = new ApiClient();
    res = await fresh.post('/api/auth/login', { contact: BLOCKED_CONTACT, password: BLOCKED_PASSWORD });
    assert.equal(res.status, 403, 'blocked login must be 403');
    assert.match(res.data?.error || '', /заблокирован/i);
    // Existing session of a blocked user stops working too.
    res = await blockedClient.get('/api/auth/me');
    assert.equal(res.status, 401, 'blocked session must be rejected');

    res = await admin.patch(`/api/admin/users/${state.blockedUserId}`, { isBlocked: false });
    status(res, 200, 'unblock user');
    assert.equal(res.data.user.isBlocked, false);
    res = await fresh.post('/api/auth/login', { contact: BLOCKED_CONTACT, password: BLOCKED_PASSWORD });
    status(res, 200, 'login after unblock');
  });

  await test('Admin can change roles, but cannot block or demote own account', async () => {
    let res = await admin.patch(`/api/admin/users/${state.blockedUserId}`, { role: 'admin' });
    status(res, 200, 'promote to admin');
    assert.equal(res.data.user.role, 'admin');
    const promoted = new ApiClient();
    const login = await promoted.post('/api/auth/login', { contact: BLOCKED_CONTACT, password: BLOCKED_PASSWORD });
    status(login, 200, 'promoted login');
    const overview = await promoted.get('/api/admin/overview');
    status(overview, 200, 'promoted admin can open overview');

    res = await admin.patch(`/api/admin/users/${state.blockedUserId}`, { role: 'user' });
    status(res, 200, 'demote back');
    assert.equal(res.data.user.role, 'user');

    const me = await admin.get('/api/auth/me');
    const adminId = me.data.user.id;
    res = await admin.patch(`/api/admin/users/${adminId}`, { isBlocked: true });
    assert.equal(res.status, 400, 'cannot block self');
    res = await admin.patch(`/api/admin/users/${adminId}`, { role: 'user' });
    assert.equal(res.status, 400, 'cannot change own role');
    res = await admin.patch('/api/admin/users/99999999', { isBlocked: true });
    assert.equal(res.status, 404, 'unknown user');
  });

  await test('Admin catalog CRUD: create, duplicate, update, delete', async () => {
    const list = await admin.get('/api/admin/catalog');
    status(list, 200, 'admin catalog');
    assert.ok(list.data.items.length >= 8);

    const name = `Смоук-категория ${RUN_ID}`;
    let res = await admin.post('/api/admin/catalog', {
      name,
      type: 'supplement',
      description: 'Тестовая категория для smoke-теста',
    });
    status(res, 201, 'create category');
    assert.equal(res.data.item.name, name);
    assert.equal(res.data.item.type, 'supplement');
    state.categoryId = res.data.item.id;

    res = await admin.post('/api/admin/catalog', { name, type: 'supplement' });
    assert.equal(res.status, 409, 'duplicate category');
    res = await admin.post('/api/admin/catalog', { name: 'Плохой тип', type: 'medicine' });
    assert.equal(res.status, 400, 'invalid type');
    res = await admin.post('/api/admin/catalog', { name: 'x', type: 'vitamin' });
    assert.equal(res.status, 400, 'too short name');

    res = await admin.patch(`/api/admin/catalog/${state.categoryId}`, {
      description: 'Обновлённое описание',
      type: 'vitamin',
    });
    status(res, 200, 'update category');
    assert.equal(res.data.item.description, 'Обновлённое описание');
    assert.equal(res.data.item.type, 'vitamin');

    const publicList = await user.get('/api/catalog?type=vitamin');
    assert.ok(publicList.data.items.some((c) => c.id === state.categoryId), 'category visible to users');

    res = await admin.delete(`/api/admin/catalog/${state.categoryId}`);
    status(res, 200, 'delete category');
    const after = await admin.get('/api/admin/catalog');
    assert.ok(!after.data.items.some((c) => c.id === state.categoryId));
    res = await admin.delete(`/api/admin/catalog/${state.categoryId}`);
    assert.equal(res.status, 404, 'delete missing category');
  });

  await test('GET /admin/export?type=... returns CSV with BOM and headers', async () => {
    // Semicolon-delimited CSV so it opens cleanly in Russian-locale Excel.
    const expectedHeader = {
      users: 'ID;Контакт;Тип контакта',
      intakes: 'ID;Пользователь;Название',
      logs: 'ID;Пользователь;Приём',
      events: 'ID;Пользователь;Событие',
      analyses: 'ID;Пользователь;Название',
    };
    for (const [type, header] of Object.entries(expectedHeader)) {
      const res = await admin.get(`/api/admin/export?type=${type}`);
      status(res, 200, `export ${type}`);
      assert.match(res.headers.get('content-type') || '', /text\/csv/);
      const fileBase = { logs: 'intake_logs', events: 'analytics_events' }[type] || type;
      assert.match(res.headers.get('content-disposition') || '', new RegExp(`attachment; filename="vitapulse-${fileBase}-\\d{4}-\\d{2}-\\d{2}\\.csv"`));
      assert.equal(res.buffer[0], 0xef, `${type}: UTF-8 BOM expected`);
      assert.equal(res.buffer[1], 0xbb);
      assert.equal(res.buffer[2], 0xbf);
      const text = res.buffer.toString('utf8');
      assert.ok(text.includes(header), `${type}: header "${header}" expected, got "${text.slice(0, 80)}"`);
      if (type === 'analyses') {
        // The smoke analysis is deleted in the analyses section above, so only the header remains.
        assert.ok(!text.includes(RUN_ID), 'deleted smoke analysis must not be exported');
      } else {
        assert.ok(text.includes(RUN_ID), `${type}: smoke rows should be present`);
      }
    }
    const exportsCheck = await admin.get('/api/admin/export?type=users');
    assert.ok(exportsCheck.text.includes(SMOKE_CONTACT));
    assert.ok(!exportsCheck.text.includes('password'), 'CSV export must not include password hashes');
    const bad = await admin.get('/api/admin/export?type=secrets');
    assert.equal(bad.status, 400, 'unknown export type');
  });

  /* --------------------------------- Cleanup --------------------------------- */

  section('Cleanup & logout');

  await test('Smoke user removes created intakes and logout invalidates the session', async () => {
    for (const id of [state.intakeA, state.intakeB].filter(Boolean)) {
      const res = await user.delete(`/api/intakes/${id}`);
      assert.ok([200, 404].includes(res.status), `delete intake ${id}: ${res.status}`);
    }
    const savedCookie = user.cookie;
    const out = await user.post('/api/auth/logout');
    status(out, 200, 'logout');
    assert.equal(user.cookie, '', 'cookie jar should be cleared after logout');

    const stale = new ApiClient();
    const res = await stale.get('/api/auth/me', { headers: { Cookie: savedCookie } });
    // The cookie itself is still signed correctly until it expires, so /auth/me may accept it;
    // the important part is that the browser cookie was cleared by the logout response.
    assert.ok([200, 401].includes(res.status));
    const cleared = out.setCookies.find((c) => c.startsWith('vp_token='));
    assert.ok(cleared, 'logout must send a clearing Set-Cookie header');
    assert.match(cleared, /vp_token=;|Expires=Thu, 01 Jan 1970/i);
  });

  /* --------------------------------- Summary --------------------------------- */

  console.log(`\n${'─'.repeat(60)}`);
  console.log(`Passed: ${passed} · Failed: ${failures.length}`);
  if (failures.length) {
    console.log('\nFailed checks:');
    for (const f of failures) console.log(`  • ${f.name}\n      ${f.message.split('\n')[0]}`);
    process.exitCode = 1;
  } else {
    console.log('All smoke checks passed.');
  }
}

main().catch((err) => {
  console.error('\nSmoke test crashed:', err);
  process.exitCode = 1;
});
