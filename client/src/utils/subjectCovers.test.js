import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COVER_NAMES, fittingCovers, isOwnCover, subjectCovers } from './subjectCovers.js';

const subject = (id, name, cover) => ({ id, name, cover });

test('the picture fits the name, in every language of the interface', () => {
  const cases = {
    'International Trade': 'globe',
    'Strategic Management': 'summit',
    'Employee Well-being': 'team',
    'Beynəlxalq biznes': 'globe',
    'İnsan resursları': 'team',
    'Tədqiqat metodları': 'research',
    'Uluslararası hukuk': 'globe',
    'Sağlık yönetimi': 'wellbeing',
    'Tarptautinė teisė': 'globe',
    'Art of Persuasion': 'art',
    'Party Planning': undefined,
  };
  for (const [name, cover] of Object.entries(cases)) assert.equal(fittingCovers(name)[0], cover, name);
});

test('subjects without a choice get different pictures', () => {
  const subjects = COVER_NAMES.map((_, i) => subject(`${10 + i}`, i % 2 ? 'International Business' : 'Notes'));
  const covers = subjectCovers(subjects);
  assert.equal(new Set(covers.values()).size, COVER_NAMES.length);
  assert.ok([...covers.values()].every((cover) => COVER_NAMES.includes(cover)));
  assert.ok(COVER_NAMES.includes(subjectCovers([...subjects, subject('99', 'One more')]).get('99')), 'more subjects than pictures');
});

test('a choice stays and does not change the pictures of the others', () => {
  const before = subjectCovers([subject('1', 'Notes'), subject('2', 'Notes'), subject('3', 'Notes')]);
  const after = subjectCovers([subject('1', 'Notes'), subject('2', 'Notes', 'law'), subject('3', 'Notes', 'own-ab12')]);
  assert.equal(after.get('1'), before.get('1'));
  assert.equal(after.get('2'), 'law');
  assert.equal(after.get('3'), 'own-ab12');
  assert.ok(isOwnCover(after.get('3')) && !isOwnCover('law') && !isOwnCover(undefined));
  assert.equal(subjectCovers([subject('1', 'Notes', 'gone')]).get('1'), before.get('1'), 'an unknown name counts as no choice');
});
