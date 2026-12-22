import { useId, useState } from 'react';
import { ChevronsRight, Headphones, Pause, Play, Settings2, SkipBack, SkipForward, Square, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Select } from '@/components/Select/Select';
import { Mp3Button } from './Mp3Button';
import { useReadAloudDoc } from '@/hooks/useReadAloudDoc';
import { LANG_NAMES } from '@/readAloud/language';
import { RATES, describeVoice, fallbackNote, rateLabel, voicesFor } from '@/readAloud/voices';
import { cx } from '@/utils/cx';
import { t, useT } from '@/i18n';
import styles from './ReadAloudControls.module.scss';


const UNAVAILABLE = {
  get unsupported() { return t('readAloud.unsupported'); },
  get none() { return t('readAloud.noVoices'); },
};

/** The words of the current chunk with the spoken word marked (boundary events where the browser sends them). */
function Caption({ text, charIndex, charLength }) {
  if (!charLength) return <span>{text}</span>;
  return (
    <>
      {text.slice(0, charIndex)}
      <mark className={styles.word}>{text.slice(charIndex, charIndex + charLength)}</mark>
      {text.slice(charIndex + charLength)}
    </>
  );
}

/** Speed and voice for the text's language. */
export function VoiceSettings({ lang, player, idPrefix }) {
  const t = useT();
  const { voices, settings, pickFor, setRate, setVoice } = player;
  const own = voicesFor(voices, lang);
  const pick = pickFor(lang);
  const key = `voice${lang[0].toUpperCase()}${lang.slice(1)}`;
  const note = fallbackNote(lang, pick);
  return (
    <div className={styles.settings}>
      <Select id={`${idPrefix}-rate`} label={t('readAloud.speed')} size="sm" value={settings.rate} onChange={(event) => setRate(Number(event.target.value))} options={RATES.map((rate) => ({ value: rate, label: rateLabel(rate) }))} />
      <Select
        id={`${idPrefix}-voice`}
        label={t('readAloud.voiceFor', { language: LANG_NAMES[lang] ?? lang })}
        size="sm"
        value={own.some((voice) => voice.voiceURI === settings[key]) ? settings[key] : ''}
        onChange={(event) => setVoice(lang, event.target.value)}
        disabled={!own.length}
        options={[
          { value: '', label: pick.voice ? t('readAloud.automaticVoice', { voice: pick.voice.name }) : t('readAloud.automatic') },
          ...own.map((voice) => ({ value: voice.voiceURI, label: describeVoice(voice) })),
        ]}
      />
      {note && <p className={styles.note}>{note}</p>}
    </div>
  );
}

/**
 * R3-B read-aloud player for one document.
 * variant 'bar': full player (notes, glossary); 'compact': one button (+ pause/stop while reading).
 * `mp3Title`: also offers the text as an MP3 with this name. `segments` = [{ id, label, text }]; `containerRef` highlights the sentence being read in that element.
 */
export function ReadAloudControls({ id, segments, containerRef, variant = 'bar', label = t('readAloud.listen'), title, lang, mp3Title, className }) {
  const t = useT();
  const player = useReadAloudDoc({ id, segments, containerRef, lang });
  const { active, state, voicesStatus, queue, lang: docLang } = player;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const idPrefix = useId();
  const unavailable = UNAVAILABLE[voicesStatus];
  const empty = queue.length === 0;
  const playing = active && state.status === 'playing';
  const status = active ? (playing ? (state.waiting ? t('readAloud.preparing') : t('readAloud.readingAloud')) : t('readAloud.paused')) : state.error && state.docId === null ? state.error : '';

  if (variant === 'compact') {
    return (
      <span className={cx(styles.compact, className)} data-read-aloud-skip>
        <Button
          variant="ghost"
          size="sm"
          icon={unavailable ? VolumeX : active ? (playing ? Pause : Play) : Volume2}
          onClick={player.toggle}
          disabled={Boolean(unavailable) || empty}
          title={unavailable ?? (title ? `${label}: ${title}` : label)}
          aria-label={active ? (playing ? (title ? t('readAloud.pauseReadingOf', { title }) : t('readAloud.pauseReading')) : title ? t('readAloud.resumeReadingOf', { title }) : t('readAloud.resumeReading')) : `${label}${title ? `: ${title}` : ''}`}
        >
          {active ? (playing ? t('readAloud.pause') : t('readAloud.resume')) : label}
        </Button>
        {active && (
          <Button variant="ghost" size="sm" iconOnly icon={Square} onClick={player.stop}>
            {t('readAloud.stopReading')}
          </Button>
        )}
        <span className="visually-hidden" aria-live="polite">
          {status}
        </span>
      </span>
    );
  }

  if (!active) {
    return (
      <div className={cx(styles.idle, className)} data-read-aloud-skip>
        <Button variant="secondary" size="sm" icon={Headphones} onClick={() => player.start(0)} disabled={Boolean(unavailable) || empty}>
          {label}
        </Button>
        {mp3Title && <Mp3Button key={id} player={player} title={mp3Title} />}
        {unavailable && voicesStatus !== 'loading' ? (
          <p className={styles.unavailable} role="note">
            <VolumeX aria-hidden="true" /> {unavailable}
          </p>
        ) : (
          state.error && <p className={styles.error} role="alert">{state.error}</p>
        )}
      </div>
    );
  }

  const item = state.item;
  const sectionCount = new Set(queue.map((entry) => entry.segment)).size;
  return (
    <section className={cx(styles.player, className)} aria-label={t('readAloud.title')} data-read-aloud-skip>
      <div className={styles.head}>
        <p className={styles.where}>
          <Headphones aria-hidden="true" />
          <span>
            {playing ? (state.waiting ? t('readAloud.preparing') : t('readAloud.reading')) : t('readAloud.paused')} · {item?.label}
            <span className={styles.count}>
              {' '}
              · {state.index + 1} / {state.total}
            </span>
          </span>
        </p>
        <Button
          variant="ghost"
          size="sm"
          icon={Settings2}
          aria-expanded={settingsOpen}
          aria-controls={`${idPrefix}-settings`}
          onClick={() => setSettingsOpen((open) => !open)}
        >
          {t('readAloud.voiceAndSpeed')}
        </Button>
      </div>
      <p className={styles.caption} lang={item?.lang}>
        {item && <Caption text={item.text} charIndex={state.charIndex} charLength={state.charLength} />}
      </p>
      <div className={styles.buttons}>
        <Button variant="ghost" size="sm" iconOnly icon={SkipBack} onClick={player.prev} disabled={state.index === 0}>
          {t('readAloud.previousSentence')}
        </Button>
        <Button size="sm" icon={playing ? Pause : Play} onClick={player.toggle} className={styles.main}>
          {playing ? t('readAloud.pause') : t('readAloud.resume')}
        </Button>
        <Button variant="ghost" size="sm" iconOnly icon={SkipForward} onClick={player.next}>
          {t('readAloud.nextSentence')}
        </Button>
        {sectionCount > 1 && (
          <Button variant="ghost" size="sm" iconOnly icon={ChevronsRight} onClick={player.nextSection}>
            {t('readAloud.nextSection')}
          </Button>
        )}
        <Button variant="ghost" size="sm" icon={Square} onClick={player.stop}>
          {t('common.stop')}
        </Button>
        {mp3Title && <Mp3Button key={id} player={player} title={mp3Title} />}
        {state.voice && <span className={styles.voice}>{state.voice.name}</span>}
      </div>
      <div id={`${idPrefix}-settings`} hidden={!settingsOpen}>
        {settingsOpen && <VoiceSettings lang={item?.lang ?? docLang} player={player} idPrefix={idPrefix} />}
      </div>
      <span className="visually-hidden" aria-live="polite">
        {status}
      </span>
    </section>
  );
}
