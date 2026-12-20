import { all, get } from '../db.js';
import {
  addDays,
  diffDays,
  formatRuDate,
  getZonedNow,
  isValidTimezone,
  pluralRu,
  timeToMinutes,
} from '../utils.js';
import { serializeIntake } from '../serializers.js';
import { getScheduledSlots } from './intakeService.js';
import { createNotification } from './notifications.js';
import { buildPushPayload, sendPushToUser } from './push.js';
import { track } from './analytics.js';

function isQuietNow(settingsRow, minutes) {
  if (!settingsRow.quiet_start || !settingsRow.quiet_end) return false;
  const start = timeToMinutes(settingsRow.quiet_start);
  const end = timeToMinutes(settingsRow.quiet_end);
  if (start === end) return false;
  if (start < end) return minutes >= start && minutes < end;
  // Quiet window crosses midnight, e.g. 23:00 -> 07:00
  return minutes >= start || minutes < end;
}

function shortName(intake) {
  return intake.name.length > 48 ? `${intake.name.slice(0, 45)}…` : intake.name;
}

async function notifyAndPush(notification) {
  if (!notification) return;
  try {
    await sendPushToUser(notification.userId, buildPushPayload(notification));
  } catch (err) {
    console.warn('[scheduler] push error:', err.message);
  }
}

/**
 * One scheduler pass: due reminders, repeat notifications for missed doses, course ending events.
 * Runs every 20 seconds in production and is safe to call multiple times (dedup keys protect repeats).
 */
export async function runSchedulerTick(now = new Date()) {
  const stats = { reminders: 0, missed: 0, courseEnding: 0, courseEnded: 0, pushesSent: 0 };

  const users = all(
    `SELECT u.id AS user_id, u.name, u.is_blocked, s.*
     FROM users u
     JOIN user_settings s ON s.user_id = u.id
     WHERE u.is_blocked = 0`,
  );

  for (const settingsRow of users) {
    const userId = settingsRow.user_id;
    const timezone = isValidTimezone(settingsRow.timezone) ? settingsRow.timezone : 'Europe/Moscow';
    const zoned = getZonedNow(timezone, now);
    const today = zoned.date;
    const minutes = zoned.minutes;

    if (isQuietNow(settingsRow, minutes)) continue;

    const intakes = all('SELECT * FROM intakes WHERE user_id = ?', userId).map(serializeIntake);
    if (!intakes.length) continue;

    const logsToday = all(
      'SELECT intake_id, slot_time FROM intake_logs WHERE user_id = ? AND date = ?',
      userId,
      today,
    );
    const takenKeys = new Set(logsToday.map((l) => `${l.intake_id}|${l.slot_time}`));
    const delay = Math.max(5, Number(settingsRow.repeat_delay_min) || 45);
    const defaultReminderMinutes = timeToMinutes(settingsRow.default_reminder_time || '09:00');

    for (const intake of intakes) {
      const slots = getScheduledSlots(intake, today);

      for (const slotTime of slots) {
        if (takenKeys.has(`${intake.id}|${slotTime}`)) continue;
        const slotMinutes = timeToMinutes(slotTime);

        // 1. Scheduled reminder (only inside [slot, slot + delay), so it never
        // overlaps with the missed-dose repeat below).
        if (
          intake.reminderEnabled &&
          minutes >= slotMinutes &&
          minutes < slotMinutes + delay
        ) {
          const dedupKey = `reminder:${intake.id}:${today}:${slotTime}`;
          const title = `Пора принять: ${shortName(intake)}`;
          const body = intake.byDoctor || intake.type === 'medicine'
            ? `Напоминаем о вашем режиме: ${intake.dose}, ${slotTime}. Приложение не рекомендует дозу — только напоминает.`
            : `${intake.dose} · ${slotTime}. 15 минут — и день засчитан.`;
          const notification = createNotification({
            userId,
            type: 'reminder',
            title,
            body,
            link: `/intakes/${intake.id}`,
            dedupKey,
          });
          if (notification) {
            stats.reminders += 1;
            await notifyAndPush(notification);
            stats.pushesSent += 1;
          }
        }

        // 2. Repeat notification about a missed dose (disabled together with the intake reminders)
        if (intake.reminderEnabled && settingsRow.repeat_missed && minutes >= slotMinutes + delay) {
          const dedupKey = `missed:${intake.id}:${today}:${slotTime}`;
          const notification = createNotification({
            userId,
            type: 'missed',
            title: 'Приём не отмечен',
            body: `«${shortName(intake)}» (${slotTime}) ждёт отметки. Можно отметить задним числом — серия приёма не прервётся.`,
            link: `/intakes/${intake.id}`,
            dedupKey,
          });
          if (notification) {
            stats.missed += 1;
            track(
              userId,
              'intake_missed',
              {
                intakeId: intake.id,
                intakeName: intake.name,
                type: intake.type,
                date: today,
                slotTime,
              },
              now.toISOString(),
            );
            await notifyAndPush(notification);
            stats.pushesSent += 1;
          }
        }
      }

      // 3. Course ending / ended events (once per course, delivered after the default reminder time)
      if (intake.endDate && minutes >= defaultReminderMinutes) {
        const daysLeft = diffDays(intake.endDate, today);
        if (daysLeft >= 1 && daysLeft <= 3) {
          const dedupKey = `course_ending:${intake.id}:${intake.endDate}`;
          const notification = createNotification({
            userId,
            type: 'course_ending',
            title: 'Курс подходит к концу',
            body: `«${shortName(intake)}» — осталось ${daysLeft} ${pluralRu(daysLeft, 'день', 'дня', 'дней')} курса (до ${formatRuDate(intake.endDate)}).`,
            link: `/intakes/${intake.id}`,
            dedupKey,
          });
          if (notification) {
            stats.courseEnding += 1;
            await notifyAndPush(notification);
            stats.pushesSent += 1;
          }
        } else if (daysLeft === 0) {
          const dedupKey = `course_ended:${intake.id}:${intake.endDate}`;
          const notification = createNotification({
            userId,
            type: 'course_ended',
            title: 'Курс завершён',
            body: `Курс «${shortName(intake)}» завершён. Если нужно продолжить, измените даты курса в карточке приёма.`,
            link: `/intakes/${intake.id}`,
            dedupKey,
          });
          if (notification) {
            stats.courseEnded += 1;
            await notifyAndPush(notification);
            stats.pushesSent += 1;
          }
        }
      }
    }
  }

  return stats;
}

let timer = null;
let running = false;

export function startScheduler(intervalMs = 20000) {
  if (timer) return timer;
  const safeTick = async () => {
    if (running) return;
    running = true;
    try {
      const stats = await runSchedulerTick();
      if (stats.reminders || stats.missed || stats.courseEnding || stats.courseEnded) {
        console.log(
          `[scheduler] reminders=${stats.reminders} missed=${stats.missed} courseEnding=${stats.courseEnding} courseEnded=${stats.courseEnded}`,
        );
      }
    } catch (err) {
      console.error('[scheduler] tick failed:', err);
    } finally {
      running = false;
    }
  };
  timer = setInterval(safeTick, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  setTimeout(safeTick, 4000);
  return timer;
}

export function stopScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}

export { addDays, get };
