import { run } from '../db.js';
import { nowIso } from '../utils.js';

/**
 * Server-side product analytics. Events are stored in SQLite and used by the admin funnel/retention.
 * Main events: register, login, intake_added, intake_taken, intake_missed, survey_completed, pdf_uploaded.
 */
export function track(userId, eventName, properties = {}, createdAt = null) {
  try {
    run(
      'INSERT INTO analytics_events (user_id, event_name, properties, created_at) VALUES (?, ?, ?, ?)',
      userId ?? null,
      eventName,
      JSON.stringify(properties ?? {}),
      createdAt || nowIso(),
    );
  } catch (err) {
    // Analytics must never break the main user flow.
    console.error('[analytics] failed to track event', eventName, err.message);
  }
}

export const EVENT_LABELS = {
  register: 'Регистрация',
  login: 'Вход',
  logout: 'Выход',
  intake_added: 'Добавление приёма',
  intake_updated: 'Изменение приёма',
  intake_deleted: 'Удаление приёма',
  intake_taken: 'Отметка приёма',
  intake_missed: 'Пропуск приёма',
  mark_removed: 'Снятие отметки',
  survey_completed: 'Пройден опрос',
  pdf_uploaded: 'Загрузка PDF',
  pdf_deleted: 'Удаление PDF',
  push_subscribed: 'Подписка на push',
  push_unsubscribed: 'Отписка от push',
  note_added: 'Заметка о самочувствии',
  profile_updated: 'Обновление профиля',
  password_changed: 'Смена пароля',
  settings_updated: 'Обновление настроек',
  admin_user_created: 'Админ создал пользователя',
  admin_user_updated: 'Админ изменил пользователя',
  admin_catalog_changed: 'Изменение справочника',
};
