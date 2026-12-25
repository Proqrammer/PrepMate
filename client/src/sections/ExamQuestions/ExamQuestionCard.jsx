import { memo, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ListChecks, PenLine, Save, Trash2 } from 'lucide-react';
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
import { stateTone } from '@/sections/Course/courseList';
import { CONFIDENCE_LABELS, CONFIDENCE_OPTIONS, CONFIDENCE_TONES, MATCH_META, notesLink, questionLink } from './examQuestionUtils';
import { useT } from '@/i18n';
import styles from './ExamQuestions.module.scss';

const MAX_ANSWER = 20_000;

/** One exam question and how well it is known (`state`). Open: answer it from memory, its topics, the points, the own notes. */
export const ExamQuestionCard = memo(function ExamQuestionCard({ subjectId, question, number, state, origin, defaultOpen = false, onChange, onDelete }) {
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
    <li id={`exam-question-${question.id}`} className={styles.row}>
      <h4 className={styles.rowTitle}>
        <button type="button" className={styles.toggle} aria-expanded={open} aria-controls={outlineId} onClick={() => setOpen((value) => !value)}>
          <span className={styles.number}>
            <span className="visually-hidden">{t('common.questionNumber', { number })}: </span>
            <span aria-hidden="true">{number}</span>
          </span>
          <span className={styles.rowText}>{question.text}</span>
          <span className={styles.chevron} title={open ? t('examQuestions.hideOutline') : t('examQuestions.showOutline')}>
            <span className="visually-hidden">{open ? t('examQuestions.hideOutline') : t('examQuestions.showOutline')}</span>
            <ChevronDown aria-hidden="true" />
          </span>
        </button>
      </h4>

      <div className={styles.under}>
        {question.parts?.length > 0 && (
          <ul className={styles.parts}>
            {question.parts.map((part) => (
              <li key={part}>{part}</li>
            ))}
          </ul>
        )}
        {state && state !== 'none' && (
          <p className={styles.meta}>
            <span className={cx(styles.state, styles[stateTone(state)])}>{t(`courses.states.${state}`)}</span>
          </p>
        )}
      </div>

      {open && (
        <div id={outlineId} className={styles.body}>
          {(origin === 'suggested' || origin === 'own') && <p className={styles.meta}>{t(origin === 'own' ? 'courses.own' : 'courses.fromSlides')}</p>}
          {state && (
            <Button to={`/subjects/${subjectId}/questions/${question.id}`} variant="secondary" icon={PenLine}>
              {t('examQuestions.answerOne')}
            </Button>
          )}
          <div className={styles.meta}>
            {question.matchStrength !== 'none' && (
              <span className={cx(styles.match, styles[`match-${match.tone}`])}>
                <MatchIcon aria-hidden="true" />
                {match.label}
              </span>
            )}
            {question.matchedTopics?.map((m) => (
              <Link key={m.topic} to={notesLink(subjectId, m.topic)} className={styles.topicLink}>
                {m.title}
              </Link>
            ))}
            {typeof practice.lastScore === 'number' && (
              <Badge tone={scoreTone(practice.lastScore)}>{t('examQuestions.selfTestScore', { score: formatScore(practice.lastScore) })}</Badge>
            )}
            {question.confidence && <Badge tone={CONFIDENCE_TONES[question.confidence]}>{CONFIDENCE_LABELS[question.confidence]}</Badge>}
          </div>
          {question.matchStrength === 'none' && <p className={styles.noMatch}>{match.hint}</p>}
          <AnswerOutline subjectId={subjectId} question={question} />

          {question.relatedQuestions?.length > 0 && (
            <Button to={questionLink(subjectId, question.relatedQuestions[0])} variant="secondary" size="sm" icon={ListChecks} className={styles.related}>
              {t('examQuestions.practiseRelated', { count: question.relatedQuestions.length })}
            </Button>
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
                className={styles.confidence}
              />
              <div className={styles.answerButtons}>
                <Button variant="dangerGhost" icon={Trash2} iconOnly onClick={() => onDelete(question)}>
                  {t('examQuestions.deleteQuestion')}
                </Button>
                <Button icon={Save} onClick={() => save({ userAnswer: answer }, t('examQuestions.answerSaved'))} disabled={!dirty} loading={saving && dirty}>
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
