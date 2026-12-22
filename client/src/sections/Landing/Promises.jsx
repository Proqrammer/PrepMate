import { ArrowRight, FileText, FileX2, Lock, MessageCircleOff, NotebookText, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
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
  // The way of one uploaded file.
  const path = [
    [FileText, t('landing.how.bring.slides'), t('landing.privacy.path.sent')],
    [NotebookText, t('landing.privacy.path.taken'), t('landing.privacy.path.kept')],
    [FileX2, t('landing.privacy.path.deleted'), t('landing.privacy.path.once')],
  ];
  return (
    <section className={cx(styles.section, styles.white)} aria-labelledby="promise-title">
      <div className={cx(styles.inner, styles.aside)}>
        <div className={styles.side} data-reveal="up">
          <h2 id="promise-title" className={styles.title}>
            {t('landing.privacy.title')}
          </h2>
          <ol role="list" className={styles.path}>
            {path.map(([Icon, title, text]) => (
              <li key={title}>
                <Icon aria-hidden="true" />
                <strong>{title}</strong>
                <span>{text}</span>
              </li>
            ))}
          </ol>
          <Link to="/privacy" className={styles.more}>
            {t('common.privacyPolicy')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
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
