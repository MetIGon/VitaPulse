import type { GoalKey, IntakeType } from '../types';

export const DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const DAYS_FULL = [
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
  'Воскресенье',
];

export const TYPE_LABELS: Record<IntakeType, string> = {
  vitamin: 'Витамин',
  mineral: 'Минерал',
  supplement: 'Добавка',
  medicine: 'Лекарство',
};

export const INTAKE_TYPES: { value: IntakeType; label: string; hint: string }[] = [
  { value: 'vitamin', label: 'Витамин', hint: 'D3, C, B12…' },
  { value: 'mineral', label: 'Минерал', hint: 'Магний, железо…' },
  { value: 'supplement', label: 'Добавка', hint: 'Омега-3, пробиотик…' },
  { value: 'medicine', label: 'Лекарство', hint: 'По назначению врача' },
];

/** Brandbook palette only: Forest, Fresh Mint, Citrus, Sage-family tints. */
export const INTAKE_COLORS = [
  '#1F6F5C',
  '#34C7A6',
  '#FFB020',
  '#2C816B',
  '#7AB8A6',
  '#C77A05',
];

export const INTAKE_ICONS = [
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
] as const;

export const DEFAULT_COLOR_BY_TYPE: Record<IntakeType, string> = {
  vitamin: '#FFB020',
  mineral: '#7AB8A6',
  supplement: '#34C7A6',
  medicine: '#1F6F5C',
};

export const DEFAULT_ICON_BY_TYPE: Record<IntakeType, string> = {
  vitamin: 'sun',
  mineral: 'leaf',
  supplement: 'sparkles',
  medicine: 'pill',
};

export const GOAL_OPTIONS: { value: GoalKey; label: string; hint: string }[] = [
  { value: 'energy', label: 'Энергия и тонус', hint: 'Больше бодрости в течение дня' },
  { value: 'immunity', label: 'Иммунитет', hint: 'Поддержка защитных сил' },
  { value: 'sleep', label: 'Сон и восстановление', hint: 'Спокойное засыпание и отдых' },
  { value: 'skin', label: 'Кожа и волосы', hint: 'Забота о внешности изнутри' },
  { value: 'bones', label: 'Кости и мышцы', hint: 'Опора и сила' },
  { value: 'heart', label: 'Сердце и сосуды', hint: 'Поддержка сердечно-сосудистой системы' },
];

export const GOAL_LABELS: Record<string, string> = {
  energy: 'Энергия и тонус',
  immunity: 'Иммунитет',
  sleep: 'Сон и восстановление',
  skin: 'Кожа и волосы',
  bones: 'Кости и мышцы',
  heart: 'Сердце и сосуды',
};

export const GENDER_LABELS: Record<string, string> = {
  female: 'Женский',
  male: 'Мужской',
  unspecified: 'Не указывать',
};

export const LIFESTYLE_OPTIONS = [
  { value: 'active', label: 'Активный', hint: 'Регулярно двигаюсь, бываю на воздухе, тренируюсь' },
  { value: 'moderate', label: 'Умеренный', hint: 'Движение есть, но без системы' },
  { value: 'sedentary', label: 'Спокойный', hint: 'Много сидячей работы, мало активности' },
] as const;

export const RESTRICTION_OPTIONS = [
  { value: 'none', label: 'Нет ограничений' },
  { value: 'pregnancy', label: 'Беременность или грудное вскармливание' },
  { value: 'chronic', label: 'Хронические состояния' },
  { value: 'allergies', label: 'Аллергии' },
  { value: 'vegan', label: 'Веганский рацион' },
  { value: 'other', label: 'Другое' },
];

export const CURRENT_INTAKE_OPTIONS = [
  { value: 'd3', label: 'Витамин D' },
  { value: 'magnesium', label: 'Магний' },
  { value: 'omega3', label: 'Омега-3' },
  { value: 'iron', label: 'Железо' },
  { value: 'multivitamins', label: 'Поливитамины' },
  { value: 'medications', label: 'Лекарства по назначению врача' },
  { value: 'other', label: 'Другое' },
  { value: 'none', label: 'Сейчас ничего не принимаю' },
];

export const MAX_PDF_SIZE = 10 * 1024 * 1024;
export const MAX_AVATAR_SIZE = 1.5 * 1024 * 1024;
