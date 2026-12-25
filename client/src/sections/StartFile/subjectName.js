import { fileExtension } from '../../utils/files.js';

const MAX_NAME = 120;
/** Words that say which file it is, not which subject: "Lecture 3", "Week 2 slides", "Mühazirə 5", "3 hafta", "Paskaita 1". */
const FILE_WORD = '(?:lectures?|lec|weeks?|slides?|chapters?|topics?|units?|modules?|final|copy|notes?|mühazirələr|mühazirə|muhazire|həftə|hefte|mövzu|slaydlar|slayd|ders notu|ders|hafta|konu|ünite|slaytlar|slayt|paskaitos|paskaita|savaitė|tema|skaidrės|лекция|неделя|тема)';
const FILE_WORDS_RE = new RegExp(`(?<![\\p{L}\\d])(?:\\d{1,3}\\s*[.)]?\\s*)?${FILE_WORD}(?:\\s*(?:no\\.?|#)?\\s*\\d{1,3})?(?![\\p{L}\\d])`, 'giu');
const EDGES_RE = /^[\s\d.,;:()[\]–—-]+|[\s.,;:([–—-]+$/gu;

/** The name of a new subject, taken from its first file: "Week 3 - Marketing_basics.pdf" → "Marketing basics". It can be changed later. */
export function subjectNameFrom(files) {
  const file = files[0]?.name ?? '';
  const extension = fileExtension(file);
  const plain = (extension ? file.slice(0, -extension.length) : file).normalize('NFC').replace(/[_+]+/g, ' ').replace(/\s*\(\d+\)\s*$/, '').replace(/\s+/g, ' ').trim();
  const subject = plain.replace(FILE_WORDS_RE, ' ').replace(/\s+/g, ' ').replace(EDGES_RE, '').trim();
  const letters = subject.match(/\p{L}/gu)?.length ?? 0;
  const name = (letters >= 3 ? subject : plain).slice(0, MAX_NAME).trim();
  return name && name.charAt(0).toLocaleUpperCase() + name.slice(1);
}
