import { useSyncExternalStore } from 'react';
import { createSubject, getSubject, listSubjects } from '@/services/subjects.service';
import { deleteMaterial, listMaterials, uploadMaterials } from '@/services/materials.service';
import { addExamQuestions, listExamQuestions, previewExamQuestions, uploadExamQuestionFiles } from '@/services/examQuestions.service';
import { startGeneration } from '@/services/generation.service';
import { readJSON, removeKey, writeJSON } from '@/utils/storage';
import { createSetupRunner } from './setupRunner';

const key = (userId) => `prepmate:setup:${userId}`;

/** The course whose set-up was not finished: { subjectId, name } or null. */
export const unfinishedCourse = (userId) => readJSON(key(userId), null);

export function forgetUnfinished(userId, subjectId) {
  if (unfinishedCourse(userId)?.subjectId === subjectId) removeKey(key(userId));
}

export const setupRunner = createSetupRunner(
  {
    listSubjects,
    createSubject,
    getSubject,
    listMaterials,
    uploadMaterials,
    deleteMaterial,
    addExamQuestions,
    listExamQuestions,
    previewExamQuestions,
    uploadExamQuestionFiles,
    startGeneration,
  },
  { memory: { save: ({ userId, subjectId, name }) => writeJSON(key(userId), { subjectId, name }), clear: forgetUnfinished } },
);

// The chosen files exist only in this tab: ask before it is closed while they are being sent.
window.addEventListener('beforeunload', (event) => {
  if (setupRunner.getState().status === 'running') event.preventDefault();
});

export const useSetupRun = () => useSyncExternalStore(setupRunner.subscribe, setupRunner.getState);
