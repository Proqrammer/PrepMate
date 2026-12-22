import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createKeyedLimiter } from '../../src/services/mail/keyedLimiter.js';
import {
  STRINGS,
  emailChangeNoticeMail,
  escapeHtml,
  passwordChangedMail,
  passwordResetMail,
  verifyEmailMail,
} from '../../src/services/mail/templates.js';
import { UI_LANGUAGES } from '../../src/models/preferences.schema.js';

const operator = { name: 'Rasa Operator', email: 'operator@example.com' };
const link = 'https://prepmate.example/reset-password?token=abc_DEF-123';

describe('mail templates (R3-B)', () => {
  it('builds subject, plain text and HTML with the link, expiry and operator contact', () => {
    const mail = passwordResetMail({ name: 'Rita', link, minutes: 30, operator });
    assert.equal(mail.subject, 'Reset your PrepMate password');
    assert.equal(mail.link, link);
    assert.ok(mail.text.includes(link) && mail.text.includes('30 minutes') && mail.text.includes('operator@example.com'));
    assert.ok(mail.html.startsWith('<!DOCTYPE html>'));
    assert.ok(mail.html.includes(`href="${link}"`));
    assert.ok(mail.html.includes('Rasa Operator'));
    assert.match(mail.html, /#1f1d47/i, 'brand ink colour');
  });

  it('escapes every interpolated value in HTML', () => {
    const mail = verifyEmailMail({ name: '<script>x</script>', link: 'https://a.example/v?token=a"b', hours: 24, operator });
    assert.ok(!mail.html.includes('<script>x'));
    assert.ok(mail.html.includes('&lt;script&gt;'));
    assert.ok(mail.html.includes('token=a&quot;b'));
    assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
  });

  it('words the email-change variants differently', () => {
    const own = verifyEmailMail({ name: 'Vera', link, hours: 24, operator });
    const change = verifyEmailMail({ name: 'Vera', link, hours: 24, newEmail: 'new@example.com', operator });
    assert.notEqual(own.subject, change.subject);
    assert.ok(change.text.includes('new@example.com'));
    const notice = emailChangeNoticeMail({ name: 'Vera', newEmail: 'new@example.com', operator });
    assert.ok(notice.text.includes('new@example.com') && notice.link === null);
    const changed = passwordChangedMail({ name: '', operator });
    assert.ok(changed.text.startsWith('Hi,'));
  });

  it('has every string in every interface language (R3-D)', () => {
    assert.deepEqual(Object.keys(STRINGS).sort(), [...UI_LANGUAGES].sort());
    const shape = (node) =>
      typeof node === 'object' ? Object.fromEntries(Object.keys(node).sort().map((key) => [key, shape(node[key])])) : `${typeof node}/${node.length && typeof node === 'function' ? node.length : 0}`;
    for (const locale of UI_LANGUAGES) {
      assert.deepEqual(shape(STRINGS[locale]), shape(STRINGS.en), locale);
      assert.equal(STRINGS[locale].lang, locale);
    }
  });

  it('writes every email in the requested language, with the link and without English text (R3-D)', () => {
    const builders = {
      verify: (locale) => verifyEmailMail({ name: 'Rita', link, hours: 24, operator, locale }),
      verifyNew: (locale) => verifyEmailMail({ name: 'Rita', link, hours: 24, newEmail: 'new@example.com', operator, locale }),
      notice: (locale) => emailChangeNoticeMail({ name: 'Rita', newEmail: 'new@example.com', operator, locale }),
      reset: (locale) => passwordResetMail({ name: 'Rita', link, minutes: 30, operator, locale }),
      changed: (locale) => passwordChangedMail({ name: 'Rita', operator, locale }),
    };
    for (const [kind, build] of Object.entries(builders)) {
      const english = build('en');
      assert.equal(build(undefined).text, english.text, 'English without a stored language');
      for (const locale of ['az', 'tr', 'lt']) {
        const mail = build(locale);
        assert.notEqual(mail.subject, english.subject, `${kind} ${locale}`);
        assert.ok(mail.html.includes(`<html lang="${locale}">`));
        assert.ok(mail.text.includes('Rita') && mail.text.includes(operator.email), `${kind} ${locale}`);
        assert.equal(mail.link, english.link);
        if (mail.link) assert.ok(mail.text.includes(link) && mail.html.includes(`href="${link}"`));
        assert.doesNotMatch(mail.text.replaceAll(link, ''), /\b(the|your|password|account|please)\b/i, `${kind} ${locale}`);
      }
      // Names without a plain first word are left out in every language.
      for (const locale of UI_LANGUAGES) assert.match(passwordChangedMail({ name: '', operator, locale }).text, /^(Hi,|Salam!|Merhaba,|Sveiki,)\n/);
    }
  });
});

describe('keyed limiter', () => {
  it('allows `limit` hits per key and window, then refuses with a retry time', () => {
    const limiter = createKeyedLimiter({ windowMs: 1000, limit: 2 });
    assert.equal(limiter.hit('a', 0).allowed, true);
    assert.equal(limiter.hit('a', 10).allowed, true);
    const refused = limiter.hit('a', 20);
    assert.equal(refused.allowed, false);
    assert.equal(refused.retryAfterMs, 980);
    assert.equal(limiter.hit('b', 20).allowed, true, 'other keys are independent');
    assert.equal(limiter.hit('a', 1001).allowed, true, 'the window slides');
    limiter.reset();
    assert.equal(limiter.hit('a', 1002).remaining, 1);
  });
});
