import { Router } from 'express';
import { get, run } from '../db.js';
import { HttpError, ah, nowIso, parseJson } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';
import { getSettingsRow, serializeSettings, serializeUser } from '../serializers.js';
import { track } from '../services/analytics.js';
import { createNotification } from '../services/notifications.js';
import { dispatchPush } from '../services/push.js';
import { generateReport, normalizeAnswers } from '../services/report.js';

const router = Router();
router.use(requireAuth);

function serializedLatest(userId) {
  const row = get(
    'SELECT * FROM survey_results WHERE user_id = ? ORDER BY completed_at DESC, id DESC LIMIT 1',
    userId,
  );
  if (!row) return null;
  return {
    id: row.id,
    answers: parseJson(row.answers, {}),
    report: parseJson(row.report, {}),
    completedAt: row.completed_at,
  };
}

router.get(
  '/',
  ah(async (req, res) => {
    res.json({ latest: serializedLatest(req.user.id) });
  }),
);

router.post(
  '/',
  ah(async (req, res) => {
    const userId = req.user.id;
    const answers = normalizeAnswers(req.body || {});

    if (!answers.goals.length) throw new HttpError(400, 'Выберите хотя бы одну цель');
    if (answers.age === null) throw new HttpError(400, 'Укажите возраст от 1 до 120 лет');
    if (!answers.lifestyle) throw new HttpError(400, 'Выберите образ жизни');
    if (!answers.restrictions.length) {
      throw new HttpError(400, 'Отметьте ограничения или выберите «Нет ограничений»');
    }
    if (!answers.currentIntakes.length) {
      throw new HttpError(400, 'Отметьте текущие приёмы или выберите «Сейчас ничего не принимаю»');
    }

    // Keep the profile in sync with the answers (the report uses profile data).
    const currentRow = get('SELECT * FROM users WHERE id = ?', userId);
    const currentGoals = parseJson(currentRow.goals, []);
    const nextGoals = currentGoals.length ? currentGoals : answers.goals;
    run(
      'UPDATE users SET age = ?, gender = ?, goals = ? WHERE id = ?',
      answers.age,
      answers.gender,
      JSON.stringify(nextGoals),
      userId,
    );

    const freshUser = get('SELECT * FROM users WHERE id = ?', userId);
    const profile = serializeUser(freshUser);
    const completedAt = nowIso();
    const report = generateReport(answers, profile, completedAt);

    const result = run(
      'INSERT INTO survey_results (user_id, answers, report, completed_at) VALUES (?, ?, ?, ?)',
      userId,
      JSON.stringify(answers),
      JSON.stringify(report),
      completedAt,
    );

    track(userId, 'survey_completed', {
      surveyId: Number(result.lastInsertRowid),
      goals: answers.goals,
      focusCount: report.focus.length,
    });

    const notification = createNotification({
      userId,
      type: 'survey_ready',
      title: 'Отчёт готов',
      body: 'Ваш базовый отчёт по ответам готов. Это подсказка по темам, а не назначение — обсудите её с врачом.',
      link: '/survey',
      createdAt: completedAt,
    });
    dispatchPush(notification);

    res.status(201).json({
      latest: {
        id: Number(result.lastInsertRowid),
        answers,
        report,
        completedAt,
      },
      user: serializeUser(freshUser),
      settings: serializeSettings(getSettingsRow(userId)),
    });
  }),
);

export default router;
