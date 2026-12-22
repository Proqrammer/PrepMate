import { ChevronDown, Languages, Lightbulb, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { useT } from '@/i18n';
import styles from './LocalAi.module.scss';

/**
 * R3-C: under a topic's title — a note when the translated view is shown, and the local AI's
 * "simple explanation" (only from the topic's own sentences; anything else is marked).
 */
export function TopicLocalAi({ topic, translation, view, model }) {
  const t = useT();
  const simple = translation?.has?.simple ? translation.simple ?? [] : [];
  const showNote = view === 'translated' && topic.translated;
  if (!showNote && !simple.length) return null;
  return (
    <div className={styles.topicExtras}>
      {showNote && (
        <p className={styles.translatedNote}>
          <Languages aria-hidden="true" />
          <span>
            {t(model ? 'localAi.topic.translatedBy' : 'localAi.topic.translated', { model })}{topic.translationStale && <strong className={styles.stale}> {t('localAi.topic.outOfDate')}</strong>}
          </span>
        </p>
      )}
      {simple.length > 0 && (
        <details className={styles.simple} open>
          <summary>
            <Lightbulb aria-hidden="true" /> {t('localAi.topic.simple')} <span className={styles.muted}>· {t('localAi.topic.localAi')}</span>{' '}
            {translation.stale?.simple && (
              <Badge tone="warning">
                {t('localAi.topic.stale')}
              </Badge>
            )}
            <ChevronDown className={styles.simpleChevron} aria-hidden="true" />
          </summary>
          <ul className={styles.simpleList}>
            {simple.map((sentence, i) => (
              <li key={`${i}-${sentence.text}`}>
                {sentence.text}
                {!sentence.grounded && (
                  <Badge tone="warning" icon={TriangleAlert} className={styles.notInMaterials}>
                    {t('localAi.topic.notInMaterials')}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
