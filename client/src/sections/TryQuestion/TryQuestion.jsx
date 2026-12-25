import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, RotateCw } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/i18n';
import { cx } from '@/utils/cx';
import { computeExamDate, saveTryDraft } from './tryDraft';
import { TRY_DAY_OPTIONS, TRY_TOPICS, estimateDailyMinutes } from './tryTopics';
import styles from './TryQuestion.module.scss';

/**
 * 3-step guest exam check on the landing page (100% browser-only, no backend/AI call):
 * 1) pick subject name/topic & days until exam -> 2) answer 1 question & tick ideas ->
 * 3) view personalized mini-plan + flip flashcard -> register/login with prefilled Setup draft.
 */
export function TryQuestion() {
  const t = useT();
  const signedIn = useAuth().status === 'authenticated';
  const [step, setStep] = useState('setup'); // 'setup' | 'question' | 'compare' | 'plan'
  const [topicId, setTopicId] = useState(TRY_TOPICS[0].id);
  const [subjectName, setSubjectName] = useState('');
  const [daysLeft, setDaysLeft] = useState(7);
  const [answer, setAnswer] = useState('');
  const [blank, setBlank] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [ticked, setTicked] = useState([]);
  const [flipped, setFlipped] = useState(false);

  const heading = useRef(null);
  const sheet = useRef(null);
  const moved = useRef(false);

  const topic = TRY_TOPICS.find((item) => item.id === topicId) ?? TRY_TOPICS[0];
  const ideas = topic.ideaIds.map((id) => ({ id, text: t(`tryQuestion.topics.${topic.id}.ideas.${id}`) }));
  const displaySubject = subjectName.trim() || t(`tryQuestion.topics.${topic.id}.label`);
  const stepNumber = step === 'setup' ? 1 : step === 'plan' ? 3 : 2;

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (step === 'question') {
      sheet.current?.focus();
      return;
    }
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, [step]);

  const persistDraft = () => {
    saveTryDraft({
      name: subjectName.trim(), // the sample's own subject is not the student's
      examDate: computeExamDate(daysLeft),
    });
  };

  const startCheck = (event) => {
    event.preventDefault();
    moved.current = true;
    setAnswer('');
    setBlank(false);
    setEmpty(false);
    setTicked([]);
    setFlipped(false);
    persistDraft();
    setStep('question');
  };

  const showCompare = (withAnswer) => {
    moved.current = true;
    setBlank(!withAnswer);
    setTicked([]);
    setEmpty(false);
    setStep('compare');
  };

  const checkAnswer = () => {
    if (answer.trim()) {
      showCompare(true);
      return;
    }
    setEmpty(true);
    sheet.current?.focus();
  };

  const openPlan = () => {
    moved.current = true;
    setFlipped(false);
    persistDraft();
    setStep('plan');
  };

  const restart = () => {
    moved.current = true;
    setAnswer('');
    setBlank(false);
    setEmpty(false);
    setTicked([]);
    setFlipped(false);
    setStep('setup');
  };

  const toggle = (id) => (event) => {
    const on = event.target.checked;
    setTicked((current) => (on ? [...current, id] : current.filter((item) => item !== id)));
  };

  const verdict = () => {
    if (blank) return t('tryQuestion.verdict.blank');
    if (!ticked.length) return t('tryQuestion.verdict.none');
    if (ticked.length === ideas.length) return t('tryQuestion.verdict.all');
    return t('tryQuestion.verdict.some', { done: ticked.length, total: ideas.length });
  };

  const missedCount = blank ? ideas.length : ideas.length - ticked.length;
  const dailyMinutes = estimateDailyMinutes(daysLeft, missedCount);
  const setupState = { from: '/setup' };

  return (
    <section className={styles.try} data-subject="2" aria-labelledby="try-question">
      <div className={styles.cover}>
        <div className={styles.topMeta}>
          <p className={styles.intro}>{t('tryQuestion.intro')}</p>
          <span className={styles.stepBadge} aria-live="polite">
            {t('tryQuestion.stepLabel', { current: stepNumber, total: 3 })}
          </span>
        </div>
        <h2 id="try-question" ref={heading} tabIndex={-1} className={styles.question}>
          {step === 'setup' && t('tryQuestion.setup.heading')}
          {(step === 'question' || step === 'compare') && t(`tryQuestion.topics.${topic.id}.question`)}
          {step === 'plan' && t('tryQuestion.plan.heading', { subject: displaySubject || t('tryQuestion.plan.defaultSubject') })}
        </h2>
      </div>

      {step === 'setup' && (
        <form className={styles.setupForm} onSubmit={startCheck}>
          <div className={styles.field}>
            <label htmlFor="try-subject" className={styles.fieldLabel}>
              {t('tryQuestion.setup.subjectLabel')}
            </label>
            <input
              id="try-subject"
              type="text"
              className={styles.textInput}
              value={subjectName}
              maxLength={80}
              placeholder={t('tryQuestion.setup.subjectPlaceholder')}
              onChange={(event) => setSubjectName(event.target.value)}
            />
          </div>

          <fieldset className={styles.pillsGroup}>
            <legend className={styles.fieldLabel}>{t('tryQuestion.setup.pickTopic')}</legend>
            <div className={styles.pills}>
              {TRY_TOPICS.map((item) => {
                const active = item.id === topicId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={cx(styles.pill, active && styles.pillActive)}
                    onClick={() => setTopicId(item.id)}
                  >
                    {t(`tryQuestion.topics.${item.id}.label`)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className={styles.pillsGroup}>
            <legend className={styles.fieldLabel}>{t('tryQuestion.setup.whenLabel')}</legend>
            <div className={cx(styles.pills, styles.dayPills)}>
              {TRY_DAY_OPTIONS.map((days) => {
                const active = days === daysLeft;
                return (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={active}
                    className={cx(styles.pill, active && styles.pillActive)}
                    onClick={() => setDaysLeft(days)}
                  >
                    {t('tryQuestion.setup.dayOption', { days })}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className={styles.actions}>
            <Button type="submit" iconRight={ArrowRight}>
              {t('tryQuestion.setup.startCheck')}
            </Button>
          </div>
        </form>
      )}

      {step === 'question' && (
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
            <Button onClick={checkAnswer}>{t('tryQuestion.check')}</Button>
            <Button variant="secondary" onClick={() => showCompare(false)}>
              {t('tryQuestion.notSure')}
            </Button>
            <Button variant="ghost" size="sm" onClick={restart}>
              {t('tryQuestion.changeExam')}
            </Button>
          </div>
        </>
      )}

      {step === 'compare' && (
        <>
          <div className={styles.compare}>
            <section aria-labelledby="try-mine">
              <h3 id="try-mine" className={styles.blockTitle}>
                {t('tryQuestion.wrote')}
              </h3>
              {blank ? <p className={styles.soft}>{t('tryQuestion.wroteNothing')}</p> : <p className={styles.mine}>{answer.trim()}</p>}
              <Button variant="secondary" size="sm" onClick={() => { moved.current = true; setStep('question'); }}>
                {blank ? t('tryQuestion.tryAgain') : t('tryQuestion.change')}
              </Button>
            </section>
            <fieldset className={styles.ideas} aria-describedby="try-hint">
              <legend className={styles.blockTitle}>{t('tryQuestion.good')}</legend>
              <p id="try-hint" className={styles.soft}>
                {blank ? t('tryQuestion.tickLater') : t('tryQuestion.tick')}
              </p>
              <ul role="list">
                {ideas.map(({ id, text }) => (
                  <li key={id}>
                    <label>
                      <Checkbox checked={ticked.includes(id)} onChange={toggle(id)} disabled={blank} />
                      <span>{text}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          </div>
          <div className={styles.verdict}>
            <p role="status">{verdict()}</p>
            <Button iconRight={ArrowRight} onClick={openPlan}>
              {t('tryQuestion.seePlan')}
            </Button>
          </div>
        </>
      )}

      {step === 'plan' && (
        <>
          <div className={styles.planBody}>
            <p className={styles.summary}>
              <CalendarDays aria-hidden="true" />
              <span>
                {blank
                  ? t('tryQuestion.plan.summaryBlank', { days: daysLeft, minutes: dailyMinutes })
                  : t('tryQuestion.plan.summary', { days: daysLeft, done: ticked.length, total: ideas.length, minutes: dailyMinutes })}
              </span>
            </p>

            <ol className={styles.miniPlan}>
              <li>
                <span className={styles.dayTag}>{t('tryQuestion.plan.dayLabel', { day: 1 })}</span>
                <div>
                  <strong>{t('tryQuestion.plan.day1Title')}</strong>
                  <p>{missedCount > 0 ? t('tryQuestion.plan.day1Text', { missed: missedCount }) : t('tryQuestion.plan.day1AllGood')}</p>
                </div>
              </li>
              <li>
                <span className={styles.dayTag}>{t('tryQuestion.plan.dayLabel', { day: 2 })}</span>
                <div>
                  <strong>{t('tryQuestion.plan.day2Title')}</strong>
                  <p>{t('tryQuestion.plan.day2Text')}</p>
                </div>
              </li>
              <li>
                <span className={styles.dayTag}>{t('tryQuestion.plan.dayLabel', { day: 3 })}</span>
                <div>
                  <strong>{t('tryQuestion.plan.day3Title')}</strong>
                  <p>{t('tryQuestion.plan.day3Text')}</p>
                </div>
              </li>
            </ol>

            <div className={styles.cardBlock}>
              <div className={styles.cardMeta}>
                <span className={styles.fieldLabel}>{t('tryQuestion.plan.cardTitle')}</span>
                <span className={styles.soft}>{t('tryQuestion.plan.cardHint')}</span>
              </div>
              <button
                type="button"
                className={cx(styles.flashcard, flipped && styles.flashcardFlipped)}
                aria-pressed={flipped}
                onClick={() => setFlipped((current) => !current)}
              >
                <span className={styles.cardSide}>
                  {flipped ? t('tryQuestion.plan.cardAnswer') : t('tryQuestion.plan.cardQuestion')}
                </span>
                <span className={styles.cardText}>
                  {flipped ? t(`tryQuestion.topics.${topic.id}.cardBack`) : t(`tryQuestion.topics.${topic.id}.cardFront`)}
                </span>
                <RotateCw className={styles.flipIcon} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className={styles.verdict}>
            <p>{t('tryQuestion.plan.gapNote')}</p>
            <div className={styles.planCtas}>
              <Button to={signedIn ? '/setup' : '/register'} state={signedIn ? undefined : setupState} iconRight={ArrowRight}>
                {t('tryQuestion.plan.saveCta')}
              </Button>
              <div className={styles.planLinks}>
                {!signedIn && (
                  <Link to="/login" state={setupState} className={styles.loginLink}>
                    {t('tryQuestion.plan.haveAccount')}
                  </Link>
                )}
                <button type="button" className={styles.resetLink} onClick={restart}>
                  {t('tryQuestion.plan.tryOther')}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
