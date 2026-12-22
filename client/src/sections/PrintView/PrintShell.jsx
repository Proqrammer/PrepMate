import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { cx } from '@/utils/cx';
import styles from './PrintShell.module.scss';

/**
 * Page around something to print: top bar, settings beside the paper and the paper itself.
 * Only the paper is printed. In narrow windows the order is: settings, paper, `choices`.
 */
export function PrintShell({ backTo, backLabel, title, titleAs: Title = 'h1', actions, panelLabel, settings, choices, choicesLabel, paperRef, paperClassName, children }) {
  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <Button to={backTo} variant="ghost" size="sm" icon={ArrowLeft} className={styles.back}>
          {backLabel}
        </Button>
        <Title className={styles.title}>{title}</Title>
        <div className={styles.actions}>{actions}</div>
      </header>

      <div className={cx(styles.layout, !settings && styles.single)}>
        {settings && (
          <div className={styles.panel}>
            <section className={styles.part} aria-label={panelLabel}>
              <h2 className={styles.partTitle}>{panelLabel}</h2>
              {settings}
            </section>
            {choices && (
              <aside className={cx(styles.part, styles.choices)} aria-label={choicesLabel}>
                <h2 className={styles.partTitle}>{choicesLabel}</h2>
                {choices}
              </aside>
            )}
          </div>
        )}
        <main id="main" className={cx(styles.paper, paperClassName)} ref={paperRef}>
          {children}
        </main>
      </div>
    </div>
  );
}
