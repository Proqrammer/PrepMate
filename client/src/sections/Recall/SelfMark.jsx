import { useState } from 'react';
import { Copy, Undo2, Upload } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Fold } from '@/components/Fold/Fold';
import { useT } from '@/i18n';
import styles from './Recall.module.scss';

const MARKS = ['full', 'part', 'none'];

/** A question without a slide to compare with: the student says how it went. Nothing written: only the way on. */
export function SelfMark({ question, answer, saving, error, onMark, onBack, saveLabel }) {
  const t = useT();
  const [copied, setCopied] = useState(null); // null | true | false (could not copy: the text is shown to copy by hand)
  const message = t('recall.self.message', { question: question.text });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={styles.selfMark}>
      <section>
        <h3 className={styles.blockTitle}>{t('recall.compare.yours')}</h3>
        {answer ? <p className={styles.mine}>{answer}</p> : <p className={styles.blank}>{t('recall.self.blank')}</p>}
      </section>
      <section aria-labelledby="self-mark-title">
        <h3 id="self-mark-title" className={styles.blockTitle}>
          {t('recall.self.title')}
        </h3>
        {answer && <p className={styles.hint}>{t('recall.self.text')}</p>}
        <div className={styles.actions}>
          {answer ? (
            MARKS.map((mark) => (
              <Button key={mark} size="lg" variant="secondary" disabled={saving} onClick={() => onMark(mark)}>
                {t(`recall.self.marks.${mark}`)}
              </Button>
            ))
          ) : (
            <Button size="lg" loading={saving} onClick={() => onMark('none')}>
              {saveLabel}
            </Button>
          )}
          <Button size="lg" variant="ghost" icon={Undo2} disabled={saving} onClick={onBack}>
            {t('recall.compare.back')}
          </Button>
        </div>
        {error}
      </section>
      <Fold plain title={t('recall.self.help')}>
        <div className={styles.actions}>
          <Button variant="secondary" icon={Upload} to={`/setup?subject=${question.subjectId}`}>
            {t('recall.self.addFile')}
          </Button>
          <Button variant="secondary" icon={Copy} onClick={copy}>
            {t('recall.self.copy')}
          </Button>
        </div>
        <div role="status">
          {copied !== null && (
            <div className={styles.copied}>
              <p className={styles.soft}>{copied ? t('recall.self.copied') : t('recall.self.copyFailed')}</p>
              <p>{message}</p>
            </div>
          )}
        </div>
      </Fold>
    </div>
  );
}
