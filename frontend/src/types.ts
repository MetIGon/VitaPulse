export type Role = 'user' | 'admin';
export type Gender = 'female' | 'male' | 'unspecified';
export type IntakeType = 'vitamin' | 'mineral' | 'supplement' | 'medicine';
export type Theme = 'light' | 'dark';
export type GoalKey = 'energy' | 'immunity' | 'sleep' | 'skin' | 'bones' | 'heart';
export type SlotStatus = 'taken' | 'missed' | 'upcoming';
export type DaySummaryStatus = 'taken' | 'partial' | 'missed' | 'upcoming' | 'not_scheduled';

export interface User {
  id: number;
  contact: string;
  contactType: 'email' | 'phone';
  role: Role;
  name: string;
  gender: Gender;
  age: number | null;
  avatar: string | null;
  goals: GoalKey[];
  onboarded: boolean;
  isBlocked: boolean;
  createdAt: string;
}

export interface UserSettings {
  defaultReminderTime: string;
  repeatMissed: boolean;
  repeatDelayMin: number;
  quietStart: string | null;
  quietEnd: string | null;
  theme: Theme;
  language: 'ru';
  timezone: string;
}

export interface AuthResponse {
  user: User;
  settings: UserSettings;
  unread?: number;
}

export interface Intake {
  id: number;
  userId: number;
  name: string;
  type: IntakeType;
  dose: string;
  frequency: number;
  times: string[];
  daysOfWeek: number[];
  startDate: string;
  endDate: string | null;
  byDoctor: boolean;
  color: string;
  icon: string;
  reminderEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  today?: IntakeTodaySummary;
  streak?: number;
  isEnded?: boolean;
}

export interface IntakeTodaySummary {
  scheduled: boolean;
  date?: string;
  total: number;
  taken: number;
  missed: number;
  upcoming: number;
  due: number;
  status: DaySummaryStatus;
}

export interface IntakeMini {
  id: number;
  name: string;
  type: IntakeType;
  dose: string;
  color: string;
  icon: string;
  byDoctor: boolean;
  reminderEnabled: boolean;
  frequency: number;
}

export interface LogInfo {
  id: number;
  intakeId: number;
  date: string;
  slotTime: string;
  status: 'taken';
  takenAt: string;
  backfilled: boolean;
}

export interface DayItem {
  key: string;
  intake: IntakeMini;
  date: string;
  slotTime: string;
  status: SlotStatus;
  due: boolean;
  logId: number | null;
  takenAt: string | null;
  backfilled: boolean;
}

export interface UpcomingItem {
  key: string;
  date: string;
  slotTime: string;
  due: boolean;
  intake: IntakeMini;
}

export interface DayData {
  date: string;
  today: string;
  nowTime: string;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
  progress: { total: number; taken: number; percent: number };
  streak: number;
  items: DayItem[];
  upcoming: UpcomingItem[];
}

export interface HistorySlot {
  slotTime: string;
  status: SlotStatus;
  due: boolean;
  log: LogInfo | null;
}

export interface HistoryDay {
  date: string;
  weekday: number;
  scheduled: boolean;
  status: 'none' | 'complete' | 'partial' | 'missed' | 'upcoming';
  slots: HistorySlot[];
}

export interface CourseInfo {
  totalDays: number;
  elapsed: number;
  daysLeft: number;
  percent: number;
}

export interface IntakeDetailData {
  intake: Intake;
  today: IntakeTodaySummary;
  streak: number;
  history: HistoryDay[];
  course: CourseInfo | null;
  generatedFor: { date: string; time: string };
}

export interface IntakeInput {
  name: string;
  type: IntakeType;
  dose: string;
  frequency: number;
  times: string[];
  daysOfWeek: number[];
  startDate: string;
  endDate: string | null;
  byDoctor: boolean;
  color: string;
  icon: string;
  reminderEnabled: boolean;
}

export interface Note {
  id: number;
  intakeId: number | null;
  intakeName: string | null;
  date: string;
  text: string;
  authorName: string;
  authorContact: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: number;
  type: 'reminder' | 'missed' | 'course_ending' | 'course_ended' | 'survey_ready' | 'pdf' | 'system' | string;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unread: number;
}

export interface AnalysisItem {
  id: number;
  title: string;
  analysisDate: string;
  comment: string;
  originalName: string;
  mime: string;
  size: number;
  createdAt: string;
  fileUrl: string;
}

export interface SurveyAnswers {
  goals: GoalKey[];
  age: number | null;
  gender: Gender;
  lifestyle: 'active' | 'moderate' | 'sedentary' | '';
  restrictions: string[];
  restrictionsNote: string;
  currentIntakes: string[];
  currentIntakesNote: string;
}

export interface ReportFocus {
  key: string;
  title: string;
  text: string;
  tag: string;
}

export interface ReportSummaryRow {
  key: string;
  question: string;
  answer: string;
}

export interface SurveyReport {
  generatedAt: string;
  profile: {
    name: string;
    contact: string;
    gender: string;
    age: number | null;
    goals: string[];
  };
  summary: ReportSummaryRow[];
  focus: ReportFocus[];
  currentNote: string;
  lifestyleNote: string;
  disclaimer: string;
}

export interface SurveyLatest {
  id: number;
  answers: SurveyAnswers;
  report: SurveyReport;
  completedAt: string;
}

export interface CatalogCategory {
  id: number;
  name: string;
  type: 'vitamin' | 'mineral' | 'supplement';
  description: string;
  createdAt: string;
}

export interface FunnelStep {
  key: string;
  label: string;
  users: number;
  conversionFromStart: number;
  conversionFromPrev?: number;
}

export interface RetentionRow {
  days: number;
  label: string;
  title: string;
  eligible: number;
  returned: number;
  percent: number;
}

export interface ActivityPoint {
  date: string;
  count: number;
}

export interface AdminEvent {
  id: number;
  eventName: string;
  label: string;
  userId: number | null;
  userName: string | null;
  userContact: string | null;
  properties: Record<string, unknown>;
  createdAt: string;
}

export interface AdminOverview {
  totals: {
    users: number;
    active7d: number;
    intakes: number;
    marks: number;
    missed: number;
    surveys: number;
    pdfs: number;
    logins: number;
    events: number;
  };
  eventsByName: Record<string, number>;
  funnel: FunnelStep[];
  retention: RetentionRow[];
  activity: ActivityPoint[];
  recentEvents: AdminEvent[];
  generatedAt: string;
}

export interface AdminUser extends User {
  stats: {
    intakes: number;
    marks: number;
    surveys: number;
    analyses: number;
    lastActivity: string | null;
  };
}

export interface PushTestResult {
  ok: boolean;
  push: { sent: number; failed: number; removed: number; total: number };
  notificationId: number | null;
}
