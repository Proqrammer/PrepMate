import { useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { recordAttempt } from '@/services/progress.service';
import { t, useT } from '@/i18n';
import styles from './SelfCheck.module.scss';

const OPTIONS = [
  { value: 'knew', get label() { return t('setPractice.self.knew'); }, get saved() { return t('questions.selfSaved.knew'); } },
  { value: 'partly', get label() { return t('setPractice.self.partly'); }, get saved() { return t('questions.selfSaved.partly'); } },
  { value: 'missed', get label() { return t('setPractice.self.missed'); }, get saved() { return t('questions.selfSaved.missed'); } },
];

/** "How did you do?" after revealing an open question's model answer; counts towards topic mastery. */
export function SelfCheck({ questionId }) {
  const t = useT();
  const [saved, setSaved] = useState(null);
  const [pending, setPending] = useState(null);
  const [failed, setFailed] = useState(false);

  const choose = async (value) => {
    setPending(value);
    setFailed(false);
    try {
      await recordAttempt(questionId, { selfAssessment: value });
      setSaved(value);
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  };

  if (saved) {
    return (
      <p className={styles.saved} role="status">
        <CircleCheck aria-hidden="true" /> {OPTIONS.find((o) => o.value === saved).saved}
      </p>
    );
  }
  return (
    <div className={styles.wrap} role="group" aria-label={t('questions.compareLabel')}>
      <p className={styles.label}>{t('questions.compare')}</p>
      <div className={styles.buttons}>
        {OPTIONS.map((option) => (
          <Button
            key={option.value}
            size="sm"
            variant="secondary"
            loading={pending === option.value}
            disabled={pending !== null}
            onClick={() => choose(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      {failed && <p className={styles.error}>{t('questions.saveFailed')}</p>}
    </div>
  );
}
