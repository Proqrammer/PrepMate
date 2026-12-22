import { FileX2, Lock, MessageCircleOff, Trash2 } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Landing.module.scss';

export function Promises() {
  const t = useT();
  const promises = [
    [MessageCircleOff, t('landing.promise.gapTitle'), t('landing.promise.gapText')],
    [FileX2, t('landing.privacy.files.title'), t('landing.privacy.files.text')],
    [Lock, t('landing.privacy.private.title'), t('landing.privacy.private.text')],
    [Trash2, t('landing.privacy.control.title'), t('landing.privacy.control.text')],
  ];
  return (
    <section className={cx(styles.section, styles.white)} aria-labelledby="promise-title">
      <div className={cx(styles.inner, styles.aside)}>
        <h2 id="promise-title" className={styles.title} data-reveal="up">
          {t('landing.privacy.title')}
        </h2>
        <dl className={styles.promises}>
          {promises.map(([Icon, title, text]) => (
            <div key={title} data-reveal="up">
              <dt>
                <Icon aria-hidden="true" />
                {title}
              </dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
