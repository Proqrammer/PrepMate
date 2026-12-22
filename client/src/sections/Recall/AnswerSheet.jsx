import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { SpellCheck } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useT } from '@/i18n';
import { AnswerTools } from './AnswerTools';
import { joinAnswer } from './answerFiles';
import { MAX_ANSWER } from './recallLogic';
import styles from './Recall.module.scss';

/** Ruled sheet for the answer from memory. `onCheck()` compares it, `onBlank()` means "I can't answer this yet". */
export function AnswerSheet({ text, onChange, onCheck, onBlank }) {
  const t = useT();
  const id = useId();
  const field = useRef(null);
  const [problem, setProblem] = useState(null); // 'empty' | 'long'
  const [busy, setBusy] = useState(false); // a recording or photo is on its way

  // The text arrives later, and the student may have typed in the meantime.
  const latest = useRef({ text, onChange });
  useEffect(() => {
    latest.current = { text, onChange };
  });
  const addText = useCallback((added) => {
    setProblem(null);
    latest.current.onChange(joinAnswer(latest.current.text, added));
  }, []);

  const check = () => {
    const length = text.trim().length;
    if (length && length <= MAX_ANSWER) return onCheck();
    setProblem(length ? 'long' : 'empty');
    field.current?.focus();
    return undefined;
  };

  return (
    <div className={styles.answer}>
      <label htmlFor={id} className={styles.answerLabel}>
        {t('recall.sheet.label')}
      </label>
      <textarea
        ref={field}
        id={id}
        className={styles.lines}
        value={text}
        placeholder={t('recall.sheet.placeholder')}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
        onChange={(event) => {
          setProblem(null);
          onChange(event.target.value);
        }}
      />
      {problem && (
        <p id={`${id}-problem`} className={styles.problem} role="alert">
          {problem === 'long' ? t('recall.sheet.tooLong', { limit: MAX_ANSWER }) : t('recall.sheet.empty')}
        </p>
      )}
      <AnswerTools onText={addText} onBusy={setBusy} />
      <div className={styles.actions}>
        <Button size="lg" icon={SpellCheck} onClick={check} disabled={busy}>
          {t('recall.sheet.check')}
        </Button>
        <Button size="lg" variant="secondary" onClick={onBlank} disabled={busy}>
          {t('recall.sheet.blank')}
        </Button>
      </div>
    </div>
  );
}
