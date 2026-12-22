import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { t, useT } from '@/i18n';
import styles from './TryQuestion.module.scss';

const IDEAS = [
  { id: 'tilt', get text() { return t('tryQuestion.ideas.tilt'); } },
  { id: 'angle', get text() { return t('tryQuestion.ideas.angle'); } },
  { id: 'days', get text() { return t('tryQuestion.ideas.days'); } },
  { id: 'distance', get text() { return t('tryQuestion.ideas.distance'); } },
];

/** One question to try without an account: write, compare with the ideas, tick. Nothing is sent or stored. */
export function TryQuestion() {
  const t = useT();
  const signedIn = useAuth().status === 'authenticated';
  const [checked, setChecked] = useState(false);
  const [answer, setAnswer] = useState('');
  const [blank, setBlank] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [ticked, setTicked] = useState([]);
  const heading = useRef(null);
  const sheet = useRef(null);
  const moved = useRef(false);

  // The page keeps its place, only this part changes: take the keyboard and the screen reader along.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (checked) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    } else {
      sheet.current?.focus();
    }
  }, [checked]);

  const show = (withAnswer) => {
    moved.current = true;
    setBlank(!withAnswer);
    setTicked([]);
    setEmpty(false);
    setChecked(true);
  };

  const check = () => {
    if (answer.trim()) {
      show(true);
      return;
    }
    setEmpty(true);
    sheet.current?.focus();
  };

  const back = () => {
    moved.current = true;
    setChecked(false);
  };

  const toggle = (id) => (event) => {
    const on = event.target.checked;
    setTicked((current) => (on ? [...current, id] : current.filter((item) => item !== id)));
  };

  const verdict = () => {
    if (blank) return t('tryQuestion.verdict.blank');
    if (!ticked.length) return t('tryQuestion.verdict.none');
    if (ticked.length === IDEAS.length) return t('tryQuestion.verdict.all');
    return t('tryQuestion.verdict.some', { done: ticked.length, total: IDEAS.length });
  };

  return (
    <section className={styles.try} data-subject="2" aria-labelledby="try-question">
      <div className={styles.cover}>
        <p className={styles.intro}>{t('tryQuestion.intro')}</p>
        <h2 id="try-question" ref={heading} tabIndex={-1} className={styles.question}>
          {t('tryQuestion.question')}
        </h2>
      </div>

      {checked ? (
        <>
          <div className={styles.compare}>
            <section aria-labelledby="try-mine">
              <h3 id="try-mine" className={styles.blockTitle}>
                {t('tryQuestion.wrote')}
              </h3>
              {blank ? <p className={styles.soft}>{t('tryQuestion.wroteNothing')}</p> : <p className={styles.mine}>{answer.trim()}</p>}
              <Button variant="secondary" size="sm" onClick={back}>
                {blank ? t('tryQuestion.tryAgain') : t('tryQuestion.change')}
              </Button>
            </section>
            <fieldset className={styles.ideas} aria-describedby="try-hint">
              <legend className={styles.blockTitle}>{t('tryQuestion.good')}</legend>
              <p id="try-hint" className={styles.soft}>
                {blank ? t('tryQuestion.tickLater') : t('tryQuestion.tick')}
              </p>
              <ul role="list">
                {IDEAS.map(({ id, text }) => (
                  <li key={id}>
                    <label>
                      <input type="checkbox" checked={ticked.includes(id)} onChange={toggle(id)} disabled={blank} />
                      <span>{text}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          </div>
          <div className={styles.verdict}>
            <p role="status">{verdict()}</p>
            <Button to={signedIn ? '/setup' : '/register'}>{t('tryQuestion.start')}</Button>
          </div>
        </>
      ) : (
        <>
          <textarea
            ref={sheet}
            className={styles.sheet}
            aria-labelledby="try-question"
            aria-describedby={empty ? 'try-empty' : undefined}
            aria-invalid={empty || undefined}
            placeholder={t('tryQuestion.placeholder')}
            maxLength={2000}
            value={answer}
            onChange={(event) => {
              setAnswer(event.target.value);
              setEmpty(false);
            }}
          />
          {empty && (
            <p id="try-empty" role="alert" className={styles.empty}>
              {t('tryQuestion.empty')}
            </p>
          )}
          <div className={styles.actions}>
            <Button onClick={check}>
              {t('tryQuestion.check')}
            </Button>
            <Button variant="secondary" onClick={() => show(false)}>
              {t('tryQuestion.notSure')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
