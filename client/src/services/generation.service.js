import api from './api';
import { timeZone } from './progress.service';

export const JOB_ACTIVE_STATUSES = ['queued', 'running'];

export function isJobActive(job) {
  return Boolean(job && JOB_ACTIVE_STATUSES.includes(job.status));
}

/** Start generating the study pack. Resolves to the queued job. */
export async function startGeneration(subjectId, parts, { keepEdits = true } = {}) {
  // tz: the plan starts on the student's own "today" (between midnight and 02:00 UTC is still yesterday).
  const body = { tz: timeZone() };
  if (parts?.length) body.parts = parts;
  // Notes editing (#5): "Replace everything" regenerates edited topics too.
  if (keepEdits === false) body.keepEdits = false;
  const { data } = await api.post(`/subjects/${subjectId}/generate`, body);
  return data.job;
}

export async function getJob(jobId, { signal } = {}) {
  const { data } = await api.get(`/jobs/${jobId}`, { signal });
  return data.job;
}
