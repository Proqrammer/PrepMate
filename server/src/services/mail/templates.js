/**
 * R3-B: every email PrepMate sends — subject, plain text and brand-styled HTML.
 *
 * All wording lives in STRINGS below, one object per interface language (R3-D: en, az, tr, lt; `locale` is
 * the recipient's `preferences.uiLanguage`). A unit test checks that every language has every string. Builders return { subject, text, html, link }. Every interpolated value is
 * HTML-escaped; links are the only URLs and come from APP_URL.
 */

export const DEFAULT_LOCALE = 'en';

export const STRINGS = Object.freeze({
  en: {
    lang: 'en',
    brand: 'PrepMate',
    greeting: (name) => (name ? `Hi ${name},` : 'Hi,'),
    signature: 'The PrepMate team',
    buttonFallback: 'If the button does not work, copy this link into your browser:',
    footer: (operator) =>
      `PrepMate is an exam preparation app run by ${operator.name}. Questions? Write to ${operator.email}.`,
    automated: 'This is an automatic message. Replies are not read.',

    verifyEmail: {
      subject: 'Confirm your email address for PrepMate',
      intro: 'Thanks for creating a PrepMate account. Please confirm that this email address is yours.',
      button: 'Confirm my email',
      expiry: (hours) => `The link works for ${hours} hours and only once.`,
      ignore: 'If you did not create a PrepMate account, you can ignore this email. Nobody can use it without access to this inbox.',
    },
    verifyNewEmail: {
      subject: 'Confirm your new email address for PrepMate',
      intro: (email) => `You asked to change the email address of your PrepMate account to ${email}. Please confirm it.`,
      button: 'Confirm new email',
      expiry: (hours) => `The link works for ${hours} hours and only once. Until then, your account keeps its old address.`,
      ignore: 'If you did not ask for this, ignore this email and nothing will change.',
    },
    emailChangeNotice: {
      subject: 'Your PrepMate email address is about to change',
      intro: (email) =>
        `Someone signed in to your PrepMate account asked to change its email address to ${email}. The change happens only after the new address is confirmed.`,
      action: 'If this was you, there is nothing to do.',
      warning:
        'If it was not you, log in, cancel the change on your Account page and change your password. If you cannot log in, use "Forgot password?" on the login page.',
    },
    passwordReset: {
      subject: 'Reset your PrepMate password',
      intro: 'We received a request to reset the password of your PrepMate account.',
      button: 'Choose a new password',
      expiry: (minutes) => `The link works for ${minutes} minutes and only once. After the reset you will be logged out on all devices.`,
      ignore: 'If you did not ask for this, ignore this email. Your password stays the same.',
    },
    passwordChanged: {
      subject: 'Your PrepMate password was changed',
      intro: 'The password of your PrepMate account was just changed with a reset link. All devices were logged out.',
      warning: (email) =>
        `If you did not do this, reset your password again right away and write to ${email}.`,
    },
  },

  az: {
    lang: 'az',
    brand: 'PrepMate',
    greeting: (name) => (name ? `Salam, ${name}!` : 'Salam!'),
    signature: 'PrepMate komandası',
    buttonFallback: 'Düymə işləmirsə, bu linki brauzerinizə köçürün:',
    footer: (operator) =>
      `PrepMate imtahana hazırlıq tətbiqidir, onu ${operator.name} idarə edir. Suallarınız var? Yazın: ${operator.email}.`,
    automated: 'Bu, avtomatik mesajdır. Cavablar oxunmur.',

    verifyEmail: {
      subject: 'PrepMate üçün e-poçt ünvanınızı təsdiqləyin',
      intro: 'PrepMate hesabı yaratdığınız üçün təşəkkür edirik. Bu e-poçt ünvanının sizə məxsus olduğunu təsdiqləyin.',
      button: 'E-poçtumu təsdiqləyin',
      expiry: (hours) => `Link ${hours} saat və yalnız bir dəfə işləyir.`,
      ignore: 'PrepMate hesabı yaratmamısınızsa, bu məktuba əhəmiyyət verməyin. Bu poçt qutusuna girişi olmayan heç kim ondan istifadə edə bilməz.',
    },
    verifyNewEmail: {
      subject: 'PrepMate üçün yeni e-poçt ünvanınızı təsdiqləyin',
      intro: (email) => `PrepMate hesabınızın e-poçt ünvanını dəyişmək istəmisiniz. Yeni ünvan: ${email}. Onu təsdiqləyin.`,
      button: 'Yeni e-poçtu təsdiqləyin',
      expiry: (hours) => `Link ${hours} saat və yalnız bir dəfə işləyir. O vaxta qədər hesabınızda köhnə ünvan qalır.`,
      ignore: 'Bunu siz istəməmisinizsə, məktuba əhəmiyyət verməyin, heç nə dəyişməyəcək.',
    },
    emailChangeNotice: {
      subject: 'PrepMate hesabınızın e-poçt ünvanı dəyişmək üzrədir',
      intro: (email) =>
        `PrepMate hesabınıza daxil olmuş biri e-poçt ünvanının dəyişdirilməsini istədi. Yeni ünvan: ${email}. Dəyişiklik yalnız yeni ünvan təsdiqləndikdən sonra baş verir.`,
      action: 'Bunu siz etmisinizsə, heç nə etmək lazım deyil.',
      warning:
        'Siz etməmisinizsə, daxil olun, Hesab səhifəsində dəyişikliyi ləğv edin və parolunuzu dəyişin. Daxil ola bilmirsinizsə, giriş səhifəsindəki “Parolu unutmusunuz?” linkindən istifadə edin.',
    },
    passwordReset: {
      subject: 'PrepMate parolunuzu yeniləyin',
      intro: 'PrepMate hesabınızın parolunu yeniləmək üçün sorğu aldıq.',
      button: 'Yeni parol seçin',
      expiry: (minutes) => `Link ${minutes} dəqiqə və yalnız bir dəfə işləyir. Parol yeniləndikdən sonra bütün cihazlarda hesabdan çıxarılacaqsınız.`,
      ignore: 'Bunu siz istəməmisinizsə, məktuba əhəmiyyət verməyin. Parolunuz dəyişmir.',
    },
    passwordChanged: {
      subject: 'PrepMate parolunuz dəyişdirildi',
      intro: 'PrepMate hesabınızın parolu indicə yeniləmə linki ilə dəyişdirildi. Bütün cihazlarda hesabdan çıxış edildi.',
      warning: (email) => `Bunu siz etməmisinizsə, dərhal parolunuzu yenidən dəyişin və bizə yazın: ${email}.`,
    },
  },

  tr: {
    lang: 'tr',
    brand: 'PrepMate',
    greeting: (name) => (name ? `Merhaba ${name},` : 'Merhaba,'),
    signature: 'PrepMate ekibi',
    buttonFallback: 'Düğme çalışmazsa bu bağlantıyı tarayıcınıza kopyalayın:',
    footer: (operator) =>
      `PrepMate, ${operator.name} tarafından işletilen bir sınav hazırlık uygulamasıdır. Sorularınız için: ${operator.email}.`,
    automated: 'Bu otomatik bir iletidir. Yanıtlar okunmaz.',

    verifyEmail: {
      subject: 'PrepMate için e-posta adresinizi onaylayın',
      intro: 'PrepMate hesabı oluşturduğunuz için teşekkürler. Lütfen bu e-posta adresinin size ait olduğunu onaylayın.',
      button: 'E-postamı onayla',
      expiry: (hours) => `Bağlantı ${hours} saat boyunca ve yalnızca bir kez çalışır.`,
      ignore: 'PrepMate hesabı oluşturmadıysanız bu e-postayı dikkate almayın. Bu gelen kutusuna erişimi olmayan kimse onu kullanamaz.',
    },
    verifyNewEmail: {
      subject: 'PrepMate için yeni e-posta adresinizi onaylayın',
      intro: (email) => `PrepMate hesabınızın e-posta adresini değiştirmek istediniz. Yeni adres: ${email}. Lütfen onaylayın.`,
      button: 'Yeni e-postayı onayla',
      expiry: (hours) => `Bağlantı ${hours} saat boyunca ve yalnızca bir kez çalışır. O zamana kadar hesabınızda eski adres kalır.`,
      ignore: 'Bunu siz istemediyseniz bu e-postayı dikkate almayın; hiçbir şey değişmez.',
    },
    emailChangeNotice: {
      subject: 'PrepMate e-posta adresiniz değişmek üzere',
      intro: (email) =>
        `PrepMate hesabınıza giriş yapmış biri e-posta adresinin değiştirilmesini istedi. Yeni adres: ${email}. Değişiklik ancak yeni adres onaylandıktan sonra gerçekleşir.`,
      action: 'Bunu siz yaptıysanız yapmanız gereken bir şey yok.',
      warning:
        'Siz yapmadıysanız giriş yapın, Hesap sayfanızdan değişikliği iptal edin ve parolanızı değiştirin. Giriş yapamıyorsanız giriş sayfasındaki “Parolanızı mı unuttunuz?” bağlantısını kullanın.',
    },
    passwordReset: {
      subject: 'PrepMate parolanızı sıfırlayın',
      intro: 'PrepMate hesabınızın parolasını sıfırlamak için bir istek aldık.',
      button: 'Yeni bir parola seç',
      expiry: (minutes) => `Bağlantı ${minutes} dakika boyunca ve yalnızca bir kez çalışır. Sıfırladıktan sonra tüm cihazlarda oturumunuz kapatılır.`,
      ignore: 'Bunu siz istemediyseniz bu e-postayı dikkate almayın. Parolanız aynı kalır.',
    },
    passwordChanged: {
      subject: 'PrepMate parolanız değiştirildi',
      intro: 'PrepMate hesabınızın parolası az önce bir sıfırlama bağlantısıyla değiştirildi. Tüm cihazlarda oturum kapatıldı.',
      warning: (email) => `Bunu siz yapmadıysanız parolanızı hemen yeniden sıfırlayın ve şu adrese yazın: ${email}.`,
    },
  },

  lt: {
    lang: 'lt',
    brand: 'PrepMate',
    // No name form is inflected: Lithuanian names would need the vocative case.
    greeting: (name) => (name ? `Sveiki, ${name},` : 'Sveiki,'),
    signature: '„PrepMate“ komanda',
    buttonFallback: 'Jei mygtukas neveikia, nukopijuokite šią nuorodą į naršyklę:',
    footer: (operator) =>
      `„PrepMate“ yra pasirengimo egzaminams programa, kurią valdo ${operator.name}. Turite klausimų? Rašykite ${operator.email}.`,
    automated: 'Tai automatinis pranešimas. Atsakymai neskaitomi.',

    verifyEmail: {
      subject: 'Patvirtinkite savo el. pašto adresą „PrepMate“ paskyrai',
      intro: 'Dėkojame, kad susikūrėte „PrepMate“ paskyrą. Patvirtinkite, kad šis el. pašto adresas yra jūsų.',
      button: 'Patvirtinti el. paštą',
      expiry: (hours) => `Nuoroda galioja ${hours} val. ir tik vieną kartą.`,
      ignore: 'Jei „PrepMate“ paskyros nekūrėte, į šį laišką nekreipkite dėmesio. Be prieigos prie šios pašto dėžutės ja niekas negali pasinaudoti.',
    },
    verifyNewEmail: {
      subject: 'Patvirtinkite naują „PrepMate“ el. pašto adresą',
      intro: (email) => `Paprašėte pakeisti „PrepMate“ paskyros el. pašto adresą. Naujas adresas: ${email}. Patvirtinkite jį.`,
      button: 'Patvirtinti naują el. paštą',
      expiry: (hours) => `Nuoroda galioja ${hours} val. ir tik vieną kartą. Iki tol paskyroje lieka senasis adresas.`,
      ignore: 'Jei to neprašėte, į šį laišką nekreipkite dėmesio — niekas nepasikeis.',
    },
    emailChangeNotice: {
      subject: 'Jūsų „PrepMate“ el. pašto adresas netrukus pasikeis',
      intro: (email) =>
        `Prie jūsų „PrepMate“ paskyros prisijungęs asmuo paprašė pakeisti el. pašto adresą. Naujas adresas: ${email}. Pakeitimas įvyks tik patvirtinus naują adresą.`,
      action: 'Jei tai buvote jūs, nieko daryti nereikia.',
      warning:
        'Jei tai buvote ne jūs, prisijunkite, paskyros puslapyje atšaukite keitimą ir pakeiskite slaptažodį. Jei prisijungti negalite, prisijungimo puslapyje pasirinkite „Pamiršote slaptažodį?“.',
    },
    passwordReset: {
      subject: 'Atkurkite „PrepMate“ slaptažodį',
      intro: 'Gavome prašymą iš naujo nustatyti jūsų „PrepMate“ paskyros slaptažodį.',
      button: 'Pasirinkti naują slaptažodį',
      expiry: (minutes) => `Nuoroda galioja ${minutes} min. ir tik vieną kartą. Pakeitus slaptažodį, būsite atjungti visuose įrenginiuose.`,
      ignore: 'Jei to neprašėte, į šį laišką nekreipkite dėmesio. Slaptažodis liks toks pat.',
    },
    passwordChanged: {
      subject: 'Jūsų „PrepMate“ slaptažodis pakeistas',
      intro: 'Jūsų „PrepMate“ paskyros slaptažodis ką tik pakeistas naudojant atkūrimo nuorodą. Visi įrenginiai atjungti.',
      warning: (email) => `Jei tai padarėte ne jūs, nedelsdami dar kartą pakeiskite slaptažodį ir parašykite ${email}.`,
    },
  },
});

export const strings = (locale = DEFAULT_LOCALE) => STRINGS[locale] ?? STRINGS[DEFAULT_LOCALE];

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

// Brand colours (light theme tokens of the client, see client/src/styles/_theme.scss).
const C = {
  paper: '#f7f4ee',
  surface: '#ffffff',
  border: '#e4ded3',
  ink: '#1f1d47',
  text: '#1b1a2e',
  muted: '#545169',
  accent: '#e0893c',
  onInk: '#f4efe6',
  warningBg: '#fdf1d8',
  warningText: '#835200',
};
const FONT = "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const paragraph = (text, style = '') =>
  `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:${C.text};${style}">${escapeHtml(text)}</p>`;

const button = (href, label) => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px">
  <tr><td style="border-radius:10px;background:${C.ink}">
    <a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:16px;font-weight:600;color:${C.onInk};text-decoration:none;border-radius:10px">${escapeHtml(label)}</a>
  </td></tr>
</table>`;

const warningBox = (text) =>
  `<p style="margin:0 0 16px;padding:12px 14px;border-radius:8px;background:${C.warningBg};font-size:15px;line-height:1.5;color:${C.warningText}">${escapeHtml(text)}</p>`;

/** Wraps body blocks in the brand layout (600 px card on paper, ink header with the wordmark). */
const layout = ({ s, operator, preheader, blocks }) => `<!DOCTYPE html>
<html lang="${s.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(s.brand)}</title>
</head>
<body style="margin:0;padding:0;background:${C.paper};font-family:${FONT}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.paper}">
  <tr><td align="center" style="padding:32px 16px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:${C.surface};border:1px solid ${C.border};border-radius:16px;overflow:hidden">
      <tr><td style="background:${C.ink};padding:20px 28px">
        <span style="font-family:Georgia, 'Times New Roman', serif;font-size:22px;font-weight:700;color:${C.onInk}">${escapeHtml(s.brand)}</span><span style="display:inline-block;width:8px;height:8px;margin-left:4px;border-radius:50%;background:${C.accent}"></span>
      </td></tr>
      <tr><td style="padding:28px 28px 8px;font-family:${FONT}">
        ${blocks.join('\n        ')}
        ${paragraph(s.signature, `color:${C.muted}`)}
      </td></tr>
      <tr><td style="padding:16px 28px 24px;border-top:1px solid ${C.border};font-family:${FONT}">
        <p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:${C.muted}">${escapeHtml(s.footer(operator))}</p>
        <p style="margin:0;font-size:13px;line-height:1.5;color:${C.muted}">${escapeHtml(s.automated)}</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

const linkFallback = (s, link) =>
  `<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:${C.muted}">${escapeHtml(s.buttonFallback)}<br><a href="${escapeHtml(link)}" style="color:${C.ink};word-break:break-all">${escapeHtml(link)}</a></p>`;

const textBody = (s, lines) => [...lines, '', s.signature, '', '--', s.footer(s.__operator), s.automated].join('\n');

const build = ({ s, operator, subject, preheader, blocks, lines, link = null }) => {
  const withOperator = { ...s, __operator: operator };
  return {
    subject,
    link,
    text: textBody(withOperator, lines),
    html: layout({ s, operator, preheader, blocks }),
  };
};

/** Verification of the account's address (registration / resend) or of a new address (email change). */
export function verifyEmailMail({ name, link, hours, newEmail = null, operator, locale }) {
  const s = strings(locale);
  const t = newEmail ? s.verifyNewEmail : s.verifyEmail;
  const intro = newEmail ? t.intro(newEmail) : t.intro;
  return build({
    s,
    operator,
    link,
    subject: t.subject,
    preheader: intro,
    blocks: [paragraph(s.greeting(name)), paragraph(intro), button(link, t.button), paragraph(t.expiry(hours)), linkFallback(s, link), paragraph(t.ignore, `color:${C.muted};font-size:14px`)],
    lines: [s.greeting(name), '', intro, '', `${t.button}: ${link}`, '', t.expiry(hours), '', t.ignore],
  });
}

/** Sent to the OLD address when an email change is requested. */
export function emailChangeNoticeMail({ name, newEmail, operator, locale }) {
  const s = strings(locale);
  const t = s.emailChangeNotice;
  return build({
    s,
    operator,
    subject: t.subject,
    preheader: t.intro(newEmail),
    blocks: [paragraph(s.greeting(name)), paragraph(t.intro(newEmail)), paragraph(t.action), warningBox(t.warning)],
    lines: [s.greeting(name), '', t.intro(newEmail), '', t.action, '', t.warning],
  });
}

export function passwordResetMail({ name, link, minutes, operator, locale }) {
  const s = strings(locale);
  const t = s.passwordReset;
  return build({
    s,
    operator,
    link,
    subject: t.subject,
    preheader: t.intro,
    blocks: [paragraph(s.greeting(name)), paragraph(t.intro), button(link, t.button), paragraph(t.expiry(minutes)), linkFallback(s, link), paragraph(t.ignore, `color:${C.muted};font-size:14px`)],
    lines: [s.greeting(name), '', t.intro, '', `${t.button}: ${link}`, '', t.expiry(minutes), '', t.ignore],
  });
}

export function passwordChangedMail({ name, operator, locale }) {
  const s = strings(locale);
  const t = s.passwordChanged;
  return build({
    s,
    operator,
    subject: t.subject,
    preheader: t.intro,
    blocks: [paragraph(s.greeting(name)), paragraph(t.intro), warningBox(t.warning(operator.email))],
    lines: [s.greeting(name), '', t.intro, '', t.warning(operator.email)],
  });
}
