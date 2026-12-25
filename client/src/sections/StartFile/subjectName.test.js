import assert from 'node:assert/strict';
import { it } from 'node:test';
import { subjectNameFrom } from './subjectName.js';

it('names the subject after what the file is about', () => {
  const cases = {
    'Week 3 - Marketing_basics.pdf': 'Marketing basics',
    'Marketing.pdf': 'Marketing',
    'organizational behaviour (2).pptx': 'Organizational behaviour',
    'Mühazirə 5 Makroiqtisadiyyat.docx': 'Makroiqtisadiyyat',
    'Ders 2 – İstatistik.pdf': 'İstatistik',
    '03_Lecture_Corporate finance.pdf': 'Corporate finance',
    'Notebook design.pdf': 'Notebook design',
    'Industry 4.0.pdf': 'Industry 4.0',
  };
  for (const [file, name] of Object.entries(cases)) assert.equal(subjectNameFrom([{ name: file }, { name: 'other.pdf' }]), name, file);
});

it('keeps the file name when nothing else is left', () => {
  assert.equal(subjectNameFrom([{ name: 'lecture 3.pdf' }]), 'Lecture 3');
  assert.equal(subjectNameFrom([{ name: '12345.pdf' }]), '12345');
  assert.equal(subjectNameFrom([{ name: `${'a'.repeat(200)}.pdf` }]).length, 120);
});
