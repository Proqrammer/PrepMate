import { useId, useMemo } from 'react';
import { VolumeX } from 'lucide-react';
import { Callout } from '@/components/Callout/Callout';
import { ReadAloudControls } from '@/components/ReadAloud/ReadAloudControls';
import { Select } from '@/components/Select/Select';
import { useReadAloud } from '@/hooks/useReadAloud';
import { LANG_NAMES, SPEECH_LANGS } from '@/readAloud/language';
import { RATES, describeVoice, fallbackNote, rateLabel, voicesFor } from '@/readAloud/voices';
import cardStyles from '@/sections/StudyPreferences/StudyPreferences.module.scss';
import { useT } from '@/i18n';
import styles from './ReadAloudSettings.module.scss';

const SAMPLES = {
  en: 'This is how your notes will sound in English.',
  lt: 'Taip skambės jūsų užrašai lietuviškai.',
  ru: 'Так будут звучать ваши конспекты на русском языке.',
  az: 'Qeydləriniz Azərbaycan dilində belə səslənəcək.',
  tr: 'Notlarınız Türkçe olarak böyle duyulacak.',
};

function LanguageVoice({ lang }) {
  const t = useT();
  const player = useReadAloud();
  const { voices, settings, setVoice, pickFor } = player;
  const id = useId();
  const own = voicesFor(voices, lang);
  const key = `voice${lang[0].toUpperCase()}${lang.slice(1)}`;
  const pick = pickFor(lang);
  const note = fallbackNote(lang, pick);
  const sample = useMemo(() => [{ id: 'sample', label: t('readAloud.settings.sample'), text: SAMPLES[lang] }], [lang, t]);
  return (
    <div className={styles.lang}>
      <label htmlFor={id} className={styles.label}>
        {LANG_NAMES[lang]}
      </label>
      <div className={styles.controls}>
        <Select
          id={id}
          className={styles.voice}
          size="sm"
          value={own.some((v) => v.voiceURI === settings[key]) ? settings[key] : ''}
          onChange={(e) => setVoice(lang, e.target.value)}
          disabled={!own.length}
          options={[
            { value: '', label: pick.voice ? t('readAloud.automaticVoice', { voice: pick.voice.name }) : t('readAloud.automatic') },
            ...own.map((voice) => ({ value: voice.voiceURI, label: describeVoice(voice) })),
          ]}
        />
        <ReadAloudControls id={`sample:${lang}`} segments={sample} lang={lang} variant="compact" label={t('readAloud.settings.try')} title={t('readAloud.voiceFor', { language: LANG_NAMES[lang] })} />
      </div>
      {note && <p className={styles.note}>{note}</p>}
    </div>
  );
}

/** R3-B: Account → Read aloud (speed, voice per language, auto-read in flashcard review). */
export function ReadAloudSettings() {
  const t = useT();
  const { supported, voicesStatus, settings, setRate, setAutoReadCards } = useReadAloud();
  const rateId = useId();
  if (!supported) {
    return (
      <Callout tone="info" icon={VolumeX}>
        {t('readAloud.settings.unsupported')}
      </Callout>
    );
  }
  return (
    <div className={styles.form}>
      {voicesStatus === 'none' && (
        <Callout tone="warning" icon={VolumeX} title={t('readAloud.settings.noVoicesTitle')}>
          {t('readAloud.settings.noVoicesText')}
        </Callout>
      )}
      <div className={styles.row}>
        <Select id={rateId} label={t('readAloud.speed')} size="sm" value={settings.rate} onChange={(e) => setRate(Number(e.target.value))} options={RATES.map((rate) => ({ value: rate, label: rateLabel(rate) }))} />
      </div>
      <fieldset className={styles.voices}>
        <legend className={styles.label}>{t('readAloud.settings.voicePerLanguage')}</legend>
        <p className={styles.help}>
          {t('readAloud.settings.explain')}
        </p>
        {SPEECH_LANGS.map((lang) => (
          <LanguageVoice key={lang} lang={lang} />
        ))}
      </fieldset>
      <label className={styles.check}>
        <input type="checkbox" checked={Boolean(settings.autoReadCards)} onChange={(e) => setAutoReadCards(e.target.checked)} />
        <span>{t('readAloud.settings.autoCards')}</span>
      </label>
    </div>
  );
}

/** The Account page card (same look as the other settings cards). */
export function ReadAloudCard() {
  const t = useT();
  return (
    <section id="read-aloud" className={cardStyles.card} aria-labelledby="read-aloud-title">
      <div className={cardStyles.cardHead}>
        <h2 id="read-aloud-title" className={cardStyles.cardTitle}>
          {t('readAloud.title')}
        </h2>
        <p className={cardStyles.cardText}>{t('readAloud.settings.intro')}</p>
      </div>
      <ReadAloudSettings />
    </section>
  );
}
