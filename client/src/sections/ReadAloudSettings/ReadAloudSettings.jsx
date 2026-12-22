import { useId, useMemo } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { Callout } from '@/components/Callout/Callout';
import { ReadAloudControls } from '@/components/ReadAloud/ReadAloudControls';
import { Select } from '@/components/Select/Select';
import { useReadAloud } from '@/hooks/useReadAloud';
import { LANG_NAMES, SPEECH_LANGS } from '@/readAloud/language';
import { RATES, describeVoice, fallbackNote, rateLabel, voicesFor } from '@/readAloud/voices';
import { SettingBlock, SettingRow, SettingsCard, Switch } from '@/sections/AccountSettings/SettingsCard';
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
    <SettingRow label={LANG_NAMES[lang]} hint={note} htmlFor={id}>
      <div className={styles.controls}>
        <Select
          id={id}
          className={styles.voice}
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
    </SettingRow>
  );
}

/** R3-B: Account → Read aloud (speed, voice per language, auto-read in flashcard review). */
export function ReadAloudSettings() {
  const t = useT();
  const { supported, voicesStatus, settings, setRate, setAutoReadCards } = useReadAloud();
  const id = useId();
  if (!supported) {
    return (
      <SettingBlock>
        <Callout tone="info" icon={VolumeX}>
          {t('readAloud.settings.unsupported')}
        </Callout>
      </SettingBlock>
    );
  }
  return (
    <>
      {voicesStatus === 'none' && (
        <SettingBlock>
          <Callout tone="warning" icon={VolumeX} title={t('readAloud.settings.noVoicesTitle')}>
            {t('readAloud.settings.noVoicesText')}
          </Callout>
        </SettingBlock>
      )}
      <SettingRow inline label={t('readAloud.speed')} htmlFor={`${id}-rate`}>
        <Select id={`${id}-rate`} className={styles.rate} value={settings.rate} onChange={(e) => setRate(Number(e.target.value))} options={RATES.map((rate) => ({ value: rate, label: rateLabel(rate) }))} />
      </SettingRow>
      <SettingRow inline label={t('readAloud.settings.autoCards')} htmlFor={`${id}-auto`}>
        <Switch id={`${id}-auto`} checked={Boolean(settings.autoReadCards)} onChange={(e) => setAutoReadCards(e.target.checked)} />
      </SettingRow>
      <div role="group" aria-labelledby={`${id}-voices`} aria-describedby={`${id}-explain`}>
        <SettingBlock className={styles.voices}>
          <h3 id={`${id}-voices`} className={styles.voicesTitle}>
            {t('readAloud.settings.voicePerLanguage')}
          </h3>
          <p id={`${id}-explain`} className={styles.help}>
            {t('readAloud.settings.explain')}
          </p>
        </SettingBlock>
        {SPEECH_LANGS.map((lang) => (
          <LanguageVoice key={lang} lang={lang} />
        ))}
      </div>
    </>
  );
}

/** The Account page card (same look as the other settings cards). */
export function ReadAloudCard() {
  const t = useT();
  return (
    <SettingsCard id="read-aloud" titleId="read-aloud-title" icon={Volume2} title={t('readAloud.title')} text={t('readAloud.settings.intro')}>
      <ReadAloudSettings />
    </SettingsCard>
  );
}
