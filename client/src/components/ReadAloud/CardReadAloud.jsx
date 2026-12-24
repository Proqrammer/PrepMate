import { useEffect, useMemo } from 'react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { useReadAloud } from '@/hooks/useReadAloud';
import { useReadAloudDoc } from '@/hooks/useReadAloudDoc';
import { textSegments } from '@/readAloud/segments';
import { ReadAloudControls } from './ReadAloudControls';
import { useT } from '@/i18n';
import styles from './CardReadAloud.module.scss';

/** Starts reading `doc` when auto-read is on (a new card, or its answer revealed). */
function AutoRead({ id, segments, enabled }) {
  const { controller, doc, voicesStatus } = useReadAloudDoc({ id, segments });
  const ready = voicesStatus === 'ready';
  useEffect(() => {
    if (enabled && ready && doc.queue.length) controller?.play(doc);
  }, [enabled, ready, controller, doc]);
  return null;
}

/**
 * R3-B: read-aloud in flashcard review — a button for the side on screen (question, then answer)
 * and the "read cards aloud automatically" switch (saved in the read-aloud preferences).
 */
export function CardReadAloud({ card, revealed }) {
  const t = useT();
  const { settings, setAutoReadCards, voicesStatus } = useReadAloud();
  const side = revealed ? 'back' : 'front';
  const id = `card:${card.id}:${side}`;
  const segments = useMemo(
    () => (revealed ? textSegments(t('readAloud.cardAnswer'), card.back, 'back') : textSegments(t('readAloud.cardQuestion'), card.front, 'front')),
    [revealed, card.front, card.back, t],
  );
  const unavailable = voicesStatus === 'unsupported' || voicesStatus === 'none';
  return (
    <div className={styles.row} data-read-aloud-skip>
      <ReadAloudControls id={id} segments={segments} variant="compact" label={revealed ? t('readAloud.readAnswer') : t('readAloud.readQuestion')} />
      <label className={styles.auto}>
        <Checkbox checked={Boolean(settings.autoReadCards)} onChange={(event) => setAutoReadCards(event.target.checked)} disabled={unavailable} />
        <span>{t('readAloud.autoRead')}</span>
      </label>
      <AutoRead key={id} id={id} segments={segments} enabled={Boolean(settings.autoReadCards) && !unavailable} />
    </div>
  );
}
