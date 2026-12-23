import { BookOpen, CalendarCheck, CalendarDays, Layers, ListChecks, Target, Timer, Upload } from 'lucide-react';
import { t } from '@/i18n';

/** The button of each kind of recommendation. */
export const ACTIONS = {
  generate: { icon: Upload, get label() { return t('common.goToMaterials'); } },
  setExamDate: { icon: CalendarDays, get label() { return t('progress.actions.setExamDate'); } },
  practiseTopic: { icon: BookOpen, get label() { return t('conceptMap.openNotes'); } },
  startTopics: { icon: Layers, get label() { return t('conceptMap.openNotes'); } },
  weakMock: { icon: Target, get label() { return t('progress.actions.weakMock'); } },
  timedMock: { icon: Timer, get label() { return t('progress.actions.timedMock'); } },
  plan: { icon: CalendarCheck, get label() { return t('progress.actions.openPlan'); } },
  mock: { icon: ListChecks, get label() { return t('mock.start.title'); } },
};
