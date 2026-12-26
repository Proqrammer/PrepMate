/** What stands between the files of a subject and its first notes. Pure, so that every case has a test. */
const isList = (material) => material.role === 'exam_questions';
const time = (value) => (value ? new Date(value).getTime() : 0);

export const readyFiles = (materials) => materials.filter((material) => material.status === 'ready' && !isList(material));
export const listFiles = (materials) => materials.filter((material) => material.status === 'ready' && isList(material));
export const isReading = (materials) => materials.some((material) => material.status === 'processing');

/**
 * Should the notes be made without being asked? Yes for files that no job has seen yet, and for a first pack that a restart of
 * the server cut off. A job that failed for another reason waits for the button.
 */
export function wantsPack({ subject, materials, job }) {
  const files = readyFiles(materials);
  if (!files.length || isReading(materials)) return false;
  const seen = Math.max(time(subject.lastGeneratedAt), time(job?.createdAt));
  if (files.some((file) => time(file.createdAt) > seen)) return true;
  return !subject.lastGeneratedAt && (!job || (job.status === 'failed' && job.step === 'Interrupted'));
}

/** `null` | 'reading' | 'working' | 'ready' (only the button is missing) | 'failed' | 'list' | 'unreadable' */
export function packState({ subject, materials, job, active, problem }) {
  if (active) return 'working';
  if (subject.lastGeneratedAt || !materials.length) return null;
  if (isReading(materials)) return 'reading';
  if (!readyFiles(materials).length) return listFiles(materials).length ? 'list' : 'unreadable';
  if (problem || job?.status === 'failed') return 'failed';
  return job?.status === 'completed' ? null : 'ready';
}
