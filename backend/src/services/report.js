import { GENDER_LABELS, GOAL_LABELS } from '../serializers.js';
import { pluralRu } from '../utils.js';

export const SURVEY_GOALS = ['energy', 'immunity', 'sleep', 'skin', 'bones', 'heart'];
export const SURVEY_GENDERS = ['female', 'male', 'unspecified'];
export const SURVEY_LIFESTYLE = ['active', 'moderate', 'sedentary'];
export const SURVEY_RESTRICTIONS = ['none', 'pregnancy', 'chronic', 'allergies', 'vegan', 'other'];
export const SURVEY_CURRENT = [
  'd3',
  'magnesium',
  'omega3',
  'iron',
  'multivitamins',
  'medications',
  'other',
  'none',
];

export const LIFESTYLE_LABELS = {
  active: 'Активный образ жизни',
  moderate: 'Умеренная активность',
  sedentary: 'Преимущественно сидячий образ жизни',
};

export const RESTRICTION_LABELS = {
  none: 'Нет ограничений',
  pregnancy: 'Беременность или грудное вскармливание',
  chronic: 'Хронические состояния',
  allergies: 'Аллергии',
  vegan: 'Веганский рацион',
  other: 'Другое',
};

export const CURRENT_INTAKE_LABELS = {
  d3: 'Витамин D',
  magnesium: 'Магний',
  omega3: 'Омега-3',
  iron: 'Железо',
  multivitamins: 'Поливитамины',
  medications: 'Лекарства по назначению врача',
  other: 'Другое',
  none: 'Сейчас ничего не принимаю',
};

function ageText(age) {
  if (age === null || age === undefined || age === '') return 'Не указан';
  return `${age} ${pluralRu(age, 'год', 'года', 'лет')}`;
}

function labels(values, map) {
  const list = (Array.isArray(values) ? values : []).map((v) => map[v]).filter(Boolean);
  return list.length ? list.join(', ') : 'Не указано';
}

function withNote(text, note) {
  const clean = typeof note === 'string' ? note.trim() : '';
  return clean ? `${text}. Комментарий: ${clean}` : text;
}

/** Defensive copy of the survey answers with validated option keys only. */
export function normalizeAnswers(input) {
  const answers = input && typeof input === 'object' ? input : {};
  const pick = (values, allowed) =>
    [...new Set((Array.isArray(values) ? values : []).filter((v) => allowed.includes(v)))];

  const goals = pick(answers.goals, SURVEY_GOALS);
  const gender = SURVEY_GENDERS.includes(answers.gender) ? answers.gender : 'unspecified';
  const ageNumber = Number(answers.age);
  const age =
    Number.isFinite(ageNumber) && ageNumber >= 1 && ageNumber <= 120
      ? Math.round(ageNumber)
      : null;
  const lifestyle = SURVEY_LIFESTYLE.includes(answers.lifestyle) ? answers.lifestyle : null;
  let restrictions = pick(answers.restrictions, SURVEY_RESTRICTIONS);
  if (restrictions.includes('none') && restrictions.length > 1) {
    restrictions = restrictions.filter((v) => v !== 'none');
  }
  let currentIntakes = pick(answers.currentIntakes, SURVEY_CURRENT);
  if (currentIntakes.includes('none') && currentIntakes.length > 1) {
    currentIntakes = currentIntakes.filter((v) => v !== 'none');
  }
  const trimNote = (v) => (typeof v === 'string' ? v.trim().slice(0, 500) : '');
  return {
    goals,
    age,
    gender,
    lifestyle,
    restrictions,
    restrictionsNote: trimNote(answers.restrictionsNote),
    currentIntakes,
    currentIntakesNote: trimNote(answers.currentIntakesNote),
  };
}

/**
 * Builds a basic, non-prescriptive report. It NEVER contains doses or treatment recommendations:
 * only a summary of answers and topics to discuss with a doctor.
 */
export function generateReport(answers, profile, completedAt) {
  const goalSet = new Set(answers.goals || []);
  const restrictionSet = new Set(answers.restrictions || []);
  const currentSet = new Set(answers.currentIntakes || []);
  const focus = [];
  const seen = new Set();
  const addFocus = (key, title, text, tag = 'Тема для разговора с врачом') => {
    if (seen.has(key)) return;
    seen.add(key);
    focus.push({ key, title, text, tag });
  };

  /* --- Safety-first topics: restrictions, current medications, iron --- */
  if (restrictionSet.has('pregnancy')) {
    addFocus(
      'pregnancy',
      'Беременность и грудное вскармливание',
      'В этот период любые витамины, минералы и добавки стоит обсуждать только с наблюдающим врачом: потребности меняются, а часть компонентов может быть неуместна.',
      'Важно обсудить с врачом',
    );
  }
  if (restrictionSet.has('chronic')) {
    addFocus(
      'chronic',
      'Хронические состояния',
      'При хронических состояниях врач оценивает, как добавки сочетаются с вашей терапией и анализами. Покажите ему список всего, что вы принимаете.',
      'Важно обсудить с врачом',
    );
  }
  if (restrictionSet.has('allergies')) {
    addFocus(
      'allergies',
      'Аллергии и ограничения',
      'У вас отмечены аллергии или ограничения. Перед любым приёмом внимательно изучайте состав и обсудите его с врачом или фармацевтом.',
      'Важно обсудить с врачом',
    );
  }
  if (restrictionSet.has('vegan')) {
    addFocus(
      'vegan',
      'Веганский рацион',
      'При веганском рационе врачи часто обращают внимание на витамин B12, железо, витамин D и омега-3. Это темы для обсуждения и анализов, а не назначение.',
    );
  }
  if (restrictionSet.has('other')) {
    addFocus(
      'restriction_other',
      'Ваши ограничения',
      'Вы отметили индивидуальные ограничения. Расскажите о них врачу — это поможет правильно обсудить любые витамины и добавки.',
    );
  }
  if (currentSet.has('medications')) {
    addFocus(
      'medications',
      'Совместимость с лекарствами',
      'Вы принимаете лекарства по назначению. Любые витамины, минералы и добавки стоит согласовать с врачом, чтобы исключить взаимодействия. Не меняйте самостоятельно режим назначенных препаратов.',
      'Важно обсудить с врачом',
    );
  }
  if (currentSet.has('iron')) {
    addFocus(
      'iron',
      'Железо под контролем',
      'Если вы уже принимаете железо, не меняйте режим самостоятельно. Врач может подсказать, какие показатели стоит контролировать и как оценить переносимость.',
      'Важно обсудить с врачом',
    );
  }

  /* --- Topics connected to the selected goals --- */
  if (goalSet.has('sleep')) {
    addFocus(
      'magnesium',
      'Магний и сон',
      'Магний — категория, которую часто обсуждают в связи со сном и расслаблением. Это не назначение: стоит обсудить с врачом, уместен ли такой приём именно вам и нет ли ограничений по почкам.',
    );
    addFocus(
      'sleep_rhythm',
      'Режим сна',
      'Регулярное время подъёма и снижение экранной нагрузки вечером часто влияют на сон сильнее любых добавок. Если бессонница сохраняется, это повод обратиться к врачу.',
    );
  }
  if (goalSet.has('energy')) {
    addFocus(
      'b_vitamins',
      'Витамины группы B и энергия',
      'Витамины группы B — одна из тем, которые врачи иногда обсуждают при усталости. Стоит обсудить со специалистом, есть ли смысл проверять их уровень и исключать другие причины утомляемости.',
    );
  }
  if (goalSet.has('immunity')) {
    addFocus(
      'vitamin_c_zinc',
      'Витамин C и цинк',
      'Витамин C и цинк — категории, связанные с иммунитетом. Их польза и уместность для вас — вопрос для консультации с врачом; длительный приём без показаний не нужен.',
    );
  }
  if (goalSet.has('skin')) {
    addFocus(
      'skin_omega',
      'Кожа, омега-3 и витамин E',
      'Омега-3 и витамин E — категории, которые иногда обсуждают в контексте кожи и питания. Обсудите с врачом или дерматологом, нужно ли включать их в вашу поддержку.',
    );
  }
  if (goalSet.has('bones')) {
    addFocus(
      'calcium_d',
      'Кальций и витамин D',
      'Кальций и витамин D — основные темы для разговора с врачом о поддержке костей и мышц. Врач поможет понять, достаточно ли вам того, что вы уже получаете с пищей и добавками.',
    );
  }
  if (goalSet.has('heart')) {
    addFocus(
      'heart_omega',
      'Омега-3 и магний для сердца',
      'Омега-3 и магний — категории, которые часто обсуждают в контексте сердца и сосудов. Решение о приёме стоит принимать вместе с врачом, особенно на фоне лекарств.',
    );
  }

  /* --- Lifestyle and age hints --- */
  if (answers.lifestyle === 'sedentary') {
    addFocus(
      'lifestyle',
      'Больше движения',
      'При преимущественно сидячем образе жизни врачу стоит знать о вашей активности: прогулки и короткие разминки в течение дня помогают обмену веществ и энергии.',
    );
  } else if (answers.lifestyle === 'active') {
    addFocus(
      'lifestyle_active',
      'Активный образ жизни',
      'Вы достаточно активны — это хорошая основа. При интенсивных нагрузках и обильном потоотделении стоит обсудить с врачом, нужно ли следить за восполнением электролитов и витамина D.',
    );
  } else if (answers.lifestyle === 'moderate') {
    addFocus(
      'lifestyle_moderate',
      'Умеренная активность',
      'У вас умеренный уровень активности. Чтобы поддержать энергию, полезно обсудить с врачом не только добавки, но и режим питания, сна и движения.',
    );
  }

  if (answers.age && answers.age >= 60) {
    addFocus(
      'age_60',
      'Возраст 60+',
      'В зрелом возрасте врачи чаще обсуждают витамин D, кальций и витамин B12. Это повод для разговора и при необходимости анализов, а не назначение.',
    );
  }

  // If the user already mentioned some categories as current intakes, add a gentle context note.
  const currentNames = (answers.currentIntakes || [])
    .filter((v) => !['none', 'other'].includes(v))
    .map((v) => CURRENT_INTAKE_LABELS[v]?.toLowerCase())
    .filter(Boolean);
  const currentNote = currentNames.length
    ? `Вы уже отмечаете: ${currentNames.join(', ')}. Продолжайте следовать тому режиму, который согласовали с врачом, и покажите ему полный список при следующей консультации.`
    : 'Сейчас вы не отмечаете постоянных приёмов. Если решите начать, сначала обсудите это с врачом — специалист поможет выбрать подходящее и избежать лишнего.';

  const report = {
    generatedAt: completedAt,
    profile: {
      name: profile.name || 'Не указано',
      contact: profile.contact || '',
      gender: GENDER_LABELS[profile.gender] || GENDER_LABELS.unspecified,
      age: profile.age ?? null,
      goals: (profile.goals || []).map((g) => GOAL_LABELS[g] || g),
    },
    summary: [
      { key: 'goals', question: 'Цели', answer: labels(answers.goals, GOAL_LABELS) },
      { key: 'age', question: 'Возраст', answer: ageText(answers.age) },
      { key: 'gender', question: 'Пол', answer: GENDER_LABELS[answers.gender] || GENDER_LABELS.unspecified },
      {
        key: 'lifestyle',
        question: 'Образ жизни',
        answer: LIFESTYLE_LABELS[answers.lifestyle] || 'Не указано',
      },
      {
        key: 'restrictions',
        question: 'Ограничения и аллергии',
        answer: withNote(labels(answers.restrictions, RESTRICTION_LABELS), answers.restrictionsNote),
      },
      {
        key: 'currentIntakes',
        question: 'Текущий приём',
        answer: withNote(labels(answers.currentIntakes, CURRENT_INTAKE_LABELS), answers.currentIntakesNote),
      },
    ],
    focus: focus.slice(0, 7),
    currentNote,
    lifestyleNote:
      'Основа любой поддержки — регулярное питание, сон и движение. Отчёт помогает выбрать темы для разговора с врачом, а не заменяет консультацию и анализы.',
    disclaimer:
      'Этот отчёт носит информационный характер и не является медицинской рекомендацией, диагнозом или назначением. VitaPulse не подбирает дозы и не рекомендует начинать или отменять приём препаратов. Обсудите результаты с врачом.',
  };

  return report;
}
