import { t } from '../i18n/core.js';

export const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.pptx', '.txt', '.md'];
export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.join(',');
/** Lecture recordings, only for course materials. */
export const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.wav', '.ogg', '.opus', '.aac', '.flac'];
export const MATERIAL_ACCEPT_ATTRIBUTE = [...ACCEPTED_EXTENSIONS, ...AUDIO_EXTENSIONS].join(',');
export const MAX_AUDIO_SIZE_MB = 300;
export const MAX_FILE_SIZE_MB = 25;
export const MAX_FILES_PER_UPLOAD = 10;

export function fileExtension(name = '') {
  const index = name.lastIndexOf('.');
  return index === -1 ? '' : name.slice(index).toLowerCase();
}

export function isAcceptedFile(file) {
  return ACCEPTED_EXTENSIONS.includes(fileExtension(file.name));
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return t('units.kb', { count: 0 });
  if (bytes < 1024 * 1024) return t('units.kb', { count: Math.max(1, Math.round(bytes / 1024)) });
  return t('units.mb', { count: Number((bytes / (1024 * 1024)).toFixed(1)) });
}

/**
 * Split picked files into accepted ones and human-readable rejection reasons.
 * `existingCount` is the number of files already queued for this upload; `audio` also takes recordings.
 */
export function screenFiles(fileList, existingCount = 0, { audio = false } = {}) {
  const accepted = [];
  const rejected = [];
  for (const file of Array.from(fileList)) {
    const isAudio = audio && AUDIO_EXTENSIONS.includes(fileExtension(file.name));
    const max = isAudio ? MAX_AUDIO_SIZE_MB : MAX_FILE_SIZE_MB;
    if (!isAudio && !isAcceptedFile(file)) {
      rejected.push(t('files.unsupported', { name: file.name }));
    } else if (file.size > max * 1024 * 1024) {
      rejected.push(t('files.tooLarge', { name: file.name, max }));
    } else if (file.size === 0) {
      rejected.push(t('files.empty', { name: file.name }));
    } else if (existingCount + accepted.length >= MAX_FILES_PER_UPLOAD) {
      rejected.push(t('files.tooMany', { name: file.name, count: MAX_FILES_PER_UPLOAD }));
    } else {
      accepted.push(file);
    }
  }
  return { accepted, rejected };
}
