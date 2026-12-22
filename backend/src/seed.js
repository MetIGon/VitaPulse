import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import PDFDocument from 'pdfkit';
import { BACKEND_ROOT, UPLOADS_DIR, get, run, transaction } from './db.js';
import {
  addDays,
  formatLocalDate,
  formatRuDate,
  getZonedNow,
  normalizeContact,
  pluralRu,
  timeToMinutes,
  weekdayISO,
} from './utils.js';
import { track } from './services/analytics.js';
import { generateReport, normalizeAnswers } from './services/report.js';

const FONT_PATH = path.join(BACKEND_ROOT, 'assets', 'DejaVuSans.ttf');
const DAYS_ALL = [1, 2, 3, 4, 5, 6, 7];
const DEMO_PASSWORD = 'Demo1234!';
const ADMIN_PASSWORD = 'Admin123!';
const DEFAULT_ADMIN_CONTACT = 'admin@vitapulse.app';

function localIso(dateStr, timeStr = '10:00', plusMinutes = 0) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm + plusMinutes, 0, 0).toISOString();
}

function mulberry32(seed) {
  let a = seed;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------ Demo PDF ------------------------------ */

function generatePdfBuffer({ title, analysisDate, patientName }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      info: { Title: title, Author: 'VitaPulse', Subject: 'Демонстрационный PDF-анализ' },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('DejaVu', FONT_PATH);
    doc.font('DejaVu');

    const W = 595.28;
    const H = 841.89;

    // Forest header
    doc.rect(0, 0, W, 136).fill('#1F6F5C');
    doc.fillColor('#FFFFFF').fontSize(26).text('VitaPulse', 56, 42);
    doc.fillColor('#C7DAD2').fontSize(10.5).text('ЛИЧНЫЙ ТРЕКЕР ПРИЁМА · МОИ АНАЛИЗЫ', 56, 80);

    // Demo badge
    doc.roundedRect(W - 148, 44, 92, 28, 14).fill('#FFB020');
    doc.fillColor('#14201C').fontSize(10.5).text('ДЕМО-ФАЙЛ', W - 148, 52, { width: 92, align: 'center' });

    // Title
    doc.fillColor('#14201C').fontSize(24).text(title, 56, 182, { width: W - 112 });
    doc.fillColor('#1F6F5C').fontSize(12).text('Демонстрационный документ для проверки хранилища PDF', 56, 218, {
      width: W - 112,
    });

    // Meta block
    const metaY = 264;
    doc.roundedRect(56, metaY, W - 112, 98, 14).fill('#F6F9F8');
    doc.fillColor('#5C7068').fontSize(10).text('ДАТА АНАЛИЗА', 76, metaY + 18);
    doc.fillColor('#14201C').fontSize(13).text(formatRuDate(analysisDate), 76, metaY + 36);
    doc.fillColor('#5C7068').fontSize(10).text('ПАЦИЕНТ', 250, metaY + 18);
    doc.fillColor('#14201C').fontSize(13).text(patientName, 250, metaY + 36, { width: 130 });
    doc.fillColor('#5C7068').fontSize(10).text('СТАТУС', 410, metaY + 18);
    doc.fillColor('#1F6F5C').fontSize(13).text('Оригинал PDF', 410, metaY + 36);

    // Notice
    doc.fillColor('#14201C').fontSize(13).text('Что это за файл', 56, 400);
    doc
      .fillColor('#3F514B')
      .fontSize(11.5)
      .text(
        'Это заглушка для демонстрации раздела «Мои анализы». В файле нет реальных медицинских показателей, результатов исследований или заключений.',
        56,
        426,
        { width: W - 112, lineGap: 5 },
      );
    doc.text(
      'VitaPulse не выполняет распознавание текста (OCR) и не интерпретирует содержимое анализов. Вы загружаете оригинал PDF, просматриваете его во встроенном просмотрщике и храните в своём профиле.',
      56,
      494,
      { width: W - 112, lineGap: 5 },
    );

    // Placeholder table
    const tableY = 576;
    doc.roundedRect(56, tableY, W - 112, 34, 10).fill('#EAF4F1');
    doc.fillColor('#1F6F5C').fontSize(10).text('РАЗДЕЛ', 76, tableY + 12);
    doc.text('СОДЕРЖИМОЕ', 250, tableY + 12);
    const rows = [
      ['Показатели', 'Не приводятся — это демонстрационный файл'],
      ['Референсные значения', 'Не приводятся'],
      ['Рекомендации', 'Отсутствуют: приложение не даёт назначений'],
    ];
    rows.forEach((row, i) => {
      const y = tableY + 48 + i * 34;
      doc.fillColor('#5C7068').fontSize(10.5).text(row[0], 76, y);
      doc.fillColor('#14201C').fontSize(10.5).text(row[1], 250, y, { width: 270 });
      doc.moveTo(56, y + 22).lineTo(W - 56, y + 22).lineWidth(0.6).strokeColor('#C7DAD2').stroke();
    });

    // Footer
    doc
      .fillColor('#7A8F87')
      .fontSize(9)
      .text('Сгенерировано для демонстрации VitaPulse · Не является медицинским документом', 56, H - 64, {
        width: W - 112,
        align: 'center',
      });

    doc.end();
  });
}

/* ------------------------------ Seed helpers ------------------------------ */

function createUser({ contact, contactType, passwordHash, role, name, gender, age, goals, onboarded, createdAt, timezone }) {
  const result = run(
    `INSERT INTO users (contact, contact_type, password_hash, role, name, gender, age, goals, onboarded, is_blocked, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    contact,
    contactType,
    passwordHash,
    role,
    name,
    gender,
    age,
    JSON.stringify(goals),
    onboarded ? 1 : 0,
    createdAt,
  );
  const id = Number(result.lastInsertRowid);
  run(
    `INSERT INTO user_settings (user_id, default_reminder_time, repeat_missed, repeat_delay_min, quiet_start, quiet_end, theme, language, timezone, updated_at)
     VALUES (?, '09:00', 1, 45, '23:00', '07:00', 'light', 'ru', ?, ?)`,
    id,
    timezone,
    createdAt,
  );
  return id;
}

function createIntake(userId, createdAt, def) {
  const result = run(
    `INSERT INTO intakes (user_id, name, type, dose, frequency, times, days_of_week, start_date, end_date, by_doctor, color, icon, reminder_enabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    userId,
    def.name,
    def.type,
    def.dose,
    def.times.length,
    JSON.stringify(def.times),
    JSON.stringify(def.daysOfWeek || DAYS_ALL),
    def.startDate,
    def.endDate || null,
    def.byDoctor ? 1 : 0,
    def.color,
    def.icon,
    def.reminderEnabled === false ? 0 : 1,
    createdAt,
    createdAt,
  );
  const id = Number(result.lastInsertRowid);
  track(userId, 'intake_added', { intakeId: id, type: def.type, seeded: true }, createdAt);
  return id;
}

function slotsForDef(def, date) {
  if (date < def.startDate) return [];
  if (def.endDate && date > def.endDate) return [];
  if (!(def.daysOfWeek || DAYS_ALL).includes(weekdayISO(date))) return [];
  return [...def.times].sort();
}

function createNote(userId, intakeId, date, text, createdAt) {
  run(
    'INSERT INTO notes (user_id, intake_id, date, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    userId,
    intakeId,
    date,
    text,
    createdAt,
    createdAt,
  );
}

function createNotificationRow(userId, { type, title, body, link = null, dedupKey = null, isRead = false, createdAt }) {
  run(
    `INSERT OR IGNORE INTO notifications (user_id, type, title, body, link, dedup_key, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    userId,
    type,
    title,
    body,
    link,
    dedupKey,
    isRead ? 1 : 0,
    createdAt,
  );
}

function createLog(userId, intakeId, def, date, slotTime, { backfilled, rand }) {
  const normalTakenAt =
    date === formatLocalDate(new Date())
      ? new Date().toISOString()
      : localIso(date, slotTime, Math.floor(rand() * 9));
  const takenAt = backfilled ? localIso(addDays(date, 1), '10:00', Math.floor(rand() * 90)) : normalTakenAt;
  run(
    `INSERT OR IGNORE INTO intake_logs (intake_id, user_id, date, slot_time, status, taken_at, backfilled)
     VALUES (?, ?, ?, ?, 'taken', ?, ?)`,
    intakeId,
    userId,
    date,
    slotTime,
    takenAt,
    backfilled ? 1 : 0,
  );
  track(
    userId,
    'intake_taken',
    {
      intakeId,
      intakeName: def.name,
      type: def.type,
      date,
      slotTime,
      backfilled: !!backfilled,
      restored: !!backfilled,
      seeded: true,
    },
    takenAt,
  );
}

function createMissedEvent(userId, intakeId, def, date, slotTime, rand) {
  track(
    userId,
    'intake_missed',
    {
      intakeId,
      intakeName: def.name,
      type: def.type,
      date,
      slotTime,
      seeded: true,
    },
    localIso(date, slotTime, 45 + Math.floor(rand() * 20)),
  );
}

/* ------------------------------ Main seed ------------------------------ */

function seedCatalog(today) {
  const categories = [
    ['Витамин D3', 'vitamin', 'Холекальциферол — жирорастворимый витамин, который часто обсуждают в контексте костей и иммунитета.'],
    ['Витамин C', 'vitamin', 'Аскорбиновая кислота — водорастворимый витамин, который участвует в работе иммунной системы и синтезе коллагена.'],
    ['Витамин B12', 'vitamin', 'Кобаламин — витамин группы B, который важен для нервной системы и кроветворения.'],
    ['Витамин E', 'vitamin', 'Токоферол — жирорастворимый антиоксидант, который иногда обсуждают в контексте кожи.'],
    ['Магний', 'mineral', 'Минерал, который участвует в работе мышц и нервной системы. Формы и дозы не подбираются приложением.'],
    ['Железо', 'mineral', 'Минерал, необходимый для переноса кислорода кровью. Приём и контроль показателей стоит обсуждать с врачом.'],
    ['Цинк', 'mineral', 'Минерал, который участвует в работе иммунной системы и обмене веществ.'],
    ['Кальций', 'mineral', 'Основной минерал костной ткани; часто обсуждается вместе с витамином D.'],
    ['Омега-3', 'supplement', 'Полиненасыщенные жирные кислоты, которые часто выбирают для поддержки сердца и сосудов.'],
    ['Пробиотик', 'supplement', 'Препараты с полезными бактериями для поддержки микрофлоры кишечника.'],
    ['Коллаген', 'supplement', 'Белковая добавка, которую часто обсуждают в контексте кожи, волос и суставов.'],
    ['Фолиевая кислота', 'supplement', 'Витамин B9, особенно значимый при планировании беременности — только по согласованию с врачом.'],
  ];
  for (const [name, type, description] of categories) {
    run(
      'INSERT INTO catalog_categories (name, type, description, created_at) VALUES (?, ?, ?, ?)',
      name,
      type,
      description,
      localIso(addDays(today, -55), '12:00'),
    );
  }
}

export async function seedDatabase() {
  const existing = get('SELECT COUNT(*) AS count FROM users');
  if (existing.count > 0) return false;

  // Demo accounts are seeded by default (useful for a public demo).
  // SEED_DEMO=false seeds only the catalog + one admin; users register themselves.
  const seedDemo = process.env.SEED_DEMO !== 'false';
  const demoPassword = process.env.DEMO_PASSWORD || DEMO_PASSWORD;
  const adminPassword = process.env.ADMIN_PASSWORD || ADMIN_PASSWORD;
  const adminContact = normalizeContact(process.env.ADMIN_CONTACT || DEFAULT_ADMIN_CONTACT);
  if (!adminContact) {
    throw new Error('ADMIN_CONTACT должен быть e-mail или телефоном, например admin@example.com');
  }

  const now = new Date();
  const today = formatLocalDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow';
  const rand = mulberry32(20261218);

  const hashAdmin = bcrypt.hashSync(adminPassword, 10);
  const hashDemo = seedDemo ? bcrypt.hashSync(demoPassword, 10) : '';

  // Prepare demo PDFs on disk before opening the DB transaction.
  const annaName = 'Анна Смирнова';
  const pdf1Date = addDays(today, -12);
  const pdf2Date = addDays(today, -25);
  let pdf1Stored = '';
  let pdf2Stored = '';
  let pdf1Buffer = null;
  let pdf2Buffer = null;
  if (seedDemo) {
    pdf1Stored = `${randomUUID()}.pdf`;
    pdf2Stored = `${randomUUID()}.pdf`;
    pdf1Buffer = await generatePdfBuffer({
      title: 'Общий анализ крови',
      analysisDate: pdf1Date,
      patientName: annaName,
    });
    pdf2Buffer = await generatePdfBuffer({
      title: 'Витамин D, 25-OH',
      analysisDate: pdf2Date,
      patientName: annaName,
    });
    fs.writeFileSync(path.join(UPLOADS_DIR, pdf1Stored), pdf1Buffer);
    fs.writeFileSync(path.join(UPLOADS_DIR, pdf2Stored), pdf2Buffer);
  }

  transaction(() => {
    seedCatalog(today);

    /* ------------------------------ Users ------------------------------ */
    const adminId = createUser({
      contact: adminContact.contact,
      contactType: adminContact.type,
      passwordHash: hashAdmin,
      role: 'admin',
      name: 'Администратор VitaPulse',
      gender: 'unspecified',
      age: null,
      goals: [],
      onboarded: true,
      createdAt: localIso(addDays(today, -60), '10:00'),
      timezone,
    });
    void adminId;

    // Admin-only mode: no demo users, intakes, PDFs or analytics history.
    if (!seedDemo) return;

    const annaRegDate = addDays(today, -48);
    const annaId = createUser({
      contact: 'anna@vitapulse.app',
      contactType: 'email',
      passwordHash: hashDemo,
      role: 'user',
      name: annaName,
      gender: 'female',
      age: 32,
      goals: ['energy', 'sleep', 'skin'],
      onboarded: true,
      createdAt: localIso(annaRegDate, '09:00'),
      timezone,
    });
    track(annaId, 'register', { contactType: 'email', seeded: true }, localIso(annaRegDate, '09:00'));

    const mikhailRegDate = addDays(today, -21);
    const mikhailId = createUser({
      contact: 'mikhail@vitapulse.app',
      contactType: 'email',
      passwordHash: hashDemo,
      role: 'user',
      name: 'Михаил Орлов',
      gender: 'male',
      age: 41,
      goals: ['energy', 'heart'],
      onboarded: true,
      createdAt: localIso(mikhailRegDate, '12:00'),
      timezone,
    });
    track(mikhailId, 'register', { contactType: 'email', seeded: true }, localIso(mikhailRegDate, '12:00'));

    const elenaRegDate = addDays(today, -9);
    const elenaId = createUser({
      contact: '+79991234567',
      contactType: 'phone',
      passwordHash: hashDemo,
      role: 'user',
      name: 'Елена Ковалёва',
      gender: 'female',
      age: 28,
      goals: ['immunity', 'skin'],
      onboarded: true,
      createdAt: localIso(elenaRegDate, '18:30'),
      timezone,
    });
    track(elenaId, 'register', { contactType: 'phone', seeded: true }, localIso(elenaRegDate, '18:30'));

    /* --------------------------- Anna: 7 intakes --------------------------- */
    const annaDefs = [
      {
        key: 'd3',
        name: 'Витамин D3',
        type: 'vitamin',
        dose: '2000 МЕ',
        times: ['09:00'],
        startDate: addDays(today, -45),
        endDate: null,
        byDoctor: false,
        color: '#FFB020',
        icon: 'sun',
        createdAt: localIso(addDays(today, -45), '09:05'),
      },
      {
        key: 'magnesium',
        name: 'Магний цитрат',
        type: 'mineral',
        dose: '400 мг',
        times: ['21:00'],
        startDate: addDays(today, -45),
        endDate: null,
        byDoctor: false,
        color: '#7FA99B',
        icon: 'moon',
        createdAt: localIso(addDays(today, -45), '09:07'),
      },
      {
        key: 'omega',
        name: 'Омега-3',
        type: 'supplement',
        dose: '1000 мг',
        times: ['13:00'],
        startDate: addDays(today, -45),
        endDate: null,
        byDoctor: false,
        color: '#34C7A6',
        icon: 'droplet',
        createdAt: localIso(addDays(today, -45), '09:09'),
      },
      {
        key: 'levo',
        name: 'Левотироксин',
        type: 'medicine',
        dose: '50 мкг',
        times: ['07:30'],
        startDate: addDays(today, -45),
        endDate: null,
        byDoctor: true,
        color: '#5B7C99',
        icon: 'pill',
        createdAt: localIso(addDays(today, -45), '09:12'),
      },
      {
        key: 'iron',
        name: 'Железо',
        type: 'mineral',
        dose: '18 мг',
        times: ['08:00'],
        daysOfWeek: [1, 3, 5],
        startDate: addDays(today, -40),
        endDate: addDays(today, 20),
        byDoctor: true,
        color: '#B08968',
        icon: 'shield',
        createdAt: localIso(addDays(today, -40), '10:10'),
      },
      {
        key: 'vitc',
        name: 'Витамин C',
        type: 'vitamin',
        dose: '500 мг',
        times: ['10:00', '17:00'],
        startDate: addDays(today, -30),
        endDate: null,
        byDoctor: false,
        color: '#1F6F5C',
        icon: 'sparkles',
        createdAt: localIso(addDays(today, -30), '09:20'),
      },
      {
        key: 'zinc',
        name: 'Цинк',
        type: 'mineral',
        dose: '15 мг',
        times: ['19:00'],
        startDate: addDays(today, -14),
        endDate: addDays(today, 3),
        byDoctor: false,
        color: '#B08968',
        icon: 'flask',
        createdAt: localIso(addDays(today, -14), '18:10'),
      },
    ];
    const annaIntakes = {};
    for (const def of annaDefs) {
      annaIntakes[def.key] = createIntake(annaId, def.createdAt, def);
    }

    // 30 days of history (today - 29 ... today) with misses and backfilled marks.
    for (const def of annaDefs) {
      const intakeId = annaIntakes[def.key];
      for (let offset = -29; offset <= 0; offset += 1) {
        const date = addDays(today, offset);
        const slots = slotsForDef(def, date);
        for (const slotTime of slots) {
          if (offset === 0) {
            if (timeToMinutes(slotTime) <= nowMinutes) {
              createLog(annaId, intakeId, def, date, slotTime, { backfilled: false, rand });
            }
            continue;
          }
          if (offset >= -5) {
            // Last 5 full days are complete — today's streak looks healthy.
            createLog(annaId, intakeId, def, date, slotTime, { backfilled: false, rand });
            continue;
          }
          const r = rand();
          if (r < 0.8) {
            createLog(annaId, intakeId, def, date, slotTime, { backfilled: false, rand });
          } else if (r < 0.87) {
            createLog(annaId, intakeId, def, date, slotTime, { backfilled: true, rand });
          } else {
            createMissedEvent(annaId, intakeId, def, date, slotTime, rand);
          }
        }
      }
    }

    // Anna's logins across the whole lifetime (shows D1/D7/D30 retention).
    for (const offset of [1, 4, 9, 15, 22, 28, 35, 42, 45, 47, 48]) {
      const date = addDays(annaRegDate, offset);
      const createdAt = date === today ? now.toISOString() : localIso(date, '10:30', Math.floor(rand() * 20));
      track(annaId, 'login', { contactType: 'email', seeded: true }, createdAt);
    }

    // Anna's completed survey + report
    const annaAnswers = normalizeAnswers({
      goals: ['energy', 'sleep', 'skin'],
      age: 32,
      gender: 'female',
      lifestyle: 'moderate',
      restrictions: ['none'],
      restrictionsNote: '',
      currentIntakes: ['d3', 'magnesium', 'omega3'],
      currentIntakesNote: '',
    });
    const annaProfile = {
      name: annaName,
      contact: 'anna@vitapulse.app',
      gender: 'female',
      age: 32,
      goals: ['energy', 'sleep', 'skin'],
    };
    const surveyAt = localIso(addDays(today, -47), '19:20');
    const report = generateReport(annaAnswers, annaProfile, surveyAt);
    run(
      'INSERT INTO survey_results (user_id, answers, report, completed_at) VALUES (?, ?, ?, ?)',
      annaId,
      JSON.stringify(annaAnswers),
      JSON.stringify(report),
      surveyAt,
    );
    track(annaId, 'survey_completed', { goals: annaAnswers.goals, focusCount: report.focus.length, seeded: true }, surveyAt);

    // Anna's two PDF analyses
    const pdf1At = localIso(pdf1Date, '11:45');
    const pdf2At = localIso(pdf2Date, '16:10');
    const pdf1 = run(
      `INSERT INTO analyses (user_id, title, analysis_date, comment, original_name, stored_name, mime, size, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'application/pdf', ?, ?)`,
      annaId,
      'Общий анализ крови',
      pdf1Date,
      'Плановый контроль. Оригинал PDF приложен без изменений.',
      'Общий анализ крови.pdf',
      pdf1Stored,
      pdf1Buffer.length,
      pdf1At,
    );
    const pdf2 = run(
      `INSERT INTO analyses (user_id, title, analysis_date, comment, original_name, stored_name, mime, size, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'application/pdf', ?, ?)`,
      annaId,
      'Витамин D, 25-OH',
      pdf2Date,
      'Результат из лаборатории, оригинал файла.',
      'Витамин D 25-OH.pdf',
      pdf2Stored,
      pdf2Buffer.length,
      pdf2At,
    );
    const pdf1Id = Number(pdf1.lastInsertRowid);
    const pdf2Id = Number(pdf2.lastInsertRowid);
    track(annaId, 'pdf_uploaded', { analysisId: pdf1Id, size: pdf1Buffer.length, seeded: true }, pdf1At);
    track(annaId, 'pdf_uploaded', { analysisId: pdf2Id, size: pdf2Buffer.length, seeded: true }, pdf2At);

    // Anna's notes about wellbeing
    createNote(
      annaId,
      annaIntakes.d3,
      addDays(today, -2),
      'После утреннего приёма D3 стало больше энергии, заметила улучшение настроения.',
      localIso(addDays(today, -2), '12:30'),
    );
    createNote(
      annaId,
      annaIntakes.magnesium,
      addDays(today, -1),
      'Спала спокойнее, засыпала быстрее обычного.',
      localIso(addDays(today, -1), '09:10'),
    );
    createNote(
      annaId,
      null,
      today,
      'Чувствую себя бодрее, чем в начале недели. Стараюсь не пропускать приёмы.',
      new Date(now.getTime() - 30 * 60000).toISOString(),
    );

    // Anna's in-app notifications
    createNotificationRow(annaId, {
      type: 'system',
      title: 'Добро пожаловать в VitaPulse',
      body: 'Заполните профиль, добавьте первый приём или пройдите короткий опрос — отчёт подскажет темы для разговора с врачом.',
      link: '/profile',
      isRead: true,
      createdAt: localIso(annaRegDate, '09:00'),
    });
    createNotificationRow(annaId, {
      type: 'survey_ready',
      title: 'Отчёт готов',
      body: 'Ваш базовый отчёт по ответам готов. Это подсказка по темам, а не назначение — обсудите её с врачом.',
      link: '/survey',
      isRead: true,
      createdAt: surveyAt,
    });
    createNotificationRow(annaId, {
      type: 'pdf',
      title: 'Анализ загружен',
      body: '«Общий анализ крови» сохранён в профиле и доступен для просмотра. Распознавание текста не выполняется.',
      link: `/analyses?open=${pdf1Id}`,
      isRead: true,
      createdAt: pdf1At,
    });
    createNotificationRow(annaId, {
      type: 'course_ending',
      title: 'Курс подходит к концу',
      body: `«Цинк» — осталось 3 ${pluralRu(3, 'день', 'дня', 'дней')} курса (до ${formatRuDate(addDays(today, 3))}).`,
      link: `/intakes/${annaIntakes.zinc}`,
      dedupKey: `course_ending:${annaIntakes.zinc}:${addDays(today, 3)}`,
      isRead: false,
      createdAt: new Date(now.getTime() - 2 * 3600000).toISOString(),
    });
    createNotificationRow(annaId, {
      type: 'system',
      title: 'Напоминания готовы к работе',
      body: 'Разрешите уведомления в настройках, чтобы получать push-напоминания о приёмах даже при закрытой вкладке.',
      link: '/settings',
      isRead: false,
      createdAt: new Date(now.getTime() - 45 * 60000).toISOString(),
    });

    /* --------------------------- Mikhail: 3 intakes --------------------------- */
    const mikhailDefs = [
      {
        name: 'Омега-3',
        type: 'supplement',
        dose: '1000 мг',
        times: ['13:00'],
        startDate: addDays(today, -20),
        endDate: null,
        byDoctor: false,
        color: '#34C7A6',
        icon: 'droplet',
        createdAt: localIso(addDays(today, -20), '09:00'),
      },
      {
        name: 'Витамин D3',
        type: 'vitamin',
        dose: '1000 МЕ',
        times: ['09:00'],
        startDate: addDays(today, -20),
        endDate: null,
        byDoctor: false,
        color: '#FFB020',
        icon: 'sun',
        createdAt: localIso(addDays(today, -20), '09:02'),
      },
      {
        name: 'Коэнзим Q10',
        type: 'supplement',
        dose: '100 мг',
        times: ['08:00'],
        startDate: addDays(today, -15),
        endDate: addDays(today, 15),
        byDoctor: false,
        color: '#5B7C99',
        icon: 'heart',
        createdAt: localIso(addDays(today, -15), '08:10'),
      },
    ];
    const mikhailIntakes = mikhailDefs.map((def) => ({ def, id: createIntake(mikhailId, def.createdAt, def) }));
    for (const { def, id } of mikhailIntakes) {
      for (let offset = -20; offset <= -3; offset += 1) {
        const date = addDays(today, offset);
        for (const slotTime of slotsForDef(def, date)) {
          const r = rand();
          if (r < 0.78) createLog(mikhailId, id, def, date, slotTime, { backfilled: false, rand });
          else if (r < 0.84) createLog(mikhailId, id, def, date, slotTime, { backfilled: true, rand });
          else createMissedEvent(mikhailId, id, def, date, slotTime, rand);
        }
      }
    }
    for (const offset of [1, 3, 8, 12, 16, 18]) {
      const date = addDays(mikhailRegDate, offset);
      track(mikhailId, 'login', { contactType: 'email', seeded: true }, localIso(date, '11:15', Math.floor(rand() * 20)));
    }
    createNotificationRow(mikhailId, {
      type: 'system',
      title: 'Добро пожаловать в VitaPulse',
      body: 'Заполните профиль, добавьте первый приём или пройдите короткий опрос — отчёт подскажет темы для разговора с врачом.',
      link: '/profile',
      isRead: true,
      createdAt: localIso(mikhailRegDate, '12:00'),
    });

    /* --------------------------- Elena: phone login, 2 intakes --------------------------- */
    const elenaDefs = [
      {
        name: 'Витамин C',
        type: 'vitamin',
        dose: '500 мг',
        times: ['10:00'],
        startDate: addDays(today, -8),
        endDate: addDays(today, 22),
        byDoctor: false,
        color: '#FFB020',
        icon: 'sun',
        createdAt: localIso(addDays(today, -8), '09:00'),
      },
      {
        name: 'Магний',
        type: 'mineral',
        dose: '400 мг',
        times: ['21:00'],
        startDate: addDays(today, -8),
        endDate: addDays(today, 22),
        byDoctor: false,
        color: '#7FA99B',
        icon: 'moon',
        createdAt: localIso(addDays(today, -8), '09:05'),
      },
    ];
    const elenaIntakes = elenaDefs.map((def) => ({ def, id: createIntake(elenaId, def.createdAt, def) }));
    // Elena was active only on her first two days (D1 retained, D7 not retained).
    for (const { def, id } of elenaIntakes) {
      for (const offset of [-8, -7]) {
        const date = addDays(today, offset);
        for (const slotTime of slotsForDef(def, date)) {
          createLog(elenaId, id, def, date, slotTime, { backfilled: false, rand });
        }
      }
    }
    track(elenaId, 'login', { contactType: 'phone', seeded: true }, localIso(addDays(elenaRegDate, 1), '09:00'));
    createNotificationRow(elenaId, {
      type: 'system',
      title: 'Добро пожаловать в VitaPulse',
      body: 'Заполните профиль, добавьте первый приём или пройдите короткий опрос — отчёт подскажет темы для разговора с врачом.',
      link: '/profile',
      isRead: true,
      createdAt: localIso(elenaRegDate, '18:30'),
    });

    // Keep references used to satisfy linters and future seed extensions.
    void adminId;
  });

  return seedDemo ? 'demo' : 'admin';
}

export { DEMO_PASSWORD, ADMIN_PASSWORD };
