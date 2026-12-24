import { SlideScene } from '@/components/SlideScene/SlideScene';
import { Bone } from '@/components/Skeleton/Skeleton';
import styles from './DailyQuestions.module.scss';

/** The panel of the day before its questions are known: the same frame, so that nothing below it moves. */
export function DailyQuestionsSkeleton() {
  return (
    <div className={styles.pool} aria-hidden="true">
      <SlideScene place="panel" />
      <div className={styles.card}>
        <span className={styles.boxes}>
          {[1, 2, 3].map((key) => (
            <Bone key={key} width={44} height={44} round />
          ))}
        </span>
        <div className={styles.text}>
          <div className={styles.title}>
            <Bone className={styles.boneTitle} />
          </div>
          <p>
            <Bone className={styles.boneText} />
          </p>
        </div>
        <div className={styles.actions}>
          <Bone width={136} height={46} round />
          <Bone width={150} height={46} round />
        </div>
      </div>
    </div>
  );
}
