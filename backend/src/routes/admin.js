import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { all, get, run, transaction } from '../db.js';
import {
  HttpError,
  addDays,
  ah,
  cleanString,
  diffDays,
  isValidDate,
  normalizeContact,
  nowIso,
  parseJson,
  toCsv,
} from '../utils.js';
import { requireAdmin } from '../middleware/auth.js';
import { createDefaultSettings, serializeUser } from '../serializers.js';
import { EVENT_LABELS, track } from '../services/analytics.js';
import { createNotification } from '../services/notifications.js';
import { validatePassword } from './auth.js';

const router = Router();
router.use(requireAdmin);

const FUNNEL_STEPS = [
  { key: 'register', label: 'Регистрация', event: null },
  { key: 'intake_added', label: 'Добавил приём', event: 'intake_added' },
  { key: 'intake_taken', label: 'Первая отметка', event: 'intake_taken' },
  { key: 'survey_completed', label: 'Прошёл опрос', event: 'survey_completed' },
  { key: 'pdf_uploaded', label: 'Загрузил PDF', event: 'pdf_uploaded' },
];

function percent(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

/* ------------------------------ Analytics ------------------------------ */

router.get(
  '/overview',
  ah(async (_req, res) => {
    const todayUtc = new Date().toISOString().slice(0, 10);
    const users = all("SELECT id, name, contact, created_at FROM users WHERE role = 'user'");
    const regularIds = new Set(users.map((u) => u.id));
    const events = all(
      'SELECT id, user_id, event_name, properties, created_at FROM analytics_events ORDER BY created_at DESC, id DESC',
    );

    const eventsByName = {};
    const activeDatesByUser = new Map();
    const usersByEvent = new Map();
    for (const e of events) {
      eventsByName[e.event_name] = (eventsByName[e.event_name] || 0) + 1;
      if (e.user_id && regularIds.has(e.user_id)) {
        const date = String(e.created_at).slice(0, 10);
        if (!activeDatesByUser.has(e.user_id)) activeDatesByUser.set(e.user_id, new Set());
        activeDatesByUser.get(e.user_id).add(date);
        if (e.event_name !== 'register') {
          if (!usersByEvent.has(e.event_name)) usersByEvent.set(e.event_name, new Set());
          usersByEvent.get(e.event_name).add(e.user_id);
        }
      }
    }

    const registeredSet = new Set(users.map((u) => u.id));
    const funnel = FUNNEL_STEPS.map((step, index) => {
      const count =
        step.key === 'register'
          ? registeredSet.size
          : (usersByEvent.get(step.event)?.size || 0);
      const prevCount = index === 0 ? count : null;
      return {
        key: step.key,
        label: step.label,
        users: count,
        conversionFromStart: percent(count, registeredSet.size),
        ...(index === 0
          ? {}
          : {
              conversionFromPrev: percent(
                count,
                FUNNEL_STEPS[index - 1].key === 'register'
                  ? prevCount ?? registeredSet.size
                  : usersByEvent.get(FUNNEL_STEPS[index - 1].event)?.size || 0,
              ),
            }),
      };
    });

    // Retention: rolling "returned on day N or later" by registration date.
    const retention = [1, 7, 30].map((days) => {
      let eligible = 0;
      let returned = 0;
      for (const user of users) {
        const regDate = String(user.created_at).slice(0, 10);
        if (diffDays(todayUtc, regDate) < days) continue;
        eligible += 1;
        const threshold = addDays(regDate, days);
        const dates = activeDatesByUser.get(user.id) || new Set();
        for (const d of dates) {
          if (d >= threshold) {
            returned += 1;
            break;
          }
        }
      }
      return {
        days,
        label: `D${days}`,
        title: days === 1 ? 'На следующий день' : `Через ${days} дней`,
        eligible,
        returned,
        percent: percent(returned, eligible),
      };
    });

    const activityMap = new Map();
    for (const e of events) {
      const d = String(e.created_at).slice(0, 10);
      activityMap.set(d, (activityMap.get(d) || 0) + 1);
    }
    const activity = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = addDays(todayUtc, -i);
      activity.push({ date: d, count: activityMap.get(d) || 0 });
    }

    const weekAgoIso = new Date(Date.now() - 7 * 86400000).toISOString();
    const active7d = [...activeDatesByUser.keys()].filter((userId) =>
      events.some((e) => e.user_id === userId && e.created_at >= weekAgoIso),
    ).length;

    const userById = new Map(users.map((u) => [u.id, u]));
    const recentEvents = events.slice(0, 25).map((e) => ({
      id: e.id,
      eventName: e.event_name,
      label: EVENT_LABELS[e.event_name] || e.event_name,
      userId: e.user_id,
      userName: userById.get(e.user_id)?.name || null,
      userContact: userById.get(e.user_id)?.contact || null,
      properties: parseJson(e.properties, {}),
      createdAt: e.created_at,
    }));

    const totals = {
      users: users.length,
      active7d,
      intakes: get('SELECT COUNT(*) AS c FROM intakes').c,
      marks: get('SELECT COUNT(*) AS c FROM intake_logs').c,
      missed: eventsByName.intake_missed || 0,
      surveys: eventsByName.survey_completed || 0,
      pdfs: eventsByName.pdf_uploaded || 0,
      logins: eventsByName.login || 0,
      events: events.length,
    };

    res.json({
      totals,
      eventsByName,
      funnel,
      retention,
      activity,
      recentEvents,
      generatedAt: nowIso(),
    });
  }),
);

/* ------------------------------- Users ------------------------------- */

router.get(
  '/users',
  ah(async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const rows = all(
      `SELECT u.*,
        (SELECT COUNT(*) FROM intakes i WHERE i.user_id = u.id) AS intakes_count,
        (SELECT COUNT(*) FROM intake_logs l WHERE l.user_id = u.id) AS marks_count,
        (SELECT COUNT(*) FROM survey_results s WHERE s.user_id = u.id) AS surveys_count,
        (SELECT COUNT(*) FROM analyses a WHERE a.user_id = u.id) AS analyses_count,
        (SELECT MAX(e.created_at) FROM analytics_events e WHERE e.user_id = u.id) AS last_activity
       FROM users u
       ORDER BY CASE WHEN u.role = 'user' THEN 0 ELSE 1 END, u.created_at DESC`,
    );
    const items = rows
      .map((row) => ({
        ...serializeUser(row),
        stats: {
          intakes: row.intakes_count,
          marks: row.marks_count,
          surveys: row.surveys_count,
          analyses: row.analyses_count,
          lastActivity: row.last_activity || null,
        },
      }))
      .filter(
        (u) =>
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.contact.toLowerCase().includes(q),
      );
    res.json({ items, total: items.length });
  }),
);

router.post(
  '/users',
  ah(async (req, res) => {
    const { contact: rawContact, name: rawName, password, role: rawRole } = req.body || {};
    const normalized = normalizeContact(rawContact);
    if (!normalized) throw new HttpError(400, 'Укажите корректный e-mail или телефон');
    validatePassword(password);
    const role = rawRole === 'admin' ? 'admin' : 'user';
    let name = '';
    if (rawName !== undefined) {
      name = cleanString(rawName, { max: 120 }) ?? '';
    }
    if (get('SELECT id FROM users WHERE contact = ?', normalized.contact)) {
      throw new HttpError(409, 'Пользователь с таким контактом уже существует');
    }
    const hash = await bcrypt.hash(password, 10);
    const now = nowIso();
    const userId = transaction(() => {
      const result = run(
        `INSERT INTO users (contact, contact_type, password_hash, role, name, gender, age, goals, onboarded, is_blocked, created_at)
         VALUES (?, ?, ?, ?, ?, 'unspecified', NULL, '[]', 1, 0, ?)`,
        normalized.contact,
        normalized.type,
        hash,
        role,
        name,
        now,
      );
      const id = Number(result.lastInsertRowid);
      createDefaultSettings(id, 'Europe/Moscow');
      return id;
    });
    track(userId, 'register', { contactType: normalized.type, createdByAdmin: true }, now);
    track(req.user.id, 'admin_user_created', { targetUserId: userId, role }, now);
    createNotification({
      userId,
      type: 'system',
      title: 'Добро пожаловать в VitaPulse',
      body: 'Аккаунт создан администратором. Заполните профиль и добавьте первый приём.',
      link: '/profile',
      createdAt: now,
    });
    const row = get('SELECT * FROM users WHERE id = ?', userId);
    res.status(201).json({ user: serializeUser(row) });
  }),
);

router.patch(
  '/users/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const row = get('SELECT * FROM users WHERE id = ?', id);
    if (!row) throw new HttpError(404, 'Пользователь не найден');
    const body = req.body || {};
    const updates = [];
    const params = [];
    const changes = {};

    if (body.isBlocked !== undefined) {
      if (id === req.user.id && body.isBlocked) {
        throw new HttpError(400, 'Нельзя заблокировать собственный аккаунт');
      }
      updates.push('is_blocked = ?');
      params.push(body.isBlocked ? 1 : 0);
      changes.isBlocked = !!body.isBlocked;
    }
    if (body.role !== undefined) {
      if (!['user', 'admin'].includes(body.role)) throw new HttpError(400, 'Некорректная роль');
      if (id === req.user.id && body.role !== row.role) {
        throw new HttpError(400, 'Нельзя изменить роль собственного аккаунта');
      }
      updates.push('role = ?');
      params.push(body.role);
      changes.role = body.role;
    }
    if (body.name !== undefined) {
      const name = cleanString(body.name, { max: 120 });
      if (name === null) throw new HttpError(400, 'ФИО не должно быть длиннее 120 символов');
      updates.push('name = ?');
      params.push(name);
      changes.name = name;
    }
    if (!updates.length) throw new HttpError(400, 'Нет данных для обновления');
    params.push(id);
    run(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, ...params);
    track(req.user.id, 'admin_user_updated', { targetUserId: id, changes });
    const updated = get('SELECT * FROM users WHERE id = ?', id);
    res.json({ user: serializeUser(updated) });
  }),
);

/* ------------------------------- CSV export ------------------------------- */

const EXPORTS = {
  users: {
    file: 'users',
    columns: [
      { label: 'ID', key: 'id' },
      { label: 'Контакт', key: 'contact' },
      { label: 'Тип контакта', key: 'contact_type' },
      { label: 'Роль', key: 'role' },
      { label: 'ФИО', key: 'name' },
      { label: 'Пол', key: 'gender' },
      { label: 'Возраст', key: 'age' },
      { label: 'Цели', value: (r) => parseJson(r.goals, []).join(', ') },
      { label: 'Онбординг', value: (r) => (r.onboarded ? 'да' : 'нет') },
      { label: 'Заблокирован', value: (r) => (r.is_blocked ? 'да' : 'нет') },
      { label: 'Создан', key: 'created_at' },
    ],
    rows: () => all('SELECT * FROM users ORDER BY id'),
  },
  intakes: {
    file: 'intakes',
    columns: [
      { label: 'ID', key: 'id' },
      { label: 'Пользователь', key: 'user_contact' },
      { label: 'Название', key: 'name' },
      { label: 'Тип', key: 'type' },
      { label: 'Доза', key: 'dose' },
      { label: 'Кратность', key: 'frequency' },
      { label: 'Время', key: 'times' },
      { label: 'Дни недели', key: 'days_of_week' },
      { label: 'Начало курса', key: 'start_date' },
      { label: 'Конец курса', key: 'end_date' },
      { label: 'По назначению врача', value: (r) => (r.by_doctor ? 'да' : 'нет') },
      { label: 'Напоминания', value: (r) => (r.reminder_enabled ? 'да' : 'нет') },
      { label: 'Создан', key: 'created_at' },
    ],
    rows: () =>
      all(
        `SELECT i.*, u.contact AS user_contact FROM intakes i JOIN users u ON u.id = i.user_id ORDER BY i.id`,
      ),
  },
  logs: {
    file: 'intake_logs',
    columns: [
      { label: 'ID', key: 'id' },
      { label: 'Пользователь', key: 'user_contact' },
      { label: 'Приём', key: 'intake_name' },
      { label: 'Дата', key: 'date' },
      { label: 'Время', key: 'slot_time' },
      { label: 'Статус', key: 'status' },
      { label: 'Отмечено', key: 'taken_at' },
      { label: 'Задним числом', value: (r) => (r.backfilled ? 'да' : 'нет') },
    ],
    rows: () =>
      all(
        `SELECT l.*, u.contact AS user_contact, i.name AS intake_name
         FROM intake_logs l JOIN users u ON u.id = l.user_id JOIN intakes i ON i.id = l.intake_id
         ORDER BY l.date DESC, l.id DESC`,
      ),
  },
  events: {
    file: 'analytics_events',
    columns: [
      { label: 'ID', key: 'id' },
      { label: 'Пользователь', key: 'user_contact' },
      { label: 'Событие', key: 'event_name' },
      { label: 'Свойства', key: 'properties' },
      { label: 'Время', key: 'created_at' },
    ],
    rows: () =>
      all(
        `SELECT e.*, u.contact AS user_contact FROM analytics_events e
         LEFT JOIN users u ON u.id = e.user_id ORDER BY e.created_at DESC, e.id DESC`,
      ),
  },
  analyses: {
    file: 'analyses',
    columns: [
      { label: 'ID', key: 'id' },
      { label: 'Пользователь', key: 'user_contact' },
      { label: 'Название', key: 'title' },
      { label: 'Дата анализа', key: 'analysis_date' },
      { label: 'Комментарий', key: 'comment' },
      { label: 'Имя файла', key: 'original_name' },
      { label: 'Размер, байт', key: 'size' },
      { label: 'Загружен', key: 'created_at' },
    ],
    rows: () =>
      all(
        `SELECT a.*, u.contact AS user_contact FROM analyses a JOIN users u ON u.id = a.user_id ORDER BY a.id`,
      ),
  },
};

router.get(
  '/export',
  ah(async (req, res) => {
    const type = String(req.query.type || '');
    const config = EXPORTS[type];
    if (!config) throw new HttpError(400, 'Неизвестный тип выгрузки');
    const rows = config.rows();
    const csv = toCsv(rows, config.columns);
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="vitapulse-${config.file}-${date}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(`\uFEFF${csv}`);
  }),
);

export default router;
