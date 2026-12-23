import { ReadinessCard } from '@/sections/ReadinessCard/ReadinessCard';
import { NextSteps } from '@/sections/NextSteps/NextSteps';
import { ScoreTrendChart } from '@/sections/ScoreTrendChart/ScoreTrendChart';
import { ActivityHeatmap } from '@/sections/ActivityHeatmap/ActivityHeatmap';
import { MasteryChart } from '@/sections/MasteryChart/MasteryChart';
import { MistakeBank } from '@/sections/MistakeBank/MistakeBank';
import styles from './ProgressDashboard.module.scss';

/** Subject progress: readiness, next steps, score trend, activity, mastery and unresolved mistakes. */
export function ProgressDashboard({ subjectId, progress, onAction, onOpenTopic }) {
  return (
    <div className={styles.layout}>
      <ReadinessCard progress={progress} />
      <NextSteps recommendations={progress.recommendations} onAction={onAction} />
      <div className={styles.charts}>
        <ScoreTrendChart points={progress.mocks.points} direction={progress.mocks.direction} />
        <ActivityHeatmap activity={progress.activity} />
      </div>
      <MasteryChart topics={progress.mastery.topics} summary={progress.mastery.summary} onOpenTopic={onOpenTopic} />
      {subjectId && <MistakeBank subjectId={subjectId} />}
    </div>
  );
}
