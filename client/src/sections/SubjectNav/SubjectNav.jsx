import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Glider } from '@/components/Glider/Glider';
import { useViewSwap } from '@/hooks/useViewSwap';
import { cx } from '@/utils/cx';
import { directionOf } from '@/utils/swapView';
import { useT } from '@/i18n';
import { GROUPS, PAGE_PARTS, SECTIONS, SUBJECT_AREA, TAB_IDS, firstTab, groupOf } from './subjectSections';
import styles from './SubjectNav.module.scss';

/** A plain click; with Ctrl, Shift or the middle button the browser opens the link itself. */
const isPlainClick = (event) => event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** The open subject in the side menu: four places, and the parts of the one that is open. */
export function SubjectNav({ subject, colour }) {
  const t = useT();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const base = `/subjects/${subject.id}`;
  const requested = searchParams.get('tab');
  let current = null;
  if (pathname === base) current = TAB_IDS.includes(requested) ? requested : firstTab(subject.topicCount > 0 || subject.materialCount > 0);
  const here = current ?? PAGE_PARTS[pathname.slice(base.length + 1).split('/')[0]];
  const openGroup = groupOf(here);
  const navigate = useNavigate();
  const swap = useViewSwap(SUBJECT_AREA, current);

  // Between the parts of the subject only the content moves; from another page the link works as usual.
  const openPart = (id) => (event) => {
    if (!current || id === current || !isPlainClick(event)) return;
    event.preventDefault();
    swap(() => navigate(`${base}?tab=${id}`), directionOf(TAB_IDS, current, id, ['down', 'up']));
  };

  return (
    <nav className={styles.nav} aria-label={t('subject.sections')} data-subject={colour}>
      <Glider on="[aria-current='page']" watch={here ?? pathname} />
      <Link to={base} className={styles.subject}>
        <span className={styles.cover} aria-hidden="true" />
        <span className={styles.name}>{subject.name}</span>
      </Link>
      <ul role="list" className={styles.places}>
        {GROUPS.map((group) => {
          const Icon = group.icon;
          const open = group === openGroup;
          const alone = group.tabs.length === 1;
          return (
            <li key={group.id}>
              <Link
                to={`${base}?tab=${group.tabs[0]}`}
                className={cx(styles.place, open && styles.open)}
                aria-current={open && alone ? 'page' : undefined}
                onClick={openPart(group.tabs[0])}
              >
                <Icon aria-hidden="true" />
                {group.title}
              </Link>
              {open && !alone && (
                <ul role="list" className={styles.parts} aria-label={group.title}>
                  {group.tabs.map((id) => (
                    <li key={id}>
                      <Link to={`${base}?tab=${id}`} className={cx(styles.part, id === here && styles.active)} aria-current={id === here ? 'page' : undefined} onClick={openPart(id)}>
                        {SECTIONS[id].label}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
