import styles from './Groups.module.scss';

/** Top of a card on the group pages: title, one line of explanation, buttons on the right. */
export function PanelHead({ id, title, text, children }) {
  return (
    <header className={styles.panelHead}>
      <div className={styles.panelText}>
        <h2 id={id} className={styles.sectionTitle}>
          {title}
        </h2>
        {text && <p className={styles.muted}>{text}</p>}
      </div>
      {children && <div className={styles.panelActions}>{children}</div>}
    </header>
  );
}
