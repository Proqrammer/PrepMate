import { Bone, Skeleton } from './Skeleton';
import styles from './Skeleton.module.scss';

const LINES = ['92%', '78%', '86%', '64%', '81%', '70%'];

/** A card with a title and lines of text: for a part of a subject that is loading. `cards`: how many below each other. */
export function PanelSkeleton({ label, cards = 1, lines = 4 }) {
  return (
    <Skeleton label={label} className={styles.stack}>
      {Array.from({ length: cards }, (_, card) => (
        <div key={card} className={styles.panel}>
          <Bone width="38%" height="1.6em" />
          {LINES.slice(0, lines).map((width) => (
            <Bone key={width} width={width} />
          ))}
        </div>
      ))}
    </Skeleton>
  );
}
