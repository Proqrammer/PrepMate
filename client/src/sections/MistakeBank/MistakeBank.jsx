import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp, Layers, RotateCcw } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { CardFormModal } from '@/sections/Flashcards/CardFormModal';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { createMockExam } from '@/services/mockExams.service';
import { getSubjectMistakes } from '@/services/progress.service';
import { getErrorMessage } from '@/utils/errors';
import { formatScore, scoreTone } from '@/utils/score';
import { cx } from '@/utils/cx';
import { formatNumber, useT } from '@/i18n';
import styles from './MistakeBank.module.scss';

const INITIAL_SHOWN = 5;

/** Unresolved mistakes of one subject, with one-click mistakes drill and turn-into-flashcard bridge. */
export function MistakeBank({ subjectId }) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const fetcher = useCallback((signal) => getSubjectMistakes(subjectId, { signal }), [subjectId]);
  const { data } = useFetch(fetcher);
  const [expanded, setExpanded] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cardDraft, setCardDraft] = useState(null);

  if (!data?.mistakes?.length) return null;

  const { mistakes, total, inBankCount } = data;
  const shown = expanded ? mistakes : mistakes.slice(0, INITIAL_SHOWN);

  const startDrill = async () => {
    setStarting(true);
    try {
      const mockExam = await createMockExam(subjectId, {
        questionCount: Math.min(20, Math.max(3, inBankCount)),
        focus: 'mistakes',
      });
      navigate(`/mock-exams/${mockExam.id}`);
    } catch (error) {
      toast.error(getErrorMessage(error));
      setStarting(false);
    }
  };

  return (
    <section className={styles.wrap} aria-labelledby="mistakes-title">
      <header className={styles.head}>
        <div>
          <h2 id="mistakes-title" className={styles.title}>
            {t('progress.mistakes.title')}
          </h2>
          <p className={styles.subtitle}>
            {t('progress.mistakes.subtitle', { count: total, formatted: formatNumber(total) })}
          </p>
        </div>
        {inBankCount > 0 && (
          <Button variant="accent" size="sm" icon={RotateCcw} loading={starting} onClick={startDrill}>
            {t('progress.mistakes.practise')}
          </Button>
        )}
      </header>

      <ul className={styles.list} role="list">
        {shown.map((item) => (
          <li key={item.id} className={styles.row}>
            <span className={cx(styles.score, styles[scoreTone(item.lastScore)])}>
              {formatScore(item.lastScore)}
              <small>/10</small>
            </span>

            <div className={styles.body}>
              <p className={styles.prompt}>{item.prompt}</p>
              <p className={styles.meta}>
                {item.topicTitle && <span>{item.topicTitle}</span>}
                <span>{t('progress.mistakes.missedTimes', { count: item.missedCount, formatted: formatNumber(item.missedCount) })}</span>
              </p>
              {item.lastAnswer && (
                <p className={styles.answerLine}>
                  <strong>{t('progress.mistakes.yourAnswer')}</strong> {item.lastAnswer}
                </p>
              )}
              {item.modelAnswer && (
                <p className={styles.answerLine}>
                  <strong>{t('progress.mistakes.expected')}</strong> {item.modelAnswer}
                </p>
              )}
            </div>

            {item.modelAnswer && (
              <div className={styles.rowAction}>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Layers}
                  onClick={() =>
                    setCardDraft({
                      front: item.prompt,
                      back: item.modelAnswer,
                      topicId: item.topicId || '',
                    })
                  }
                >
                  {t('chat.makeFlashcard')}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {mistakes.length > INITIAL_SHOWN && (
        <div className={styles.more}>
          <Button
            variant="ghost"
            size="sm"
            iconRight={expanded ? ChevronUp : ChevronDown}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? t('flashcards.showLess') : `${t('examQuestions.showAll')} (${formatNumber(mistakes.length)})`}
          </Button>
        </div>
      )}

      <CardFormModal
        open={Boolean(cardDraft)}
        subjectId={subjectId}
        initial={cardDraft}
        onSaved={() => {
          setCardDraft(null);
          toast.success(t('flashcards.cardCreated'));
        }}
        onClose={() => setCardDraft(null)}
      />
    </section>
  );
}
