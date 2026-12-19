import { all, get } from '../db.js';
import {
  addDays,
  diffDays,
  getZonedNow,
  parseJson,
  timeToMinutes,
  weekdayISO,
} from '../utils.js';
import { serializeIntake, serializeLog } from '../serializers.js';

const MIN_SLOT = '00:00';

/** All dose slots of an intake that fall on a given calendar date (sorted by time). */
export function getScheduledSlots(intake, date) {
  if (date < intake.startDate) return [];
  if (intake.endDate && date > intake.endDate) return [];
  if (!intake.daysOfWeek.includes(weekdayISO(date))) return [];
  return [...intake.times].sort();
}

export function logKey(intakeId, date, slotTime) {
  return `${intakeId}|${date}|${slotTime}`;
}

export function buildLogMap(logRows) {
  const map = new Map();
  for (const row of logRows) map.set(logKey(row.intake_id, row.date, row.slot_time), row);
  return map;
}

export function loadUserIntakes(userId) {
  return all('SELECT * FROM intakes WHERE user_id = ? ORDER BY created_at ASC, id ASC', userId).map(
    serializeIntake,
  );
}

export function loadUserLogs(userId) {
  return all(
    'SELECT * FROM intake_logs WHERE user_id = ? ORDER BY date ASC, slot_time ASC',
    userId,
  );
}

/**
 * Status of one scheduled slot.
 * - taken: there is a log;
 * - missed: the date is in the past, or today and repeatDelayMin has elapsed since the slot;
 * - upcoming: still ahead (or within the grace window).
 */
export function slotStatus({ date, slotTime, today, nowMinutes, repeatDelayMin, hasLog }) {
  if (hasLog) return { status: 'taken', due: false };
  if (date > today) return { status: 'upcoming', due: false };
  if (date < today) return { status: 'missed', due: false };
  const slotMinutes = timeToMinutes(slotTime);
  const graceEnd = slotMinutes + Math.max(5, repeatDelayMin || 45);
  if (nowMinutes >= graceEnd) return { status: 'missed', due: false };
  return { status: 'upcoming', due: nowMinutes >= slotMinutes };
}

export function summarizeIntakeOnDate(intake, date, logsMap, today, nowMinutes, repeatDelayMin) {
  const slots = getScheduledSlots(intake, date);
  const summary = {
    scheduled: slots.length > 0,
    date,
    total: slots.length,
    taken: 0,
    missed: 0,
    upcoming: 0,
    due: 0,
    status: 'not_scheduled',
  };
  if (!slots.length) return summary;

  for (const slotTime of slots) {
    const log = logsMap.get(logKey(intake.id, date, slotTime));
    const info = slotStatus({
      date,
      slotTime,
      today,
      nowMinutes,
      repeatDelayMin,
      hasLog: !!log,
    });
    if (info.status === 'taken') summary.taken += 1;
    else if (info.status === 'missed') summary.missed += 1;
    else {
      summary.upcoming += 1;
      if (info.due) summary.due += 1;
    }
  }

  if (summary.taken === summary.total) summary.status = 'taken';
  else if (summary.taken > 0) summary.status = 'partial';
  else if (summary.missed === summary.total) summary.status = 'missed';
  else summary.status = summary.upcoming > 0 && summary.missed === 0 ? 'upcoming' : 'upcoming';
  return summary;
}

/** Streak of a single intake (neutral days without the intake do not break the series). */
export function calcIntakeStreak(intake, today, logSet) {
  let streak = 0;
  for (let i = 0; i <= 366; i += 1) {
    const date = addDays(today, -i);
    const slots = getScheduledSlots(intake, date);
    if (!slots.length) continue;
    const complete = slots.every((slot) => logSet.has(logKey(intake.id, date, slot)));
    if (complete) {
      streak += 1;
    } else if (i === 0) {
      // Today is still in progress — it should not reset a streak earned yesterday.
      continue;
    } else {
      break;
    }
  }
  return streak;
}

/** Overall streak: consecutive days with every scheduled dose taken. */
export function calcOverallStreak(intakes, today, logSet) {
  let streak = 0;
  for (let i = 0; i <= 366; i += 1) {
    const date = addDays(today, -i);
    const scheduled = [];
    for (const intake of intakes) {
      for (const slotTime of getScheduledSlots(intake, date)) {
        scheduled.push({ intakeId: intake.id, slotTime });
      }
    }
    if (!scheduled.length) continue;
    const complete = scheduled.every((s) => logSet.has(logKey(s.intakeId, date, s.slotTime)));
    if (complete) {
      streak += 1;
    } else if (i === 0) {
      continue;
    } else {
      break;
    }
  }
  return streak;
}

function minimalIntake(intake) {
  return {
    id: intake.id,
    name: intake.name,
    type: intake.type,
    dose: intake.dose,
    color: intake.color,
    icon: intake.icon,
    byDoctor: intake.byDoctor,
    reminderEnabled: intake.reminderEnabled,
    frequency: intake.frequency,
  };
}

function buildItemsForDate(intakes, date, today, nowMinutes, logsByKey, repeatDelayMin) {
  const items = [];
  for (const intake of intakes) {
    for (const slotTime of getScheduledSlots(intake, date)) {
      const log = logsByKey.get(logKey(intake.id, date, slotTime));
      const info = slotStatus({
        date,
        slotTime,
        today,
        nowMinutes,
        repeatDelayMin,
        hasLog: !!log,
      });
      items.push({
        key: `${intake.id}|${date}|${slotTime}`,
        intake: minimalIntake(intake),
        date,
        slotTime,
        status: info.status,
        due: info.due,
        logId: log ? log.id : null,
        takenAt: log ? log.taken_at : null,
        backfilled: log ? !!log.backfilled : false,
      });
    }
  }
  items.sort((a, b) => {
    if (a.slotTime !== b.slotTime) return a.slotTime.localeCompare(b.slotTime);
    return a.intake.id - b.intake.id;
  });
  return items;
}

function buildUpcoming(intakes, today, nowMinutes, logsByKey, repeatDelayMin, limit = 3) {
  const upcoming = [];
  for (let offset = 0; offset <= 7 && upcoming.length < limit; offset += 1) {
    const date = addDays(today, offset);
    const dayItems = buildItemsForDate(intakes, date, today, nowMinutes, logsByKey, repeatDelayMin);
    for (const item of dayItems) {
      if (upcoming.length >= limit) break;
      if (item.status !== 'upcoming') continue;
      if (offset === 0 && !item.due && timeToMinutes(item.slotTime) < nowMinutes) continue;
      upcoming.push({
        key: item.key,
        date,
        slotTime: item.slotTime,
        due: item.due,
        intake: item.intake,
      });
    }
  }
  return upcoming;
}

/** Full data for the "Today" screen for any date (today / past / future). */
export function buildDayData(userId, date, settingsRow) {
  const tz = settingsRow.timezone;
  const zoned = getZonedNow(tz);
  const today = zoned.date;
  const nowMinutes = zoned.minutes;
  const repeatDelayMin = settingsRow.repeat_delay_min || 45;

  const intakes = loadUserIntakes(userId);
  const logRows = loadUserLogs(userId);
  const logsByKey = buildLogMap(logRows);
  const logSet = new Set(logRows.map((r) => logKey(r.intake_id, r.date, r.slot_time)));

  const items = buildItemsForDate(intakes, date, today, nowMinutes, logsByKey, repeatDelayMin);
  const taken = items.filter((i) => i.status === 'taken').length;
  const total = items.length;
  const progress = {
    total,
    taken,
    percent: total > 0 ? Math.round((taken / total) * 100) : 0,
  };
  const streak = calcOverallStreak(intakes, today, logSet);
  const upcoming = buildUpcoming(intakes, today, nowMinutes, logsByKey, repeatDelayMin, 3);

  return {
    date,
    today,
    nowTime: zoned.time,
    isToday: date === today,
    isPast: date < today,
    isFuture: date > today,
    progress,
    streak,
    items,
    upcoming,
  };
}

/** Detailed view of one intake: card, today's summary, per-record streak and 30-day history. */
export function buildIntakeDetail(userId, intakeRow, settingsRow) {
  const tz = settingsRow.timezone;
  const zoned = getZonedNow(tz);
  const today = zoned.date;
  const nowMinutes = zoned.minutes;
  const repeatDelayMin = settingsRow.repeat_delay_min || 45;

  const intake = serializeIntake(intakeRow);
  const logRows = all(
    'SELECT * FROM intake_logs WHERE intake_id = ? AND user_id = ? ORDER BY date ASC, slot_time ASC',
    intake.id,
    userId,
  );
  const logsByKey = buildLogMap(logRows);
  const logSet = new Set(logRows.map((r) => logKey(r.intake_id, r.date, r.slot_time)));
  const todaySummary = summarizeIntakeOnDate(
    intake,
    today,
    logsByKey,
    today,
    nowMinutes,
    repeatDelayMin,
  );
  const streak = calcIntakeStreak(intake, today, logSet);

  const history = [];
  const from = addDays(today, -29);
  for (let i = 0; i < 30; i += 1) {
    const date = addDays(from, i);
    const slots = getScheduledSlots(intake, date).map((slotTime) => {
      const log = logsByKey.get(logKey(intake.id, date, slotTime));
      const info = slotStatus({
        date,
        slotTime,
        today,
        nowMinutes,
        repeatDelayMin,
        hasLog: !!log,
      });
      return {
        slotTime,
        status: info.status,
        due: info.due,
        log: serializeLog(log),
      };
    });
    let dayStatus = 'none';
    if (slots.length) {
      const takenCount = slots.filter((s) => s.status === 'taken').length;
      if (takenCount === slots.length) dayStatus = 'complete';
      else if (takenCount > 0) dayStatus = 'partial';
      else if (slots.every((s) => s.status === 'missed')) dayStatus = 'missed';
      else dayStatus = 'upcoming';
    }
    history.push({
      date,
      weekday: weekdayISO(date),
      scheduled: slots.length > 0,
      status: dayStatus,
      slots,
    });
  }

  let courseInfo = null;
  if (intake.endDate) {
    const totalDays = Math.max(1, diffDays(intake.endDate, intake.startDate) + 1);
    const elapsed = Math.min(totalDays, Math.max(0, diffDays(today, intake.startDate) + 1));
    const daysLeft = diffDays(intake.endDate, today);
    courseInfo = { totalDays, elapsed, daysLeft, percent: Math.round((elapsed / totalDays) * 100) };
  }

  return {
    intake,
    today: todaySummary,
    streak,
    history,
    course: courseInfo,
    generatedFor: { date: today, time: zoned.time },
  };
}

/** Loads an intake row owned by the user, or returns null. */
export function getOwnedIntake(userId, intakeId) {
  const id = Number(intakeId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return get('SELECT * FROM intakes WHERE id = ? AND user_id = ?', id, userId) || null;
}

export { MIN_SLOT, parseJson };
