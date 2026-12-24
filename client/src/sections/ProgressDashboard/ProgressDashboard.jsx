import { ChartNoAxesColumn } from 'lucide-react';
import { Fold } from '@/components/Fold/Fold';
import { ReadinessCard } from '@/sections/ReadinessCard/ReadinessCard';
import { NextSteps } from '@/sections/NextSteps/NextSteps';
import { ScoreTrendChart } from '@/sections/ScoreTrendChart/ScoreTrendChart';
import { ActivityHeatmap } from '@/sections/ActivityHeatmap/ActivityHeatmap';
import { WeeklyActivity } from '@/sections/WeeklyActivity/WeeklyActivity';
import { MasteryChart } from '@/sections/MasteryChart/MasteryChart';
import { useT } from '@/i18n';
import { WeakestTopics } from './WeakestTopics';
import styles from './ProgressDashboard.module.scss';

/** Subject progress: how ready, what is weakest and the one button for it. The charts are in a closed row. */
export function ProgressDashboard({ progress, onAction, onOpenTopic }) {
  const t = useT();
  return (
    <div className={styles.layout}>
      <ReadinessCard progress={progress} />
      <WeakestTopics topics={progress.mastery.topics} recommendation={progress.recommendations[0]} onAction={onAction} onOpenTopic={onOpenTopic} />
      <Fold title={t('progress.details')} icon={ChartNoAxesColumn} plain>
        <NextSteps recommendations={progress.recommendations} onAction={onAction} />
        <div className={styles.charts}>
          <WeeklyActivity days={progress.activity.days} />
          <ActivityHeatmap activity={progress.activity} />
        </div>
        <ScoreTrendChart points={progress.mocks.points} direction={progress.mocks.direction} />
        <MasteryChart topics={progress.mastery.topics} summary={progress.mastery.summary} onOpenTopic={onOpenTopic} />
      </Fold>
    </div>
  );
}
