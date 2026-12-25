import { normalizeLanguage } from '../ai/languages.js';

/** The fixed lines below a grade of the local AI. `local/translateFixed.js` finds them again in stored feedback. */
export const GRADE_TEXTS = Object.freeze({
  en: {
    gradedOnline: 'Graded by an online AI ({model}). Check it against the model answer.',
    gradedBy: 'Graded by the local AI on this computer ({model}). Check it against the model answer.',
    mixedUp: 'It looks like you mixed up {names}: what you write about one belongs to the other. Compare your answer with the model answer.',
  },
  az: {
    gradedOnline: 'Onlayn süni intellekt ({model}) tərəfindən qiymətləndirildi. Nümunə cavabla müqayisə edin.',
    gradedBy: 'Bu kompüterdəki lokal süni intellekt ({model}) tərəfindən qiymətləndirildi. Nümunə cavabla müqayisə edin.',
    mixedUp: 'Görünür, bunları qarışdırmısınız: {names}. Biri haqqında yazdığınız digərinə aiddir. Cavabınızı nümunə cavabla müqayisə edin.',
  },
  tr: {
    gradedOnline: 'Çevrimiçi yapay zekâ ({model}) tarafından puanlandı. Örnek cevapla karşılaştırın.',
    gradedBy: 'Bu bilgisayardaki yerel yapay zekâ ({model}) tarafından puanlandı. Örnek cevapla karşılaştırın.',
    mixedUp: 'Görünüşe göre şunları karıştırdınız: {names}. Biri hakkında yazdığınız diğerine ait. Cevabınızı örnek cevapla karşılaştırın.',
  },
  lt: {
    gradedOnline: 'Įvertino internetinis DI ({model}). Palyginkite su pavyzdiniu atsakymu.',
    gradedBy: 'Įvertino vietinis DI šiame kompiuteryje ({model}). Palyginkite su pavyzdiniu atsakymu.',
    mixedUp: 'Atrodo, kad supainiojote: {names}. Tai, ką rašote apie vieną, tinka kitam. Palyginkite savo atsakymą su pavyzdiniu.',
  },
  ru: {
    gradedOnline: 'Оценено онлайн-ИИ ({model}). Сверьте с образцовым ответом.',
    gradedBy: 'Оценено локальным ИИ на этом компьютере ({model}). Сверьте с образцовым ответом.',
    mixedUp: 'Похоже, вы перепутали: {names}. То, что вы пишете об одном, относится к другому. Сравните ответ с образцовым.',
  },
});

export const gradeText = (language, key, vars) => {
  const texts = GRADE_TEXTS[normalizeLanguage(language)] ?? GRADE_TEXTS.en;
  return texts[key].replace(/\{(\w+)\}/g, (_, name) => vars[name]);
};
