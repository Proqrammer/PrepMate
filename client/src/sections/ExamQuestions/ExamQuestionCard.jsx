import { memo, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ListChecks, Save, Trash2 } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { useToast } from '@/hooks/useToast';
import { updateExamQuestion } from '@/services/examQuestions.service';
import { cx } from '@/utils/cx';
import { getErrorMessage } from '@/utils/errors';
import { formatScore, scoreTone } from '@/utils/score';
import { AnswerOutline } from './AnswerOutline';
import { CONFIDENCE_OPTIONS, MATCH_META, notesLink, questionLink } from './examQuestionUtils';
import { useT } from '@/i18n';
import styles from './ExamQuestions.module.scss';

const MAX_ANSWER = 20_000;

/** One exam question: matched topics, answer outline, the student's own answer and confidence. */
export const ExamQuestionCard = memo(function ExamQuestionCard({ subjectId, question, number, defaultOpen = false, onChange, onDelete }) {
  const t = useT();
  const toast = useToast();
  const outlineId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [answer, setAnswer] = useState(question.userAnswer ?? '');
  const [saving, setSaving] = useState(false);
  const match = MATCH_META[question.matchStrength] ?? MATCH_META.pending;
  const MatchIcon = match.icon;
  const dirty = answer !== (question.userAnswer ?? '');

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  const save = async (changes, message) => {
    setSaving(true);
    try {
      const updated = await updateExamQuestion(question.id, changes);
      onChange(updated);
      if (message) toast.success(message);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const practice = question.practice ?? {};

  return (
    <li id={`exam-question-${question.id}`} className={styles.card}>
      <div className={styles.cardHead}>
        <span className={styles.number} aria-hidden="true">
          {number}.
        </span>
        <div className={styles.cardMain}>
          <h3 className={styles.questionText}>
            <span className="visually-hidden">{t('common.questionNumber', { number })}:{' '}</span>
            {question.text}
          </h3>
          {question.parts?.length > 0 && (
            <ul className={styles.parts}>
              {question.parts.map((part) => (
                <li key={part}>{part}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className={styles.meta}>
        <Badge tone={match.tone} icon={MatchIcon} title={match.hint}>
          {match.label}
        </Badge>
        {question.matchedTopics?.map((m) => (
          <Link key={m.topic} to={notesLink(subjectId, m.topic)} className={styles.topicChip}>
            {m.title}
          </Link>
        ))}
        {typeof practice.lastScore === 'number' && (
          <Badge tone={scoreTone(practice.lastScore)} size="sm">
            {t('examQuestions.selfTestScore', { score: formatScore(practice.lastScore) })}
          </Badge>
        )}
      </div>

      {question.matchStrength === 'none' && <p className={styles.noMatch}>{match.hint}</p>}

      <button
        type="button"
        className={styles.disclosure}
        aria-expanded={open}
        aria-controls={outlineId}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDown className={cx(styles.chevron, open && styles.chevronOpen)} aria-hidden="true" />
        {open ? t('examQuestions.hideOutline') : t('examQuestions.showOutline')}
      </button>

      {open && (
        <div id={outlineId} className={styles.body}>
          <AnswerOutline subjectId={subjectId} question={question} />

          {question.relatedQuestions?.length > 0 && (
            <p className={styles.related}>
              <ListChecks aria-hidden="true" />
              <Link to={questionLink(subjectId, question.relatedQuestions[0])}>
                {t('examQuestions.practiseRelated', { count: question.relatedQuestions.length })}
              </Link>
            </p>
          )}

          <div className={styles.answerBox}>
            <Input
              label={t('common.yourAnswer')}
              hint={t('examQuestions.answerHint')}
              multiline
              rows={5}
              maxLength={MAX_ANSWER}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
            />
            <div className={styles.answerActions}>
              <SegmentedControl
                legend={t('examQuestions.howReady')}
                options={CONFIDENCE_OPTIONS}
                value={question.confidence ?? ''}
                onChange={(value) => save({ confidence: value })}
              />
              <div className={styles.answerButtons}>
                <Button variant="dangerGhost" size="sm" iconOnly icon={Trash2} onClick={() => onDelete(question)}>
                  {t('examQuestions.deleteQuestion')}
                </Button>
                <Button size="sm" icon={Save} onClick={() => save({ userAnswer: answer }, t('examQuestions.answerSaved'))} disabled={!dirty} loading={saving && dirty}>
                  {t('examQuestions.saveAnswer')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </li>
  );
});
