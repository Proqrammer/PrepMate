import { createContext, useContext } from 'react';
import { OTHER_COVER } from '@/utils/subjectCovers';

export const SubjectsContext = createContext(null);

const COLOURS = 8;

/** Colour number (1 to 8) of each subject, in the order they were made, so that it stays the same. */
export function subjectColours(subjects = []) {
  const ids = subjects.map((subject) => subject.id).sort();
  return new Map(ids.map((id, index) => [id, (index % COLOURS) + 1]));
}

/** The subjects of the signed-in student: `{ data, error, initialLoading, reload, setData, colourOf, coverOf }`. */
export function useSubjects() {
  return useContext(SubjectsContext);
}

/** Value for `data-subject`: gives everything inside the colour of that subject. */
export function useSubjectColour(subjectId) {
  return useContext(SubjectsContext)?.colourOf(subjectId) ?? 1;
}

/** The picture of that subject: a name of utils/subjectCovers.js, or 'own-…' for an uploaded one. */
export function useSubjectCover(subjectId) {
  return useContext(SubjectsContext)?.coverOf(subjectId) ?? OTHER_COVER;
}
