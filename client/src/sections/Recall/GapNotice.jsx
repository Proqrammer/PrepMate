import { useState } from 'react';
import { Copy, FileQuestion, Upload } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useT } from '@/i18n';
import styles from './Recall.module.scss';

/** The slides do not cover the question: say so, and offer the two things that help. */
export function GapNotice({ question, course, answer }) {
  const t = useT();
  const [copied, setCopied] = useState(null); // null | true | false (could not copy: the text is shown to copy by hand)
  const message = t('recall.gap.message', { question: question.text });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={styles.gapNotice}>
      <div className={styles.gapHead}>
        <FileQuestion aria-hidden="true" />
        <div>
          <p className={styles.gapTitle}>{t('recall.gap.title')}</p>
          <p>{course.hasMaterials ? t('recall.gap.looked') : t('recall.gap.noFiles')}</p>
        </div>
      </div>
      <p>{t('recall.gap.advice')}</p>
      <div className={styles.actions}>
        <Button size="lg" icon={Upload} to={`/setup?subject=${question.subjectId}`}>
          {t('recall.gap.addFile')}
        </Button>
        <Button size="lg" variant="secondary" icon={Copy} onClick={copy}>
          {t('recall.gap.copy')}
        </Button>
      </div>
      <div role="status">
        {copied !== null && (
          <div className={styles.copied}>
            <p className={styles.soft}>{copied ? t('recall.gap.copied') : t('recall.gap.copyFailed')}</p>
            <p>{message}</p>
          </div>
        )}
      </div>
      {answer && (
        <section>
          <h3 className={styles.blockTitle}>{t('recall.compare.yours')}</h3>
          <p className={styles.mine}>{answer}</p>
        </section>
      )}
    </div>
  );
}
