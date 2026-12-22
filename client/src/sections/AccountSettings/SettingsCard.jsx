import { cx } from '@/utils/cx';
import styles from './SettingsCard.module.scss';

/**
 * One card of the account page: what it is about on top (with an optional control at the right), then divided rows.
 * `icon`, or `avatar` (initials) for the person.
 */
export function SettingsCard({ id, titleId, icon: Icon, avatar, title, text, action, tone, children }) {
  return (
    <section id={id} className={cx(styles.card, tone === 'danger' && styles.danger)} aria-labelledby={titleId}>
      <header className={styles.head}>
        {Icon && (
          <span className={styles.icon} aria-hidden="true">
            <Icon />
          </span>
        )}
        {avatar && (
          <span className={styles.avatar} aria-hidden="true">
            {avatar}
          </span>
        )}
        <div className={styles.headText}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          {text && <p className={styles.text}>{text}</p>}
        </div>
        {action && <div className={styles.headAction}>{action}</div>}
      </header>
      {children}
    </section>
  );
}

/**
 * One setting: its name and explanation on the left, the control on the right.
 * `inline`: small controls stay on the right on phones too. `htmlFor`: id of the control (makes the name its label).
 * `ownLabel`: the control has a label of its own, so screen readers skip the name.
 */
export function SettingRow({ label, hint, hintId, htmlFor, ownLabel = false, inline = false, children }) {
  const Name = htmlFor ? 'label' : 'span';
  return (
    <div className={cx(styles.row, inline && styles.inline)}>
      <div className={styles.rowText}>
        <Name className={styles.name} htmlFor={htmlFor} aria-hidden={ownLabel || undefined}>
          {label}
        </Name>
        {hint && (
          <div id={hintId} className={styles.hint}>
            {hint}
          </div>
        )}
      </div>
      <div className={styles.control}>{children}</div>
    </div>
  );
}

/** Full-width part of a card between its rows. */
export function SettingBlock({ children, className }) {
  return <div className={cx(styles.block, className)}>{children}</div>;
}

/** Last line of a card with a form: a note on the left, the buttons on the right. */
export function SettingsFooter({ note, children }) {
  return (
    <div className={styles.footer}>
      {note && <div className={styles.note}>{note}</div>}
      <div className={styles.buttons}>{children}</div>
    </div>
  );
}

/** On/off setting: a native checkbox that looks and reads like a switch. */
export function Switch({ className, ...rest }) {
  return <input type="checkbox" role="switch" className={cx(styles.switch, className)} {...rest} />;
}
