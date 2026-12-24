import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Play, SquareCheckBig, Timer } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Fold } from '@/components/Fold/Fold';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { useToast } from '@/hooks/useToast';
import { createMockExam } from '@/services/mockExams.service';
import { getErrorCode, getErrorMessage } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { percent } from '@/utils/mastery';
import { t, useT } from '@/i18n';
import styles from './MockExamStart.module.scss';

const COUNT_OPTIONS = [5, 10, 15, 20].map((value) => ({ value, label: String(value) }));
const MODE_OPTIONS = [
  { value: 'practice', get label() { return t('setPractice.practice'); }, get text() { return t('mock.start.practiceText'); }, icon: SquareCheckBig },
  { value: 'exam', get label() { return t('mock.start.examMode'); }, get text() { return t('mock.start.examText'); }, icon: Timer },
];
const FOCUS_OPTIONS = [
  { value: 'all', get label() { return t('common.allTopics'); } },
  { value: 'weak', get label() { return t('mock.start.weakest'); } },
  { value: 'choose', get label() { return t('mock.start.choose'); } },
];
// Same rule as the server: 1.5 min per multiple-choice and 6 min per open question (~30 % open).
const OPEN_SHARE = 0.3;
const suggestedMinutes = (count) => {
  const open = Math.max(1, Math.round(count * OPEN_SHARE));
  return Math.max(1, Math.ceil((count - open) * 1.5 + open * 6));
};
const LEVEL_LABEL = {
  get weak() { return t('cheatSheet.weak'); },
  get not_started() { return t('mock.levels.notStarted'); },
};

export function MockExamStart({ subjectId, topics, questionCount, mastery }) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [count, setCount] = useState(10);
  const [mode, setMode] = useState(() => (searchParams.get('mode') === 'exam' ? 'exam' : 'practice'));
  const [focus, setFocus] = useState(() => (searchParams.get('focus') === 'weak' ? 'weak' : 'all'));
  const [topicIds, setTopicIds] = useState([]);
  const [customMinutes, setCustomMinutes] = useState('');
  const [chosen] = useState(() => searchParams.has('focus') || searchParams.has('mode')); // came from a link that says how
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  // Deep links from the Progress tab (?focus=weak, ?mode=exam) preselect once, then leave the URL.
  useEffect(() => {
    if (!searchParams.has('focus') && !searchParams.has('mode')) return;
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete('focus');
        next.delete('mode');
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  const suggested = suggestedMinutes(Math.min(count, questionCount || count));
  const minutesValue = customMinutes === '' ? String(suggested) : customMinutes;
  const minutes = Number(minutesValue);
  const minutesInvalid = mode === 'exam' && (!Number.isInteger(minutes) || minutes < 1 || minutes > 300);

  const weakPreview = useMemo(
    () =>
      (mastery?.topics ?? [])
        .filter((t) => t.level === 'weak' || t.level === 'not_started')
        // Same order the server uses: weak (lowest mastery first), then never practised.
        .sort((a, b) => (a.level === b.level ? (a.mastery ?? 0) - (b.mastery ?? 0) || a.order - b.order : a.level === 'weak' ? -1 : 1))
        .slice(0, 4),
    [mastery],
  );
  const practisedAny = (mastery?.topics ?? []).some((t) => t.level !== 'not_started');

  const toggleTopic = (id) =>
    setTopicIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const start = async () => {
    if (minutesInvalid) return;
    setStarting(true);
    setError('');
    try {
      const mockExam = await createMockExam(subjectId, {
        questionCount: count,
        topicIds: focus === 'choose' ? topicIds : [],
        focus: focus === 'weak' ? 'weak' : undefined,
        mode,
        timeLimitMinutes: mode === 'exam' && customMinutes !== '' ? minutes : undefined,
      });
      navigate(`/mock-exams/${mockExam.id}`);
    } catch (startError) {
      setStarting(false);
      const message =
        getErrorCode(startError) === 'NO_QUESTIONS'
          ? t('mock.start.noneForSelection')
          : getErrorMessage(startError);
      setError(message);
      toast.error(message);
    }
  };

  const disabled = !questionCount || (focus === 'choose' && topicIds.length === 0);
  const focusOptions = topics.length > 1 ? FOCUS_OPTIONS : FOCUS_OPTIONS.slice(0, 2);

  return (
    <section className={styles.card} aria-labelledby="mock-start-title">
      <h2 id="mock-start-title" className={styles.title}>
        {t('mock.title')}
      </h2>
      <p className={styles.sum}>{[t('units.questions', { count: Math.min(count, questionCount || count) }), mode === 'exam' && !minutesInvalid && t('mock.timedMinutes', { count: minutes }), focus === 'weak' && t('mock.weakTopics')].filter(Boolean).join(', ')}</p>

      {error && (
        <Callout tone="danger" role="alert">
          {error}
        </Callout>
      )}

      <Button
        size="lg"
        variant="accent"
        icon={mode === 'exam' ? Timer : Play}
        onClick={start}
        loading={starting}
        disabled={disabled || minutesInvalid}
        fullWidth
      >
        {mode === 'exam' ? t('mock.start.startTimed', { minutes: minutesInvalid ? '–' : minutes }) : t('mock.start.title')}
      </Button>
      {!questionCount && <p className={styles.note}>{t('mock.start.needQuestions')}</p>}

      <Fold title={t('mock.start.options')} defaultOpen={chosen} className={styles.options}>
        <fieldset className={styles.modes}>
          <legend>{t('mock.start.mode')}</legend>
          {MODE_OPTIONS.map(({ value, label, text, icon: Icon }) => (
            <label key={value} className={cx(styles.mode, mode === value && styles.modeOn)}>
              <input type="radio" name="mock-mode" value={value} checked={mode === value} onChange={() => setMode(value)} />
              <Icon aria-hidden="true" />
              <span className={styles.modeText}>
                <strong>{label}</strong>
                <span>{text}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <SegmentedControl legend={t('startRoom.questionCount')} options={COUNT_OPTIONS} value={count} onChange={setCount} />
        {questionCount > 0 && questionCount < count && (
          <p className={styles.note}>{t('mock.start.onlyAvailable', { count: questionCount })}</p>
        )}

        {mode === 'exam' && (
          <div className={styles.timeField}>
            <label htmlFor="mock-time-limit" className={styles.timeLabel}>
              {t('mock.start.timeLimit')}
            </label>
            <input
              id="mock-time-limit"
              type="number"
              inputMode="numeric"
              min={1}
              max={300}
              step={1}
              value={minutesValue}
              onChange={(event) => setCustomMinutes(event.target.value)}
              className={styles.timeInput}
              aria-describedby="mock-time-hint"
              aria-invalid={minutesInvalid || undefined}
            />
            <p id="mock-time-hint" className={styles.hint}>
              {minutesInvalid
              ? t('mock.start.minutesInvalid')
              : t('mock.start.suggested', { count: suggested })}
              {customMinutes !== '' && !minutesInvalid && Number(customMinutes) !== suggested && (
                <>
                  {' '}
                  <button type="button" className={styles.linkButton} onClick={() => setCustomMinutes('')}>
                    {t('mock.start.useSuggestion')}
                  </button>
                </>
              )}
            </p>
          </div>
        )}

        <SegmentedControl legend={t('mock.start.from')} options={focusOptions} value={focus} onChange={setFocus} />

        {focus === 'weak' && (
          <div className={styles.weakBox}>
            {weakPreview.length ? (
            <>
              <p className={styles.weakIntro}>{t('mock.start.weakIntro')}</p>
              <ul className={styles.weakList} role="list">
                {weakPreview.map((topic) => (
                  <li key={topic.topicId}>
                    <span className={styles.weakTitle}>{topic.title}</span>
                    <span className={styles.weakLevel}>
                      {LEVEL_LABEL[topic.level]}
                      {topic.mastery !== null ? ` · ${percent(topic.mastery)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <p className={styles.hint}>{t('mock.start.weakRest')}</p>
            </>
          ) : (
            <p className={styles.weakIntro}>
              {practisedAny
                ? t('mock.start.noWeak')
                : t('mock.start.notPractised')}
            </p>
          )}
          </div>
        )}

        {focus === 'choose' && (
          <fieldset className={styles.topicList}>
            <legend className="visually-hidden">{t('mock.start.limitTopics')}</legend>
            {topics.map((topic) => (
              <label key={topic.id} className={styles.topic}>
                <Checkbox checked={topicIds.includes(topic.id)} onChange={() => toggleTopic(topic.id)} />
                <span>{topic.title}</span>
              </label>
            ))}
            <p className={styles.hint}>{topicIds.length ? t('mock.start.topicsSelected', { count: topicIds.length }) : t('mock.start.selectTopic')}</p>
          </fieldset>
        )}

      </Fold>
    </section>
  );
}
