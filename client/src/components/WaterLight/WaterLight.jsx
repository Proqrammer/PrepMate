import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import { startWater } from './water';
import styles from './WaterLight.module.scss';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Sunlight on moving water, drawn by the graphics card; a still picture without WebGL. Only a ground: text never stands on it.
 * The pointer moves the water. `raft`: ref of an element that lies on it; it falls on the water and is rocked by the waves.
 * `working`: the raft jumps on the water, again and again, until the work is done.
 * It rests when it is off the screen, in a hidden tab, with reduced motion, and when the visitor stops it.
 */
export function WaterLight({ className, raft, working = false }) {
  const t = useT();
  const canvas = useRef(null);
  const water = useRef(null);
  const [moving, setMoving] = useState(() => !still());
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    water.current = startWater(canvas.current, raft?.current);
    setDrawn(Boolean(water.current));
    return () => water.current?.stop();
  }, [raft]);

  useEffect(() => {
    water.current?.work(working);
  }, [working]);

  useEffect(() => {
    water.current?.run(moving);
  }, [moving, drawn]);

  return (
    <div className={cx(styles.water, className)}>
      <canvas ref={canvas} className={cx(styles.canvas, drawn && styles.drawn)} aria-hidden="true" />
      {drawn && (
        <button type="button" className={styles.pause} onClick={() => setMoving((on) => !on)} aria-label={moving ? t('common.pauseMotion') : t('common.playMotion')}>
          {moving ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}
