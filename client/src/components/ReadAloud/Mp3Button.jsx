import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { cancelMp3, fetchMp3, getMp3, startMp3 } from '@/services/speech.service';
import { useToast } from '@/hooks/useToast';
import { getErrorMessage } from '@/utils/errors';
import { formatPercent, useT } from '@/i18n';
import styles from './ReadAloudControls.module.scss';

const POLL_MS = 1500;
const fileName = (title) => `${title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'PrepMate'}.mp3`;

/** Saves a text as an MP3 file. Only for the natural voices: the browser's own cannot be recorded. */
export function Mp3Button({ player, title }) {
  const t = useT();
  const toast = useToast();
  const [progress, setProgress] = useState(null); // 0..1 while the file is made
  const job = useRef(null); // { id, abort }

  const cancel = () => {
    const running = job.current;
    job.current = null;
    setProgress(null);
    if (!running) return;
    running.abort.abort();
    if (running.id) cancelMp3(running.id).catch(() => {});
  };
  useEffect(
    () => () => {
      const running = job.current;
      job.current = null;
      running?.abort.abort();
      if (running?.id) cancelMp3(running.id).catch(() => {});
    },
    [],
  );

  const parts = player.queue.map(({ text, lang }) => ({ text, voice: player.pickFor(lang).voice }));
  if (!parts.length || parts.some(({ voice }) => !voice?.mp3)) return null;

  const make = async () => {
    const mine = { id: null, abort: new AbortController() };
    job.current = mine;
    setProgress(0);
    try {
      let state = await startMp3(parts.map(({ text, voice }) => ({ text, voiceId: voice.id })), { signal: mine.abort.signal });
      mine.id = state.id;
      while (job.current === mine && state.status === 'running') {
        setProgress(state.done / state.total);
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        if (job.current === mine) state = await getMp3(mine.id, { signal: mine.abort.signal });
      }
      if (job.current !== mine) {
        cancelMp3(mine.id).catch(() => {}); // left before the server had answered
        return;
      }
      if (state.status !== 'ready') throw new Error(t('readAloud.mp3Failed'));
      const url = URL.createObjectURL(await fetchMp3(mine.id, { signal: mine.abort.signal }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName(title);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      if (job.current === mine) toast.error(getErrorMessage(error, t('readAloud.mp3Failed')));
    }
    if (job.current === mine) {
      job.current = null;
      setProgress(null);
    }
  };

  if (progress === null) {
    return (
      <Button variant="ghost" size="sm" icon={Download} onClick={make} data-tip={t('readAloud.mp3Hint')} aria-description={t('readAloud.mp3Hint')}>
        {t('readAloud.mp3')}
      </Button>
    );
  }
  return (
    <span className={styles.mp3}>
      <span role="status">{t('readAloud.mp3Making', { percent: formatPercent(progress) })}</span>
      <Button variant="ghost" size="sm" iconOnly icon={X} onClick={cancel}>
        {t('common.cancel')}
      </Button>
    </span>
  );
}
