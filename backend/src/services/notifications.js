import { all, get, run } from '../db.js';
import { nowIso } from '../utils.js';
import { serializeNotification } from '../serializers.js';

/**
 * Creates an in-app notification. If dedupKey is provided, a second notification with the same
 * (userId, dedupKey) pair is silently ignored. Returns the created notification or null.
 */
export function createNotification({
  userId,
  type,
  title,
  body,
  link = null,
  dedupKey = null,
  createdAt = null,
}) {
  const ts = createdAt || nowIso();
  const result = run(
    `INSERT OR IGNORE INTO notifications (user_id, type, title, body, link, dedup_key, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    userId,
    type,
    title,
    body,
    link,
    dedupKey,
    ts,
  );
  if (!result.changes) return null;
  const row = get('SELECT * FROM notifications WHERE id = ?', Number(result.lastInsertRowid));
  return { ...serializeNotification(row), userId: row.user_id, dedupKey: row.dedup_key };
}

export function listNotifications(userId, limit = 40) {
  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const items = all(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?',
    userId,
    safeLimit,
  ).map(serializeNotification);
  const unread = get(
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0',
    userId,
  ).count;
  return { items, unread };
}

export function unreadCount(userId) {
  return get(
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0',
    userId,
  ).count;
}

export function markNotificationRead(userId, id) {
  run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', id, userId);
  return unreadCount(userId);
}

export function markAllNotificationsRead(userId) {
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', userId);
  return 0;
}
