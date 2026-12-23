import {
  BookA,
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChartNoAxesColumn,
  ClipboardList,
  FileText,
  GraduationCap,
  Layers,
  ListChecks,
  MessageCircleQuestion,
  Network,
  PenLine,
  ScrollText,
} from 'lucide-react';
import { t } from '@/i18n';

// The parts of a subject in the order they are used. `tabs` = ?tab=… of the subject page, `extra` = own pages.
// `count` reads the number from a subject of the list.
export const SECTIONS = {
  materials: { icon: FileText, count: (s) => s.materialCount, get label() { return t('subject.tabs.materials'); } },
  notes: { icon: BookOpen, count: (s) => s.topicCount, get label() { return t('subject.tabs.notes'); } },
  chat: { icon: MessageCircleQuestion, get label() { return t('subject.tabs.chat'); } },
  glossary: { icon: BookA, get label() { return t('subject.tabs.glossary'); } },
  map: { icon: Network, get label() { return t('subject.tabs.conceptMap'); } },
  flashcards: { icon: Layers, get label() { return t('subject.tabs.flashcards'); } },
  questions: { icon: ListChecks, count: (s) => s.questionCount, get label() { return t('header.questions'); } },
  'exam-questions': { icon: ClipboardList, get label() { return t('subject.tabs.examQuestions'); } },
  mocks: { icon: GraduationCap, get label() { return t('subject.tabs.mockExams'); } },
  plan: { icon: CalendarDays, get label() { return t('subject.tabs.plan'); } },
  progress: { icon: ChartNoAxesColumn, get label() { return t('subject.tabs.progress'); } },
};

const ANSWER = { path: 'questions', icon: PenLine, get label() { return t('subject.answerQuestions'); } };
const CHEAT_SHEET = { path: 'cheatsheet', icon: ScrollText, needsNotes: true, get label() { return t('subject.cheatSheet'); } };
const LAST_DAY = { path: 'last-day', icon: CalendarClock, needsNotes: true, get label() { return t('lastDay.title'); } };

export const GROUPS = [
  { id: 'materials', icon: FileText, tabs: ['materials'], get title() { return t('subject.tabs.materials'); } },
  { id: 'learn', icon: BookOpen, tabs: ['notes', 'chat', 'glossary', 'map'], extra: CHEAT_SHEET, get title() { return t('subject.groups.learn'); } },
  {
    id: 'practise',
    icon: GraduationCap,
    tabs: ['flashcards', 'questions', 'exam-questions', 'mocks'],
    extra: ANSWER,
    get title() { return t('subject.groups.practise'); },
  },
  { id: 'track', icon: ChartNoAxesColumn, tabs: ['plan', 'progress'], extra: LAST_DAY, get title() { return t('subject.groups.track'); } },
];

export const TAB_IDS = GROUPS.flatMap((group) => group.tabs);

/** Name of the area that shows the open part (useViewSwap) and prefix of its ids. */
export const SUBJECT_AREA = 'subject';
