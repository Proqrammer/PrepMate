import { cx } from '@/utils/cx';
import styles from './SlideScene.module.scss';

const at = (x, y, turn) => ({ transform: `translate(${x} ${y}) rotate(${turn})` });

function Slide({ x, y, turn, step }) {
  return (
    <g {...at(x, y, turn)}>
      <g className={styles.item} style={{ '--step': step }}>
        <rect x="-56" y="-37" width="112" height="74" rx="8" className={styles.sheet} />
        <rect x="-43" y="-24" width="50" height="8" rx="2" className={styles.heading} />
        <path d="M-43-5h86M-43 8h70M-43 21h46" className={styles.lines} />
      </g>
    </g>
  );
}

function Card({ x, y, turn, step, known = false }) {
  return (
    <g {...at(x, y, turn)}>
      <g className={styles.item} style={{ '--step': step }}>
        <rect x="-31" y="-41" width="62" height="82" rx="13" className={styles.sheet} />
        {known ? <path d="m-13 1 9 10L14-11" className={styles.tick} /> : <path d="M-10-11c0-14 21-14 21 0 0 9-10.500 8-10.500 17M.5 17v.5" className={styles.question} />}
      </g>
    </g>
  );
}

/**
 * What PrepMate does, as a picture in the colour of the subject: slides become questions, questions become known.
 * Only a ground: words stand beside it or on a clear panel. The parent needs `position: relative; isolation: isolate`.
 * place: fill (above a panel) | panel (beside it from lg up) | head (the side of a subject's head) | card (one slide, one question).
 * `plain`: only the colour, where there is no room for the picture. `moves`: the pages arrive one after the other, once.
 */
export function SlideScene({ place = 'fill', moves = false, plain = false }) {
  const small = place === 'card';
  return (
    <div className={cx(styles.ground, styles[place], moves && styles.moves)} aria-hidden="true">
      {!plain && (
        <svg className={styles.scene} viewBox={small ? '0 0 214 112' : '0 0 474 130'} focusable="false">
          {small ? (
            <>
              <path d="M118 58q16-14 32-4" className={styles.way} />
              <Slide x={64} y={64} turn={-5} step={0} />
              <Card x={176} y={58} turn={5} step={1} />
            </>
          ) : (
            <>
              <path d="M184 66q14-14 30-4M282 66q12-12 24-3M374 66q8-9 16-4" className={styles.way} />
              <Slide x={66} y={56} turn={-7} step={0} />
              <Slide x={122} y={74} turn={3} step={1} />
              <Card x={248} y={64} turn={-4} step={2} />
              <Card x={340} y={66} turn={4} step={3} />
              <Card x={432} y={64} turn={-3} step={4} known />
            </>
          )}
        </svg>
      )}
    </div>
  );
}
