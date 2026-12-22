/** What the student chose for the lecturer's list: { mode: 'file' | 'paste', files, text }. */
export const NO_LIST = { mode: 'file', files: [], text: '' };

/** The same as the set-up runner takes it: { file } | { text } | null. */
export function toList({ mode, files, text }) {
  if (mode === 'paste') return text.trim().length >= 3 ? { text: text.trim() } : null;
  return files.length ? { file: files[0] } : null;
}

export const fromList = (list) => ({ mode: list?.text ? 'paste' : 'file', files: list?.file ? [list.file] : [], text: list?.text ?? '' });
