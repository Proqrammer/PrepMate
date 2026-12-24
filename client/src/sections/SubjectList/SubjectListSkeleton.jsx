import { Bone } from '@/components/Skeleton/Skeleton';
import styles from './SubjectList.module.scss';

/** Three cards without their content. */
export function SubjectListSkeleton() {
  return (
    <div className={styles.grid} aria-hidden="true">
      {[1, 2, 3].map((key) => (
        <div key={key} className={styles.card}>
          <Bone className={styles.coverBone} />
          <div className={styles.inside}>
            <Bone width="70%" height="1.6rem" />
            <Bone width="50%" />
            <ReadinessBones />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Readiness and next step of a card, before they are known. */
export function ReadinessBones() {
  return (
    <>
      <span className={styles.readinessBones}>
        <Bone width="34%" height="0.9em" />
        <Bone height={6} round />
      </span>
      <span className={styles.next}>
        <Bone width="62%" />
      </span>
    </>
  );
}
