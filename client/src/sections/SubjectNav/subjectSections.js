import {
  BookA,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  CircleCheckBig,
  ClipboardList,
  FileText,
  GraduationCap,
  Layers,
  ListChecks,
  MessageCircleQuestion,
  Network,
} from 'lucide-react';
import { t } from '@/i18n';

// The parts of a subject: ?tab=… of the subject page.
export const SECTIONS = {
  plan: { icon: CalendarDays, get label() { return t('subject.parts.today'); } },
  progress: { icon: ChartNoAxesColumn, get label() { return t('subject.tabs.progress'); } },
  notes: { icon: BookOpen, get label() { return t('subject.tabs.notes'); } },
  chat: { icon: MessageCircleQuestion, get label() { return t('subject.tabs.chat'); } },
  glossary: { icon: BookA, get label() { return t('subject.tabs.glossary'); } },
  map: { icon: Network, get label() { return t('subject.parts.map'); } },
  flashcards: { icon: Layers, get label() { return t('subject.tabs.flashcards'); } },
  questions: { icon: ListChecks, get label() { return t('header.questions'); } },
  'exam-questions': { icon: ClipboardList, get label() { return t('subject.tabs.examQuestions'); } },
  mocks: { icon: GraduationCap, get label() { return t('subject.tabs.mockExams'); } },
  materials: { icon: FileText, get label() { return t('subject.groups.files'); } },
};

// Four places, in the order they are used. A place opens its first part; its other parts show only while it is open.
export const GROUPS = [
  { id: 'plan', icon: CalendarDays, tabs: ['plan', 'progress'], get title() { return t('subject.groups.plan'); } },
  { id: 'learn', icon: BookOpen, tabs: ['notes', 'chat', 'glossary', 'map'], get title() { return t('subject.groups.learn'); } },
  { id: 'practise', icon: CircleCheckBig, tabs: ['flashcards', 'questions', 'exam-questions', 'mocks'], get title() { return t('subject.groups.practise'); } },
  { id: 'files', icon: FileText, tabs: ['materials'], get title() { return t('subject.groups.files'); } },
];

export const TAB_IDS = GROUPS.flatMap((group) => group.tabs);

export const groupOf = (tab) => GROUPS.find((group) => group.tabs.includes(tab));

/** The part that opens without ?tab=…: today's plan (with sections/PackStart until there are notes), or the files of an empty subject. */
export const firstTab = (hasContent) => (hasContent ? 'plan' : 'materials');

/** The part an own page of the subject belongs to (/subjects/:id/questions/…, /last-day). */
export const PAGE_PARTS = { questions: 'exam-questions', 'last-day': 'plan' };

/** Name of the area that shows the open part (useViewSwap) and prefix of its ids. */
export const SUBJECT_AREA = 'subject';
