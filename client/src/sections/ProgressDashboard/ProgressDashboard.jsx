import { ReadinessCard } from '@/sections/ReadinessCard/ReadinessCard';
import { NextSteps } from '@/sections/NextSteps/NextSteps';
import { ScoreTrendChart } from '@/sections/ScoreTrendChart/ScoreTrendChart';
import { ActivityHeatmap } from '@/sections/ActivityHeatmap/ActivityHeatmap';
import { MasteryChart } from '@/sections/MasteryChart/MasteryChart';
import styles from './ProgressDashboard.module.scss';

/** Subject progress: readiness, next steps, score trend, activity and mastery per topic. */
export function ProgressDashboard({ progress, onAction, onOpenTopic }) {
  return (
    <div className={styles.layout}>
      <div className={styles.top}>
        <ReadinessCard progress={progress} />
        <NextSteps recommendations={progress.recommendations} onAction={onAction} />
      </div>
      <div className={styles.charts}>
        <ScoreTrendChart points={progress.mocks.points} direction={progress.mocks.direction} />
        <ActivityHeatmap activity={progress.activity} />
      </div>
      <MasteryChart topics={progress.mastery.topics} summary={progress.mastery.summary} onOpenTopic={onOpenTopic} />
    </div>
  );
}
