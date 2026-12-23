import { useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, Layers, RotateCcw, Timer } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { CardFormModal } from '@/sections/Flashcards/CardFormModal';
import { useToast } from '@/hooks/useToast';
import { formatDateTime } from '@/utils/formatDate';
import { formatDuration } from '@/utils/duration';
import { refId } from '@/utils/ids';
import { formatScore, isAnswered, scoreTone } from '@/utils/score';
import { cx } from '@/utils/cx';
import { t, useT } from '@/i18n';
import styles from './MockExamResults.module.scss';

/** Average score per topic (unanswered = 0), weakest first. */
function topicBreakdown(items) {
  const groups = new Map();
  for (const item of items) {
    const title = item.topicTitle || t('mock.results.otherQuestions');
    const group = groups.get(title) ?? { title, topicId: item.topicTitle ? refId(item.topic) : null, sum: 0, count: 0 };
    group.sum += isAnswered(item) ? item.score : 0;
    group.count += 1;
    groups.set(title, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, average: Math.round((g.sum / g.count) * 10) / 10 }))
    .sort((a, b) => a.average - b.average || a.title.localeCompare(b.title));
}

const RING = 2 * Math.PI * 52;

/** The score as a ring that fills up to 10. */
function ScoreRing({ score, tone, label }) {
  return (
    <div className={cx(styles.ring, styles[tone])}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" className={styles.ringTrack} />
        {score > 0 && (
          <circle cx="60" cy="60" r="52" className={styles.ringValue} strokeDasharray={`${(Math.min(score, 10) / 10) * RING} ${RING}`} transform="rotate(-90 60 60)" />
        )}
      </svg>
      <p className={styles.total}>
        <span className="visually-hidden">{label}</span>
        <span aria-hidden="true">{formatScore(score)}</span>
        <small aria-hidden="true">/10</small>
      </p>
    </div>
  );
}

function verdict(score) {
  if (score >= 8.5) return t('mock.results.excellent');
  if (score >= 7) return t('mock.results.good');
  if (score >= 5) return t('mock.results.solid');
  return t('mock.results.keepGoing');
}

export function MockExamResults({ mockExam, subjectLink, onReview }) {
  const t = useT();
  const toast = useToast();
  const [cardDraft, setCardDraft] = useState(null);
  const subjectId = refId(mockExam.subject);
  const total = mockExam.totalScore ?? 0;
  const tone = scoreTone(total);
  const stats = useMemo(() => {
    const answered = mockExam.items.filter(isAnswered);
    return {
      answered: answered.length,
      strong: answered.filter((item) => item.score >= 8).length,
      weak: answered.filter((item) => item.score < 5).length,
    };
  }, [mockExam.items]);
  const topics = useMemo(() => topicBreakdown(mockExam.items), [mockExam.items]);
  const timed = mockExam.mode === 'exam';

  const weakTopics = topics.some((topic) => topic.average < 8);
  const notesLink = (topicId) => `/subjects/${refId(mockExam.subject)}?tab=notes&topic=${topicId}`;
  const facts = [
    { label: t('mock.results.answered'), value: `${stats.answered}/${mockExam.items.length}` },
    { label: t('mock.results.strong'), value: stats.strong },
    { label: t('mock.results.weak'), value: stats.weak },
  ];
  if (typeof mockExam.timeUsedSec === 'number') {
    facts.push({
      label: t('mock.results.timeUsed'),
      value: formatDuration(mockExam.timeUsedSec),
      note: timed && mockExam.timeLimitSec ? t('mock.results.ofLimit', { count: Math.round(mockExam.timeLimitSec / 60) }) : null,
    });
  }

  return (
    <div className={styles.wrap}>
      <section className={styles.hero} aria-labelledby="results-title">
        <div className={styles.heroMain}>
          <ScoreRing score={total} tone={tone} label={t('mock.results.total', { score: formatScore(total) })} />
          <div className={styles.heroText}>
            <h1 id="results-title" className={styles.title}>
              {timed ? t('mock.results.timedDone') : t('mock.results.done')}
            </h1>
            <p className={styles.verdict}>{verdict(total)}</p>
            {timed && mockExam.autoSubmitted && (
              <p className={styles.autoNote}>
                <Timer aria-hidden="true" /> {t('mock.results.autoSubmitted')}
              </p>
            )}
            <div className={styles.actions}>
              <Button to={subjectLink} icon={RotateCcw}>
                {t('mock.results.startAnother')}
              </Button>
              <Button to={subjectLink} variant="secondary" icon={ArrowLeft}>
                {t('cheatSheet.backToSubject')}
              </Button>
            </div>
          </div>
        </div>
        <dl className={styles.facts}>
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>
                {fact.value}
                {fact.note && <span className={styles.ofLimit}> {fact.note}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <p className={styles.method}>
          {mockExam.completedAt && <>{t('mock.results.finished', { date: formatDateTime(mockExam.completedAt) })} · </>}
          {t('mock.results.method')}
        </p>
      </section>

      <section aria-labelledby="topics-title" className={styles.part}>
        <div>
          <h2 id="topics-title" className={styles.partTitle}>
            {weakTopics ? t('mock.results.studyNext') : t('mock.results.byTopic')}
          </h2>
          <p className={styles.partText}>{t('mock.results.byTopicCaption')}</p>
        </div>
        <ul className={styles.list} role="list">
          {topics.map((topic) => (
            <li key={topic.title} className={styles.topic}>
              <div className={styles.topicText}>
                <h3 className={styles.topicTitle}>{topic.title}</h3>
                <p className={styles.small}>{t('units.questions', { count: topic.count })}</p>
              </div>
              <div className={cx(styles.topicScore, styles[scoreTone(topic.average)])}>
                <span className={styles.bar} aria-hidden="true">
                  <span style={{ width: `${topic.average * 10}%` }} />
                </span>
                <strong>{formatScore(topic.average)}/10</strong>
              </div>
              {topic.topicId && (
                <Button to={notesLink(topic.topicId)} variant={topic.average < 8 ? 'secondary' : 'ghost'} size="sm" icon={BookOpen} className={styles.topicAction}>
                  {t('conceptMap.openNotes')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="breakdown-title" className={styles.part}>
        <h2 id="breakdown-title" className={styles.partTitle}>
          {t('mock.results.byQuestion')}
        </h2>
        <ol className={styles.list} role="list">
          {mockExam.items.map((item, index) => {
            const answered = isAnswered(item);
            const score = answered ? formatScore(item.score) : '0';
            const expectedAnswer =
              item.type === 'mcq' && Array.isArray(item.options) && item.correctOptionIndex != null
                ? item.options[item.correctOptionIndex] ?? item.modelAnswer ?? ''
                : item.modelAnswer ?? '';
            return (
              <li key={index} className={styles.item}>
                <span className={cx(styles.itemScore, styles[scoreTone(answered ? item.score : 0)])}>
                  <span className="visually-hidden">{t('mock.scoreOutOf', { score })}</span>
                  <span aria-hidden="true">
                    {score}
                    <small>/10</small>
                  </span>
                </span>
                <div className={styles.itemBody}>
                  <button type="button" className={styles.itemPrompt} onClick={() => onReview(index)}>
                    <span>
                      {index + 1}. {item.prompt}
                    </span>
                    <span className="visually-hidden"> {t('mock.history.review')}</span>
                  </button>
                  <p className={styles.small}>
                    {item.type === 'mcq' ? t('common.multipleChoice') : t('mock.results.open')}
                    {!answered && <strong className={styles.missed}> · {t('common.notAnswered')}</strong>}
                  </p>
                  {answered && item.feedback && <p className={styles.itemFeedback}>{item.feedback}</p>}
                  {expectedAnswer && (
                    <div className={styles.itemBridge}>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Layers}
                        onClick={(event) => {
                          event.stopPropagation();
                          setCardDraft({
                            front: item.prompt,
                            back: expectedAnswer,
                            topicId: refId(item.topic) || '',
                          });
                        }}
                      >
                        {t('chat.makeFlashcard')}
                      </Button>
                    </div>
                  )}
                </div>
                <ChevronRight className={styles.itemArrow} aria-hidden="true" />
              </li>
            );
          })}
        </ol>
      </section>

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
    </div>
  );
}
