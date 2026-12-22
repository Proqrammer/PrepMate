import { createContext, useContext } from 'react';

export const SubjectsContext = createContext(null);

const COLOURS = 8;

/** Colour number (1 to 8) of each subject, in the order they were made, so that it stays the same. */
export function subjectColours(subjects = []) {
  const ids = subjects.map((subject) => subject.id).sort();
  return new Map(ids.map((id, index) => [id, (index % COLOURS) + 1]));
}

/** The subjects of the signed-in student: `{ data, error, initialLoading, reload, setData, colourOf }`. */
export function useSubjects() {
  return useContext(SubjectsContext);
}

/** Value for `data-subject`: gives everything inside the colour of that subject. */
export function useSubjectColour(subjectId) {
  return useContext(SubjectsContext)?.colourOf(subjectId) ?? 1;
}
