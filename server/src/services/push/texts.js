/** Words of the notifications, in the interface languages (`preferences.uiLanguage`). */
export const PUSH_TEXTS = Object.freeze({
  en: {
    title: 'Time to study',
    questions: ({ count, course }) => `${course}: ${count} ${count === 1 ? 'question' : 'questions'} left today.`,
    tomorrow: ({ course }) => `${course}: the exam is tomorrow. See what is still open.`,
    today: ({ course }) => `${course}: the exam is today. Good luck!`,
    goal: () => 'Today’s goal is not reached yet.',
    testTitle: 'PrepMate',
    test: () => 'Reminders reach this device.',
  },
  az: {
    title: 'Dərs vaxtıdır',
    questions: ({ count, course }) => `${course}: bu gün ${count} sual qalıb.`,
    tomorrow: ({ course }) => `${course}: imtahan sabahdır. Nəyin açıq qaldığına baxın.`,
    today: ({ course }) => `${course}: imtahan bu gündür. Uğurlar!`,
    goal: () => 'Bugünkü hədəfə hələ çatmamısınız.',
    testTitle: 'PrepMate',
    test: () => 'Xatırlatmalar bu cihaza çatır.',
  },
  tr: {
    title: 'Çalışma vakti',
    questions: ({ count, course }) => `${course}: bugün ${count} soru kaldı.`,
    tomorrow: ({ course }) => `${course}: sınav yarın. Nelerin açık kaldığına bakın.`,
    today: ({ course }) => `${course}: sınav bugün. Başarılar!`,
    goal: () => 'Bugünün hedefine henüz ulaşmadınız.',
    testTitle: 'PrepMate',
    test: () => 'Hatırlatıcılar bu cihaza ulaşıyor.',
  },
  lt: {
    title: 'Laikas mokytis',
    questions: ({ count, course }) => `${course}: šiandien liko klausimų: ${count}.`,
    tomorrow: ({ course }) => `${course}: egzaminas rytoj. Pažiūrėkite, kas dar liko.`,
    today: ({ course }) => `${course}: egzaminas šiandien. Sėkmės!`,
    goal: () => 'Šiandienos tikslas dar nepasiektas.',
    testTitle: 'PrepMate',
    test: () => 'Priminimai pasiekia šį įrenginį.',
  },
});

export const textsFor = (language) => PUSH_TEXTS[language] ?? PUSH_TEXTS.en;
