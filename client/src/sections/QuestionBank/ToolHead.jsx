import styles from './ToolHead.module.scss';

/** Start of a practise tool inside a subject: name, one short line, actions on the right. */
export function ToolHead({ title, id, text, actions, live = false }) {
  return (
    <header className={styles.head}>
      <div className={styles.text}>
        <h2 id={id} className={styles.title}>
          {title}
        </h2>
        {text && <p aria-live={live ? 'polite' : undefined}>{text}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
