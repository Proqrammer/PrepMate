import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { BookOpen, GraduationCap, Target } from 'lucide-react';
import { WaterLight } from '@/components/WaterLight/WaterLight';
import { useT } from '@/i18n';
import { AuthWork } from './AuthWork';
import styles from './AuthShell.module.scss';

const POINTS = [
  [BookOpen, 'landing.features.learn.title'],
  [GraduationCap, 'landing.features.practise.title'],
  [Target, 'landing.features.track.title'],
];

/**
 * Around the login, registration and password pages: moving water, from lg up beside the form with a small panel on it (a title and
 * three words: whoever logs in does not want to read more), on narrow screens under the form. It stays when one of these pages
 * follows another, so that only the form changes; `turn` is the side the new form comes from.
 */
export function AuthFrame() {
  const t = useT();
  const { pathname } = useLocation();
  const panel = useRef(null);
  const [working, setWorking] = useState(false);
  const [shown, setShown] = useState({ pathname, turn: 'in' });
  if (shown.pathname !== pathname) setShown({ pathname, turn: pathname === '/login' ? 'back' : 'forward' });

  // The page behind the login is fetched while the student types.
  useEffect(() => {
    const timer = setTimeout(() => import('@/pages/Dashboard/Dashboard').catch(() => {}), 1200);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className={styles.page}>
      <div className={styles.book} data-subject="1" data-turn={shown.turn}>
        <AuthWork.Provider value={setWorking}>
          <Outlet />
        </AuthWork.Provider>
        <aside className={styles.cover}>
          <WaterLight className={styles.water} raft={panel} working={working} />
          <div className={styles.view}>
            <div ref={panel} className={styles.panel}>
              <p className={styles.panelTitle}>{t('landing.inside.title')}</p>
              <ul className={styles.points} role="list">
                {POINTS.map(([PointIcon, key]) => (
                  <li key={key}>
                    <PointIcon aria-hidden="true" />
                    {t(key)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
