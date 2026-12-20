import { Router } from 'express';
import { all, get, run } from '../db.js';
import {
  HttpError,
  ah,
  getZonedNow,
  isValidDate,
  isValidTime,
  minutesToTime,
  nowIso,
  timeToMinutes,
} from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import { serializeIntake, serializeLog } from '../serializers.js';
import { track } from '../services/analytics.js';
import {
  buildIntakeDetail,
  buildLogMap,
  calcIntakeStreak,
  getOwnedIntake,
  getScheduledSlots,
  loadUserIntakes,
  summarizeIntakeOnDate,
} from '../services/intakeService.js';

const router = Router();
router.use(requireAuth);

const TYPES = ['vitamin', 'mineral', 'supplement', 'medicine'];
const ICONS = [
  'pill',
  'sun',
  'moon',
  'leaf',
  'heart',
  'droplet',
  'flask',
  'sparkles',
  'shield',
  'activity',
];
const DEFAULT_ICON = {
  vitamin: 'sun',
  mineral: 'leaf',
  supplement: 'sparkles',
  medicine: 'pill',
};
const DEFAULT_COLOR = {
  vitamin: '#FFB020',
  mineral: '#7FA99B',
  supplement: '#34C7A6',
  medicine: '#5B7C99',
};

function generateTimesFromOne(time, count) {
  const start = timeToMinutes(time);
  const result = [];
  for (let i = 0; i < count; i += 1) result.push(minutesToTime(start + i * 240));
  return result;
}

/**
 * Validates and normalizes an intake payload (create or update).
 * Returns column values ready for SQLite.
 */
function buildIntakeValues(body, existing, defaultStartDate) {
  const b = body || {};

  const name = b.name !== undefined ? b.name : existing?.name;
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    throw new HttpError(400, 'Укажите название приёма (до 100 символов)');
  }

  const type = b.type !== undefined ? b.type : existing?.type;
  if (!TYPES.includes(type)) {
    throw new HttpError(400, 'Выберите тип: витамин, минерал, добавка или лекарство');
  }

  const dose = b.dose !== undefined ? b.dose : existing?.dose;
  if (typeof dose !== 'string' || !dose.trim() || dose.trim().length > 60) {
    throw new HttpError(400, 'Укажите дозу так, как она написана в инструкции или назначении (до 60 символов)');
  }

  let frequency;
  if (b.frequency !== undefined) frequency = Number(b.frequency);
  else if (existing) frequency = existing.frequency;
  else if (Array.isArray(b.times) && b.times.length) frequency = b.times.length;
  else frequency = 1;

  let rawTimes;
  if (b.times !== undefined) rawTimes = b.times;
  else if (b.time !== undefined && isValidTime(b.time)) {
    rawTimes = frequency > 1 ? generateTimesFromOne(b.time, frequency) : [b.time];
  } else rawTimes = existing?.times;

  if (!Number.isInteger(frequency) || frequency < 1 || frequency > 6) {
    throw new HttpError(400, 'Кратность должна быть от 1 до 6 раз в день');
  }
  if (!Array.isArray(rawTimes) || rawTimes.length === 0) {
    throw new HttpError(400, 'Укажите время приёма');
  }
  if (rawTimes.length !== frequency) {
    throw new HttpError(400, 'Количество времён приёма должно совпадать с кратностью');
  }
  if (rawTimes.some((t) => !isValidTime(t))) {
    throw new HttpError(400, 'Укажите время приёма в формате ЧЧ:ММ');
  }
  const times = [...new Set(rawTimes)].sort();
  if (times.length !== rawTimes.length) {
    throw new HttpError(400, 'Время приёма не должно повторяться');
  }

  const rawDays = b.daysOfWeek !== undefined ? b.daysOfWeek : existing?.daysOfWeek;
  if (!Array.isArray(rawDays) || rawDays.length === 0) {
    throw new HttpError(400, 'Выберите хотя бы один день недели');
  }
  const days = [...new Set(rawDays.map(Number))].sort((a, b2) => a - b2);
  if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    throw new HttpError(400, 'Дни недели должны быть числами от 1 (понедельник) до 7 (воскресенье)');
  }

  const startDate = b.startDate !== undefined ? b.startDate : existing?.startDate ?? defaultStartDate;
  if (!isValidDate(startDate)) throw new HttpError(400, 'Укажите корректную дату начала курса');

  let endDate = b.endDate !== undefined ? b.endDate : existing?.endDate ?? null;
  if (endDate === '') endDate = null;
  if (endDate !== null && !isValidDate(endDate)) {
    throw new HttpError(400, 'Укажите корректную дату окончания курса');
  }
  if (endDate && endDate < startDate) {
    throw new HttpError(400, 'Дата окончания курса не может быть раньше даты начала');
  }

  const byDoctor =
    b.byDoctor !== undefined ? (b.byDoctor ? 1 : 0) : existing ? (existing.byDoctor ? 1 : 0) : 0;

  const color = b.color !== undefined ? b.color : existing?.color ?? DEFAULT_COLOR[type];
  if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) {
    throw new HttpError(400, 'Некорректный цвет приёма');
  }

  const icon = b.icon !== undefined ? b.icon : existing?.icon ?? DEFAULT_ICON[type];
  if (!ICONS.includes(icon)) throw new HttpError(400, 'Некорректная иконка приёма');

  const reminderEnabled =
    b.reminderEnabled !== undefined
      ? b.reminderEnabled
        ? 1
        : 0
      : existing
        ? existing.reminderEnabled
          ? 1
          : 0
        : 1;

  return {
    name: name.trim(),
    type,
    dose: dose.trim(),
    frequency,
    times: JSON.stringify(times),
    days_of_week: JSON.stringify(days),
    start_date: startDate,
    end_date: endDate,
    by_doctor: byDoctor,
    color: color.toUpperCase(),
    icon,
    reminder_enabled: reminderEnabled,
  };
}

router.get(
  '/',
  ah(async (req, res) => {
    const userId = req.user.id;
    const settingsRow = req.settingsRow;
    const zoned = getZonedNow(settingsRow.timezone);
    const today = zoned.date;
    const date = isValidDate(String(req.query.date || '')) ? String(req.query.date) : today;
    const q = String(req.query.q || '').trim().toLowerCase();
    const type = String(req.query.type || '');
    const status = String(req.query.status || 'all');

    const intakes = loadUserIntakes(userId);
    const logRows = all('SELECT * FROM intake_logs WHERE user_id = ?', userId);
    const logsMap = buildLogMap(logRows);
    const logSet = new Set(logRows.map((r) => `${r.intake_id}|${r.date}|${r.slot_time}`));

    const items = [];
    for (const intake of intakes) {
      if (q && !intake.name.toLowerCase().includes(q)) continue;
      if (TYPES.includes(type) && intake.type !== type) continue;
      const ended = !!intake.endDate && intake.endDate < today;
      if (status === 'active' && ended) continue;
      if (status === 'ended' && !ended) continue;
      const summary = summarizeIntakeOnDate(
        intake,
        date,
        logsMap,
        today,
        zoned.minutes,
        settingsRow.repeat_delay_min || 45,
      );
      items.push({
        ...intake,
        today: summary,
        streak: calcIntakeStreak(intake, today, logSet),
        isEnded: ended,
      });
    }

    // Active courses first; inside each group preserve creation order.
    items.sort((a, b) => Number(a.isEnded) - Number(b.isEnded) || a.id - b.id);
    res.json({ items, date, today });
  }),
);

router.post(
  '/',
  ah(async (req, res) => {
    const settingsRow = req.settingsRow;
    const today = getZonedNow(settingsRow.timezone).date;
    const values = buildIntakeValues(req.body || {}, null, today);
    const now = nowIso();
    const result = run(
      `INSERT INTO intakes
        (user_id, name, type, dose, frequency, times, days_of_week, start_date, end_date, by_doctor, color, icon, reminder_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      req.user.id,
      values.name,
      values.type,
      values.dose,
      values.frequency,
      values.times,
      values.days_of_week,
      values.start_date,
      values.end_date,
      values.by_doctor,
      values.color,
      values.icon,
      values.reminder_enabled,
      now,
      now,
    );
    const id = Number(result.lastInsertRowid);
    track(req.user.id, 'intake_added', {
      intakeId: id,
      type: values.type,
      frequency: values.frequency,
      byDoctor: !!values.by_doctor,
      hasEndDate: !!values.end_date,
    });
    const row = get('SELECT * FROM intakes WHERE id = ?', id);
    res.status(201).json({ ...buildIntakeDetail(req.user.id, row, settingsRow), ok: true });
  }),
);

router.get(
  '/:id',
  ah(async (req, res) => {
    const row = getOwnedIntake(req.user.id, req.params.id);
    if (!row) throw new HttpError(404, 'Приём не найден');
    res.json(buildIntakeDetail(req.user.id, row, req.settingsRow));
  }),
);

router.patch(
  '/:id',
  ah(async (req, res) => {
    const userId = req.user.id;
    const existingRow = getOwnedIntake(userId, req.params.id);
    if (!existingRow) throw new HttpError(404, 'Приём не найден');
    const existing = serializeIntake(existingRow);
    const today = getZonedNow(req.settingsRow.timezone).date;
    const values = buildIntakeValues(req.body || {}, existing, today);

    run(
      `UPDATE intakes SET
         name = ?, type = ?, dose = ?, frequency = ?, times = ?, days_of_week = ?,
         start_date = ?, end_date = ?, by_doctor = ?, color = ?, icon = ?, reminder_enabled = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      values.name,
      values.type,
      values.dose,
      values.frequency,
      values.times,
      values.days_of_week,
      values.start_date,
      values.end_date,
      values.by_doctor,
      values.color,
      values.icon,
      values.reminder_enabled,
      nowIso(),
      existing.id,
      userId,
    );

    // Remove today's/future logs that no longer match the updated schedule
    // (time slots, days of week, course start or end date).
    const updatedRow = get('SELECT * FROM intakes WHERE id = ?', existing.id);
    const updated = serializeIntake(updatedRow);
    const timesChanged = JSON.stringify(existing.times) !== JSON.stringify(updated.times);
    const scheduleChanged =
      timesChanged ||
      JSON.stringify(existing.daysOfWeek) !== JSON.stringify(updated.daysOfWeek) ||
      existing.startDate !== updated.startDate ||
      existing.endDate !== updated.endDate;
    if (scheduleChanged) {
      const upcomingLogs = all(
        'SELECT id, date, slot_time FROM intake_logs WHERE intake_id = ? AND user_id = ? AND date >= ?',
        existing.id,
        userId,
        today,
      );
      for (const log of upcomingLogs) {
        if (!getScheduledSlots(updated, log.date).includes(log.slot_time)) {
          run('DELETE FROM intake_logs WHERE id = ? AND user_id = ?', log.id, userId);
        }
      }
    }

    track(userId, 'intake_updated', {
      intakeId: existing.id,
      type: values.type,
      timesChanged,
      scheduleChanged,
    });
    res.json(buildIntakeDetail(userId, updatedRow, req.settingsRow));
  }),
);

router.delete(
  '/:id',
  ah(async (req, res) => {
    const row = getOwnedIntake(req.user.id, req.params.id);
    if (!row) throw new HttpError(404, 'Приём не найден');
    track(req.user.id, 'intake_deleted', { intakeId: row.id, type: row.type });
    run('DELETE FROM intakes WHERE id = ? AND user_id = ?', row.id, req.user.id);
    res.json({ ok: true });
  }),
);

/** Mark a scheduled dose as taken (today or backdated). */
router.post(
  '/:id/marks',
  ah(async (req, res) => {
    const userId = req.user.id;
    const row = getOwnedIntake(userId, req.params.id);
    if (!row) throw new HttpError(404, 'Приём не найден');
    const intake = serializeIntake(row);
    const { date, slotTime } = req.body || {};
    if (!isValidDate(date)) throw new HttpError(400, 'Укажите корректную дату отметки');
    if (!isValidTime(slotTime)) throw new HttpError(400, 'Укажите корректное время приёма');

    const zoned = getZonedNow(req.settingsRow.timezone);
    const today = zoned.date;
    if (date > today) {
      throw new HttpError(400, 'Нельзя отметить приём будущей датой');
    }
    if (date === today && timeToMinutes(slotTime) > zoned.minutes) {
      throw new HttpError(400, 'Время этого приёма ещё не наступило');
    }
    const scheduled = getScheduledSlots(intake, date);
    if (!scheduled.includes(slotTime)) {
      throw new HttpError(400, 'В этот день и время приём не запланирован');
    }

    const existing = get(
      'SELECT * FROM intake_logs WHERE intake_id = ? AND date = ? AND slot_time = ?',
      intake.id,
      date,
      slotTime,
    );
    if (existing) {
      return res.json({ log: serializeLog(existing), created: false });
    }

    const backfilled = date < today ? 1 : 0;
    const takenAt = nowIso();
    const result = run(
      `INSERT INTO intake_logs (intake_id, user_id, date, slot_time, status, taken_at, backfilled)
       VALUES (?, ?, ?, ?, 'taken', ?, ?)`,
      intake.id,
      userId,
      date,
      slotTime,
      takenAt,
      backfilled,
    );
    const logRow = get('SELECT * FROM intake_logs WHERE id = ?', Number(result.lastInsertRowid));
    track(userId, 'intake_taken', {
      intakeId: intake.id,
      intakeName: intake.name,
      type: intake.type,
      date,
      slotTime,
      backfilled: !!backfilled,
      restored: !!backfilled,
    });
    res.status(201).json({ log: serializeLog(logRow), created: true });
  }),
);

export default router;
