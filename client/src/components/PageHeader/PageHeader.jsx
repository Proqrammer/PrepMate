import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { cx } from '@/utils/cx';
import styles from './PageHeader.module.scss';

/**
 * Top of every page in the app: way back, title, one line of explanation, actions on the right.
 * back: { to, label }. `meta`: badges or facts under the title.
 */
export function PageHeader({ title, description, meta, actions, back, className }) {
  return (
    <header className={cx(styles.header, className)}>
      {back && (
        <Link to={back.to} className={styles.back}>
          <ArrowLeft aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div className={styles.row}>
        <div className={styles.text}>
          <h1 className={styles.title}>{title}</h1>
          {description && <p className={styles.description}>{description}</p>}
          {meta && <div className={styles.meta}>{meta}</div>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </header>
  );
}
