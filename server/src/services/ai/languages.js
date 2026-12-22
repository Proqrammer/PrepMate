/** Supported explanation languages (code → English name used in prompts). */
export const LANGUAGES = Object.freeze({
  en: 'English',
  az: 'Azerbaijani',
  lt: 'Lithuanian',
  tr: 'Turkish',
  ru: 'Russian',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  uk: 'Ukrainian',
  pl: 'Polish',
  ar: 'Arabic',
  hi: 'Hindi',
  zh: 'Chinese',
});

/** Label that must precede anything the model adds from general knowledge. */
const SUPPLEMENTARY_LABELS = Object.freeze({
  en: 'Additional explanation (not in your materials)',
  az: 'Əlavə izah (materiallarınızda yoxdur)',
  lt: 'Papildomas paaiškinimas (jūsų medžiagoje nėra)',
  tr: 'Ek açıklama (materyallerinizde yok)',
  ru: 'Дополнительное объяснение (нет в ваших материалах)',
  de: 'Zusätzliche Erklärung (nicht in Ihren Unterlagen)',
  fr: 'Explication supplémentaire (absente de vos documents)',
  es: 'Explicación adicional (no está en tus materiales)',
  uk: 'Додаткове пояснення (немає у ваших матеріалах)',
  pl: 'Dodatkowe wyjaśnienie (brak w Twoich materiałach)',
  ar: 'شرح إضافي (غير موجود في موادك)',
  hi: 'अतिरिक्त व्याख्या (आपकी सामग्री में नहीं)',
  zh: '补充说明（不在你的材料中）',
});

const NO_ANSWER_FEEDBACK = Object.freeze({
  en: 'No answer was given, so the score is 0. Read the model answer below, then try to write your own answer from memory.',
  az: 'Cavab verilmədiyi üçün bal 0-dır. Aşağıdakı nümunə cavabı oxuyun, sonra öz cavabınızı yaddaşdan yazmağa çalışın.',
  tr: 'Cevap verilmediği için puan 0. Aşağıdaki örnek cevabı okuyun, sonra kendi cevabınızı hafızadan yazmayı deneyin.',
  ru: 'Ответ не был дан, поэтому оценка 0. Прочитайте образцовый ответ ниже, а затем попробуйте написать свой ответ по памяти.',
  lt: 'Atsakymas nepateiktas, todėl balas yra 0. Perskaitykite pavyzdinį atsakymą ir pabandykite parašyti savo atsakymą iš atminties.',
});

export const normalizeLanguage = (code) => {
  const value = String(code || '').trim().toLowerCase().slice(0, 2);
  return Object.hasOwn(LANGUAGES, value) ? value : 'en';
};

export const languageName = (code) => LANGUAGES[normalizeLanguage(code)];

export const supplementaryLabel = (code) => SUPPLEMENTARY_LABELS[normalizeLanguage(code)];

export const noAnswerFeedback = (code) => NO_ANSWER_FEEDBACK[normalizeLanguage(code)] || NO_ANSWER_FEEDBACK.en;
