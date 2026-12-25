import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Undo2 } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useSubjectColour } from '@/hooks/useSubjects';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { recallDraftKey } from '@/pwa/offlineData';
import { getRecallQuestion, saveAttempt } from '@/services/recall.service';
import { cx } from '@/utils/cx';
import { getErrorCode, getErrorMessage, getErrorStatus } from '@/utils/errors';
import { readJSON, removeKey, writeJSON } from '@/utils/storage';
import { useT } from '@/i18n';
import { AnswerSheet } from './AnswerSheet';
import { Compare } from './Compare';
import { attemptOf, restoreDraft, returnsInAfter, toggleTick } from './recallLogic';
import { returnText } from './returnText';
import { SelfMark } from './SelfMark';
import { useHeadingFocus } from './useHeadingFocus';
import { Verdict } from './Verdict';
import styles from './Recall.module.scss';

/**
 * One question from start to end: write from memory, compare with the slides, save. Mount it with a `key` per question.
 * `context`: the coloured head of the sheet. `number`: written in the margin. `saveLabel`: text of the button that saves.
 * `children`: shown next to the sheet, or below it where there is less room.
 * `onSaved(result)` runs after the answer is on the server and may return a promise; the button waits for it.
 * `onRefresh(question)` gets the question again when its ideas were missing or have changed on the server.
 * The draft (text, step and ticks) stays on this device until the server has it.
 */
export function RecallFlow({ question, course, context, number = 0, saveLabel, onSaved, onRefresh, focusAtOnce = false, children }) {
  const t = useT();
  const toast = useToast();
  const { user } = useAuth();
  const colour = useSubjectColour(course.id);
  const ideas = question.ideas ?? [];
  const storageKey = recallDraftKey(user?.id, question.id);
  const [draft, setDraft] = useState(() => restoreDraft(readJSON(storageKey, null), ideas.length));
  const [notCovered, setNotCovered] = useState(false); // the server found out while the question was open
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  const uncovered = notCovered || question.uncovered === true; // no slide to compare with: the student marks the answer
  const { step } = draft;
  const heading = useHeadingFocus(step, focusAtOnce);
  const { answer, ticked } = attemptOf(draft);
  const returnsIn = returnsInAfter({ question, ticked: ticked.length, total: ideas.length, daysLeft: course.daysLeft });

  const update = (changes) => {
    const next = { ...draft, ...changes, total: ideas.length };
    setDraft(next);
    if (next.text || next.step === 'compare') writeJSON(storageKey, next);
    else removeKey(storageKey);
  };

  // Storage can be full or switched off: then only the browser's own question protects the text.
  useEffect(() => {
    if (!draft.text.trim() || readJSON(storageKey, null)?.text === draft.text) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft.text, storageKey]);

  const refresh = async () => {
    const fresh = await getRecallQuestion(question.id);
    setDraft((current) => ({ ...current, ticked: [] })); // the ideas may be others now
    onRefresh(fresh.question);
  };

  /** Runs one request at a time and shows its failure; the text stays where it is. */
  const run = async (action) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      if (getErrorCode(failure) === 'QUESTION_NOT_COVERED') setNotCovered(true);
      else setError(failure);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const save = async (self) => {
    let result;
    try {
      result = await saveAttempt(question.id, { answer, ticked: self ? [] : ticked, self });
    } catch (failure) {
      if (getErrorStatus(failure) === 400) await refresh().catch(() => {}); // the list of ideas has changed
      throw failure;
    }
    removeKey(storageKey);
    if (!self && Number.isInteger(result.returnsIn) && result.returnsIn !== returnsIn) {
      toast.info(t('recall.compare.savedReturn', { when: returnText(result.returnsIn) }));
    }
    await onSaved(result);
  };

  const problem = error && (
    <p className={styles.problem} role="alert">
      {getErrorMessage(error)} {t('recall.compare.notSaved')}
    </p>
  );

  return (
    <div className={cx(styles.layout, step === 'compare' && styles.wide)}>
      <article className={styles.sheet} data-subject={colour}>
        {context}
        <div className={cx(styles.paper, number > 0 && styles.numbered)}>
          {number > 0 && (
            <span className={styles.number} aria-hidden="true">
              {number}
            </span>
          )}
          <h2 ref={heading} tabIndex={-1} className={cx(styles.question, step === 'compare' && styles.questionSmall)}>
            {question.text}
          </h2>
          {question.parts?.length > 0 && (
            <ul className={styles.parts}>
              {question.parts.map((part, index) => (
                <li key={index}>{part}</li>
              ))}
            </ul>
          )}

          {step === 'write' && (
            <AnswerSheet
              text={draft.text}
              onChange={(text) => update({ text })}
              onCheck={() => update({ step: 'compare', blank: false })}
              checkLabel={uncovered ? t('recall.self.check') : t('recall.sheet.check')}
              onBlank={() => update({ step: 'compare', blank: true, ticked: [] })}
            />
          )}
          {step === 'compare' && uncovered && (
            <SelfMark
              question={question}
              answer={answer}
              saving={saving}
              saveLabel={saveLabel}
              onMark={(mark) => run(() => save(mark))}
              onBack={() => update({ step: 'write', blank: false })}
              error={problem}
            />
          )}
          {step === 'compare' && !uncovered && (
            <Compare question={question} answer={answer} ticked={ticked} onTick={(index) => update({ ticked: toggleTick(draft.ticked, index) })} />
          )}
        </div>

        {step === 'compare' && !uncovered && (
          <Verdict ticked={ticked.length} total={ideas.length} returns={returnText(returnsIn)}>
            <Button size="lg" variant="ghost" icon={Undo2} disabled={saving} onClick={() => update({ step: 'write', blank: false })}>
              {t('recall.compare.back')}
            </Button>
            <Button size="lg" iconRight={ideas.length ? ArrowRight : undefined} loading={saving} onClick={() => run(ideas.length ? () => save() : refresh)}>
              {ideas.length ? saveLabel : t('recall.compare.lookAgain')}
            </Button>
            {problem}
          </Verdict>
        )}
      </article>

      {step !== 'compare' && children}
    </div>
  );
}
