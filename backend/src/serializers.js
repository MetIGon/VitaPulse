import { get, run } from './db.js';
import { nowIso, parseJson } from './utils.js';

export function serializeUser(row) {
  return {
    id: row.id,
    contact: row.contact,
    contactType: row.contact_type,
    role: row.role,
    name: row.name || '',
    gender: row.gender || 'unspecified',
    age: row.age ?? null,
    avatar: row.avatar || null,
    goals: parseJson(row.goals, []),
    onboarded: !!row.onboarded,
    isBlocked: !!row.is_blocked,
    createdAt: row.created_at,
  };
}

export function serializeSettings(row) {
  return {
    defaultReminderTime: row.default_reminder_time,
    repeatMissed: !!row.repeat_missed,
    repeatDelayMin: row.repeat_delay_min,
    quietStart: row.quiet_start ?? null,
    quietEnd: row.quiet_end ?? null,
    theme: row.theme,
    language: row.language,
    timezone: row.timezone,
  };
}

export function getSettingsRow(userId) {
  let row = get('SELECT * FROM user_settings WHERE user_id = ?', userId);
  if (!row) {
    const now = nowIso();
    run(
      `INSERT INTO user_settings
        (user_id, default_reminder_time, repeat_missed, repeat_delay_min, quiet_start, quiet_end, theme, language, timezone, updated_at)
       VALUES (?, '09:00', 1, 45, '23:00', '07:00', 'light', 'ru', 'Europe/Moscow', ?)`,
      userId,
      now,
    );
    row = get('SELECT * FROM user_settings WHERE user_id = ?', userId);
  }
  return row;
}

export function createDefaultSettings(userId, timezone = 'Europe/Moscow') {
  run(
    `INSERT OR IGNORE INTO user_settings
      (user_id, default_reminder_time, repeat_missed, repeat_delay_min, quiet_start, quiet_end, theme, language, timezone, updated_at)
     VALUES (?, '09:00', 1, 45, '23:00', '07:00', 'light', 'ru', ?, ?)`,
    userId,
    timezone,
    nowIso(),
  );
}

export function serializeIntake(row) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    type: row.type,
    dose: row.dose,
    frequency: row.frequency,
    times: parseJson(row.times, []),
    daysOfWeek: parseJson(row.days_of_week, []),
    startDate: row.start_date,
    endDate: row.end_date || null,
    byDoctor: !!row.by_doctor,
    color: row.color,
    icon: row.icon,
    reminderEnabled: !!row.reminder_enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeLog(row) {
  if (!row) return null;
  return {
    id: row.id,
    intakeId: row.intake_id,
    date: row.date,
    slotTime: row.slot_time,
    status: row.status,
    takenAt: row.taken_at,
    backfilled: !!row.backfilled,
  };
}

export function serializeAnalysis(row) {
  return {
    id: row.id,
    title: row.title,
    analysisDate: row.analysis_date,
    comment: row.comment || '',
    originalName: row.original_name,
    mime: row.mime,
    size: row.size,
    createdAt: row.created_at,
    fileUrl: `/api/analyses/${row.id}/file`,
  };
}

export function serializeNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link || null,
    isRead: !!row.is_read,
    createdAt: row.created_at,
  };
}

export const GENDER_LABELS = {
  female: 'Женский',
  male: 'Мужской',
  unspecified: 'Не указан',
};

export const GOAL_LABELS = {
  energy: 'Энергия и тонус',
  immunity: 'Иммунитет',
  sleep: 'Сон и восстановление',
  skin: 'Кожа и волосы',
  bones: 'Кости и мышцы',
  heart: 'Сердце и сосуды',
};

export const TYPE_LABELS = {
  vitamin: 'Витамин',
  mineral: 'Минерал',
  supplement: 'Добавка',
  medicine: 'Лекарство',
};
