import { useCoverImage } from '@/hooks/usePageImage';
import { useSubjectCover } from '@/hooks/useSubjects';
import { OTHER_COVER, isOwnCover } from '@/utils/subjectCovers';
import { cx } from '@/utils/cx';
import { Motif } from './Motif';
import styles from './SubjectCover.module.scss';

/**
 * A picture on the ground of the subject's colour. `motif`: a name of utils/subjectCovers.js. `url`: a photo instead.
 * Only a ground: words stand beside it or on a clear panel. The parent needs `position: relative; isolation: isolate`.
 * place: card | tile (in the choice) | head (the side of a subject's head)
 */
export function CoverPicture({ motif, url, place = 'card', focus = 50 }) {
  return (
    <div className={cx(styles.ground, styles[place], url && styles.withPhoto)} aria-hidden="true">
      {url && <img className={styles.photo} src={url} alt="" style={{ objectPosition: `${focus}% ${focus}%` }} />}
      {!url && motif && (
        <svg className={styles.picture} viewBox="0 0 214 112" focusable="false">
          <Motif name={motif} />
        </svg>
      )}
    </div>
  );
}

/** The picture of a subject: the one the student chose or uploaded, else one that fits its name. */
export function SubjectCover({ subjectId, place }) {
  const cover = useSubjectCover(subjectId);
  const own = isOwnCover(cover);
  const { url, failed } = useCoverImage(own ? subjectId : null, cover);
  const fallback = failed ? OTHER_COVER : null; // while a photo loads, only the colour
  return <CoverPicture place={place} url={url} motif={own ? fallback : cover} />;
}
