import { useState } from 'react';
import { ChevronDown, GraduationCap, Hourglass, Target, Timer } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { formatDateTime } from '@/utils/formatDate';
import { formatDuration } from '@/utils/duration';
import { cx } from '@/utils/cx';
import { scoreTone } from '@/utils/score';
import { formatDecimal, useT } from '@/i18n';
import styles from './MockExamHistory.module.scss';

const FIRST_ROWS = 5;

export function MockExamHistory({ mockExams, loading, error, onRetry }) {
  const t = useT();
  const [all, setAll] = useState(false);
  if (loading) return <PageLoader label={t('mock.history.loading')} />;
  if (error && !mockExams) return <ErrorState title={t('mock.history.failed')} error={error} onRetry={onRetry} />;
  if (!mockExams?.length) {
    return (
      <EmptyState
        compact
        icon={GraduationCap}
        title={t('mock.history.emptyTitle')}
        description={t('mock.history.emptyText')}
      />
    );
  }

  return (
    <section aria-labelledby="mock-history-title" className={styles.wrap}>
      <h3 id="mock-history-title" className={styles.title}>
        {t('mock.history.title')}
      </h3>
      <ul role="list">
        {(all ? mockExams : mockExams.slice(0, FIRST_ROWS)).map((mock) => {
          const completed = mock.status === 'completed';
          const tone = scoreTone(mock.totalScore);
          return (
            <li key={mock.id} className={styles.item}>
              <div className={cx(styles.score, styles[tone])} aria-hidden={!completed}>
                {completed && typeof mock.totalScore === 'number' ? (
                  <>
                    <span>{formatDecimal(mock.totalScore)}</span>
                    <small>/10</small>
                  </>
                ) : (
                  <Hourglass />
                )}
              </div>
              <div className={styles.body}>
                <p className={styles.itemTitle}>
                  {completed ? <span className="visually-hidden">{t('mock.scoreOutOf', { score: formatDecimal(mock.totalScore) })} </span> : null}
                  {t('mock.history.itemTitle', { questions: t('units.questions', { count: mock.itemCount }), answered: mock.answeredCount ?? 0 })}
                </p>
                <p className={styles.meta}>
                  {completed ? t('mock.history.finished', { date: formatDateTime(mock.completedAt) }) : t('mock.history.started', { date: formatDateTime(mock.startedAt) })}
                  {completed && typeof mock.timeUsedSec === 'number' && mock.mode === 'exam'
                    ? ` · ${formatDuration(mock.timeUsedSec)}${mock.autoSubmitted ? ` ${t('mock.history.timeRanOut')}` : ''}`
                    : ''}
                </p>
                {(!completed || mock.mode === 'exam' || mock.focus === 'weak') && (
                  <p className={styles.tags}>
                    {!completed && (
                      <Badge tone="warning" size="sm" icon={Hourglass}>
                        {t('sharedSet.inProgress')}
                      </Badge>
                    )}
                    {mock.mode === 'exam' && (
                      <Badge tone="neutral" size="sm" icon={Timer}>
                        {mock.timeLimitSec ? t('mock.timedMinutes', { count: Math.round(mock.timeLimitSec / 60) }) : t('mock.timed')}
                      </Badge>
                    )}
                    {mock.focus === 'weak' && (
                      <Badge tone="neutral" size="sm" icon={Target}>
                        {t('mock.weakTopics')}
                      </Badge>
                    )}
                  </p>
                )}
              </div>
              <Button
                to={`/mock-exams/${mock.id}`}
                size="sm"
                variant="secondary"
                className={styles.action}
              >
                {completed ? t('mock.history.review') : t('localAi.panel.continue')}
              </Button>
            </li>
          );
        })}
      </ul>
      {!all && mockExams.length > FIRST_ROWS && (
        <Button variant="ghost" iconRight={ChevronDown} className={styles.showAll} onClick={() => setAll(true)}>
          {t('mock.history.showAll', { count: mockExams.length })}
        </Button>
      )}
    </section>
  );
}
