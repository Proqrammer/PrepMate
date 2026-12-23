import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPassword, suggestEmail, validateEmail, validatePassword } from './validators.js';
import { t } from '../i18n/core.js';

const kept = (password) =>
  checkPassword(password)
    .filter(([, isKept]) => isKept)
    .map(([rule]) => rule);

test('every rule of a new password is checked on its own', () => {
  assert.deepEqual(kept(''), []); // nothing written is not "without spaces" yet
  assert.deepEqual(kept('abc'), ['spaces']);
  assert.deepEqual(kept('Abc'), ['capital', 'spaces']);
  assert.deepEqual(kept('abcdefg1'), ['length', 'digit', 'spaces']);
  assert.deepEqual(kept('Abc defg1'), ['length', 'capital', 'digit']);
  assert.deepEqual(kept('Abcdefg1'), ['length', 'capital', 'digit', 'spaces']);
  assert.deepEqual(kept('Şifrələr1'), ['length', 'capital', 'digit', 'spaces']); // capital letters of every alphabet
});

test('a password is refused with the first rule it breaks', () => {
  assert.equal(validatePassword('Abcdefg1'), '');
  assert.equal(validatePassword(''), t('validation.passwordRequired'));
  assert.equal(validatePassword('abc'), t('validation.password.length'));
  assert.equal(validatePassword('abcdefg1'), t('validation.password.capital'));
  assert.equal(validatePassword('Abcdefgh'), t('validation.password.digit'));
  assert.equal(validatePassword('Abcdefg1 '), t('validation.password.spaces'));
});

test('the message says what is wrong with the address', () => {
  for (const right of ['alice@example.com', ' alice@example.com ', 'a.b+c@mail.uni-example.edu', "o'neil@example.co.uk"])
    assert.equal(validateEmail(right), '', right);
  const cases = {
    '': 'emailRequired',
    'əli@example.com': 'emailLetters',
    'alice.example.com': 'emailAt',
    'alice@example': 'emailEnding',
    'alice@': 'emailEnding',
    '@example.com': 'emailInvalid',
    'alice..b@example.com': 'emailInvalid',
    'alice b@example.com': 'emailInvalid',
    'alice@bob@example.com': 'emailInvalid',
  };
  for (const [address, message] of Object.entries(cases)) assert.equal(validateEmail(address), t(`validation.${message}`), address);
});

test('a slip in a common address is noticed, other addresses are left alone', () => {
  const slips = {
    'alice@gmial.com': 'alice@gmail.com',
    'alice@gmail.co': 'alice@gmail.com',
    'alice@gmail.comm': 'alice@gmail.com',
    'alice@Gmil.com': 'alice@gmail.com',
    'alice@hotmial.com': 'alice@hotmail.com',
    'alice@outlok.com': 'alice@outlook.com',
    'alice@yaho.com': 'alice@yahoo.com',
  };
  for (const [written, meant] of Object.entries(slips)) assert.equal(suggestEmail(written), meant, written);
  for (const right of ['alice@gmail.com', 'alice@mail.com', 'alice@ymail.com', 'alice@email.com', 'alice@example.com', 'alice@example.edu', 'alice'])
    assert.equal(suggestEmail(right), null, right);
});
