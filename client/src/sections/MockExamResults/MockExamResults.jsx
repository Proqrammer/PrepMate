import { useMemo } from 'react';
import { ArrowLeft, Eye, PartyPopper, RotateCcw, Timer } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Badge } from '@/components/Badge/Badge';
import { formatDateTime } from '@/utils/formatDate';
import { formatDuration } from '@/utils/duration';
import { formatScore, isAnswered, scoreTone } from '@/utils/score';
import { cx } from '@/utils/cx';
import { t, useT } from '@/i18n';
import styles from './MockExamResults.module.scss';

/** Average score per topic (unanswered = 0), weakest first. */
function topicBreakdown(items) {
  const groups = new Map();
  for (const item of items) {
    const title = item.topicTitle || t('mock.results.otherQuestions');
    const group = groups.get(title) ?? { title, sum: 0, count: 0 };
    group.sum += isAnswered(item) ? item.score : 0;
    group.count += 1;
    groups.set(title, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, average: Math.round((g.sum / g.count) * 10) / 10 }))
    .sort((a, b) => a.average - b.average || a.title.localeCompare(b.title));
}

function verdict(score) {
  if (score >= 8.5) return t('mock.results.excellent');
  if (score >= 7) return t('mock.results.good');
  if (score >= 5) return t('mock.results.solid');
  return t('mock.results.keepGoing');
}

export function MockExamResults({ mockExam, subjectLink, onReview }) {
  const t = useT();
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

  return (
    <div className={styles.wrap}>
      <section className={cx(styles.hero, styles[tone])} aria-labelledby="results-title">
        <PartyPopper className={styles.heroIcon} aria-hidden="true" />
        <h1 id="results-title" className={styles.title}>
          {timed ? t('mock.results.timedDone') : t('mock.results.done')}
        </h1>
        {timed && mockExam.autoSubmitted && (
          <p className={styles.autoNote}>
            <Timer aria-hidden="true" /> {t('mock.results.autoSubmitted')}
          </p>
        )}
        <p className={styles.total}>
          <span className="visually-hidden">{t('mock.results.total', { score: formatScore(total) })}</span>
          <span aria-hidden="true">
            {formatScore(total)}
            <small>/10</small>
          </span>
        </p>
        <p className={styles.verdict}>{verdict(total)}</p>
        <dl className={styles.summary}>
          <div>
            <dt>{t('mock.results.answered')}</dt>
            <dd>
              {stats.answered}/{mockExam.items.length}
            </dd>
          </div>
          <div>
            <dt>{t('mock.results.strong')}</dt>
            <dd>{stats.strong}</dd>
          </div>
          <div>
            <dt>{t('mock.results.weak')}</dt>
            <dd>{stats.weak}</dd>
          </div>
          {typeof mockExam.timeUsedSec === 'number' && (
            <div>
              <dt>{t('mock.results.timeUsed')}</dt>
              <dd>
                {formatDuration(mockExam.timeUsedSec)}
                {timed && mockExam.timeLimitSec ? (
                  <span className={styles.ofLimit}> {t('mock.results.ofLimit', { count: Math.round(mockExam.timeLimitSec / 60) })}</span>
                ) : null}
              </dd>
            </div>
          )}
        </dl>
        {mockExam.completedAt && <p className={styles.date}>{t('mock.results.finished', { date: formatDateTime(mockExam.completedAt) })}</p>}
        <p className={styles.method}>{t('mock.results.method')}</p>
      </section>

      {topics.length > 1 && (
        <section aria-labelledby="topics-title" className={styles.breakdown}>
          <h2 id="topics-title" className={styles.breakdownTitle}>
            {t('mock.results.byTopic')}
          </h2>
          <table className={styles.topicTable}>
            <caption className="visually-hidden">{t('mock.results.byTopicCaption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('common.topic')}</th>
                <th scope="col">{t('header.questions')}</th>
                <th scope="col">{t('mock.results.average')}</th>
              </tr>
            </thead>
            <tbody>
              {topics.map((topic) => (
                <tr key={topic.title}>
                  <th scope="row">{topic.title}</th>
                  <td>{topic.count}</td>
                  <td>
                    <span className={cx(styles.topicScore, styles[`text-${scoreTone(topic.average)}`])}>
                      {formatScore(topic.average)}/10
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section aria-labelledby="breakdown-title" className={styles.breakdown}>
        <h2 id="breakdown-title" className={styles.breakdownTitle}>
          {t('mock.results.byQuestion')}
        </h2>
        <ol className={styles.list} role="list">
          {mockExam.items.map((item, index) => {
            const answered = isAnswered(item);
            return (
              <li key={index} className={styles.item}>
                <span className={cx(styles.itemScore, styles[scoreTone(answered ? item.score : 0)])}>
                  <span className="visually-hidden">
                    {t('mock.scoreOutOf', { score: answered ? formatScore(item.score) : '0' })}
                  </span>
                  <span aria-hidden="true">
                    {answered ? formatScore(item.score) : '0'}
                    <small>/10</small>
                  </span>
                </span>
                <div className={styles.itemBody}>
                  <p className={styles.itemPrompt}>
                    <span className={styles.itemNumber}>{index + 1}.</span> {item.prompt}
                  </p>
                  <div className={styles.itemMeta}>
                    <Badge tone="neutral" size="sm">
                      {item.type === 'mcq' ? t('common.multipleChoice') : t('mock.results.open')}
                    </Badge>
                    {!answered && (
                      <Badge tone="warning" size="sm">
                        {t('common.notAnswered')}
                      </Badge>
                    )}
                  </div>
                  {answered && item.feedback && <p className={styles.itemFeedback}>{item.feedback}</p>}
                </div>
                <Button variant="ghost" size="sm" icon={Eye} onClick={() => onReview(index)} className={styles.review}>
                  {t('mock.history.review')}
                </Button>
              </li>
            );
          })}
        </ol>
      </section>

      <div className={styles.actions}>
        <Button to={subjectLink} variant="secondary" icon={ArrowLeft}>
          {t('cheatSheet.backToSubject')}
        </Button>
        <Button to={subjectLink} icon={RotateCcw}>
          {t('mock.results.startAnother')}
        </Button>
      </div>
    </div>
  );
}
