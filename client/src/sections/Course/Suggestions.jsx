import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Spinner } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { addRecallQuestions, getSuggestions } from '@/services/recall.service';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './Course.module.scss';

/** Questions taken from the slides. Nothing is ticked: the student keeps the ones that fit. */
export function Suggestions({ subjectId, hasMaterials, preparing, onAdded, onClose }) {
  const t = useT();
  const fetcher = useCallback((signal) => getSuggestions(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  const [ticked, setTicked] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Ask again when the slides are sorted; what is ticked stays ticked (kept by text).
  const wasPreparing = useRef(preparing);
  useEffect(() => {
    if (wasPreparing.current && !preparing) reload();
    wasPreparing.current = preparing;
  }, [preparing, reload]);

  const picked = (data ?? []).filter((item) => ticked.includes(item.text));
  const toggle = (text) => setTicked((current) => (current.includes(text) ? current.filter((item) => item !== text) : [...current, text]));

  const submit = async (event) => {
    event.preventDefault();
    if (!picked.length) return;
    setSaving(true);
    setSaveError('');
    try {
      const items = picked.map(({ text, group }) => (group ? { text, group } : { text }));
      onAdded(await addRecallQuestions(subjectId, items, 'suggested'));
    } catch (failure) {
      setSaveError(getErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  };

  let body;
  if (initialLoading) body = <Spinner label={t('courses.suggest.loading')} showLabel />;
  else if (!data) body = <ErrorState title={t('courses.suggest.failed')} error={error} onRetry={reload} />;
  else if (!data.length) {
    const reason = preparing ? t('courses.suggest.preparing') : hasMaterials ? t('courses.suggest.none') : t('courses.suggest.noSlides');
    body = (
      <>
        <p className={styles.reason}>{reason}</p>
        {!preparing && (
          <Button to={`/setup?subject=${subjectId}`} icon={Upload}>
            {t('courses.addFiles')}
          </Button>
        )}
      </>
    );
  } else {
    body = (
      <form onSubmit={submit}>
        <p className={styles.soft}>{t('courses.suggest.hint')}</p>
        <fieldset className={styles.choices} disabled={saving}>
          <legend className="visually-hidden">{t('courses.suggest.title')}</legend>
          {data.map((item) => (
            <label key={item.text} className={styles.choice}>
              <Checkbox size="md" checked={ticked.includes(item.text)} onChange={() => toggle(item.text)} />
              <span>
                {item.text}
                {item.group && <span className={styles.origin}>{item.group}</span>}
              </span>
            </label>
          ))}
        </fieldset>
        {saveError && (
          <p role="alert" className={styles.problem}>
            {saveError}
          </p>
        )}
        <Button type="submit" size="lg" loading={saving} disabled={!picked.length}>
          {picked.length ? t('courses.suggest.add', { count: picked.length }) : t('courses.suggest.addNone')}
        </Button>
      </form>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="suggestions-title">
      <div className={styles.cardHead}>
        <h2 id="suggestions-title" className={styles.heading}>
          {t('courses.suggest.title')}
        </h2>
        {onClose && (
          <Button variant="ghost" size="sm" icon={X} onClick={onClose}>
            {t('courses.suggest.close')}
          </Button>
        )}
      </div>
      {body}
    </section>
  );
}
