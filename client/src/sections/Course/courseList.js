/** Colour of a state word: what the student knows, a real problem, or neither. */
export const stateTone = (state) => (state === 'none' ? 'quiet' : 'knows');
