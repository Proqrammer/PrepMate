import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Glider } from '@/components/Glider/Glider';
import { useViewSwap } from '@/hooks/useViewSwap';
import { cx } from '@/utils/cx';
import { directionOf } from '@/utils/swapView';
import { useT } from '@/i18n';
import { GROUPS, SECTIONS, SUBJECT_AREA, TAB_IDS } from './subjectSections';
import styles from './SubjectNav.module.scss';

/** A plain click; with Ctrl, Shift or the middle button the browser opens the link itself. */
const isPlainClick = (event) => event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

function Item({ to, icon: Icon, label, count, active, onClick }) {
  return (
    <li>
      <Link to={to} className={cx(styles.item, active && styles.active)} aria-current={active ? 'page' : undefined} onClick={onClick}>
        <Icon aria-hidden="true" />
        <span className={styles.label}>{label}</span>
        {count > 0 && <span className={styles.count}>{count}</span>}
      </Link>
    </li>
  );
}

/** Every part of the open subject, in the side menu: one click away from each other. */
export function SubjectNav({ subject, colour }) {
  const t = useT();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const base = `/subjects/${subject.id}`;
  const requested = searchParams.get('tab');
  let current = null;
  if (pathname === base) current = TAB_IDS.includes(requested) ? requested : 'materials';
  const navigate = useNavigate();
  const swap = useViewSwap(SUBJECT_AREA, current);

  // Between the parts of the subject only the content moves; from another page the link works as usual.
  const openPart = (event, id) => {
    if (!current || id === current || !isPlainClick(event)) return;
    event.preventDefault();
    swap(() => navigate(`${base}?tab=${id}`), directionOf(TAB_IDS, current, id, ['down', 'up']));
  };

  return (
    <nav className={styles.nav} aria-label={t('subject.sections')} data-subject={colour}>
      <Glider on="[aria-current='page']" watch={current ?? pathname} />
      <Link to={base} className={styles.subject}>
        <span className={styles.cover} aria-hidden="true" />
        <span className={styles.name}>{subject.name}</span>
      </Link>
      {GROUPS.map((group) => (
        <div key={group.id} className={styles.group}>
          {group.tabs.length > 1 && <h2 className={styles.heading}>{group.title}</h2>}
          <ul role="list">
            {group.tabs.map((id) => {
              const section = SECTIONS[id];
              return (
                <Item key={id} to={`${base}?tab=${id}`} icon={section.icon} label={section.label} count={section.count?.(subject)} active={current === id} onClick={(event) => openPart(event, id)} />
              );
            })}
            {group.extra && (!group.extra.needsNotes || subject.topicCount > 0) && (
              <Item to={`${base}/${group.extra.path}`} icon={group.extra.icon} label={group.extra.label} active={pathname.startsWith(`${base}/${group.extra.path}`)} />
            )}
          </ul>
        </div>
      ))}
    </nav>
  );
}
