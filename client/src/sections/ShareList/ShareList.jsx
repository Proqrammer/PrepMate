import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Copy, Link2, Link2Off } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Input } from '@/components/Input/Input';
import { Spinner } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { isLocalOrigin } from '@/services/calendar.service';
import { createShare, getShare, shareUrl, stopShare } from '@/services/share.service';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './ShareList.module.scss';

/** Link to the question list of a course: make it, copy it, stop it. */
export function ShareList({ subjectId }) {
  const t = useT();
  const titleId = useId();
  const addressRef = useRef(null);
  const makeRef = useRef(null);
  const fetcher = useCallback((signal) => getShare(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload, setData } = useFetch(fetcher);
  const [pending, setPending] = useState('');
  const [said, setSaid] = useState(null); // { text, problem }

  // The button that was pressed is gone after making or stopping the link: the keyboard goes on at what
  // took its place.
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (addressRef.current ?? makeRef.current)?.focus();
  }, [data?.token]);

  const run = async (name, action, failed) => {
    setPending(name);
    setSaid(null);
    try {
      await action();
    } catch (err) {
      setSaid({ text: getErrorMessage(err, failed), problem: true });
    } finally {
      setPending('');
    }
  };

  const make = () =>
    run(
      'make',
      async () => {
        const share = await createShare(subjectId);
        moveFocus.current = true;
        setData(share);
      },
      t('share.makeFailed'),
    );

  const stop = () =>
    run(
      'stop',
      async () => {
        await stopShare(subjectId);
        moveFocus.current = true;
        setData((current) => ({ ...current, token: null }));
        setSaid({ text: t('share.stopped') });
      },
      t('share.stopFailed'),
    );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl(data.token));
      setSaid({ text: t('share.copied') });
    } catch {
      // No clipboard (http address, permission): the selected text can still be copied by hand.
      addressRef.current?.focus();
      addressRef.current?.select();
      setSaid({ text: t('share.copyFailed') });
    }
  };

  let body;
  if (initialLoading) body = <Spinner label={t('share.loading')} />;
  else if (!data) body = <ErrorState title={t('share.loadFailed')} error={error} onRetry={reload} />;
  else if (data.token) {
    body = (
      <>
        <Input
          ref={addressRef}
          label={t('share.address')}
          hint={isLocalOrigin() ? t('share.localOnly') : undefined}
          value={shareUrl(data.token)}
          readOnly
          onFocus={(event) => event.target.select()}
        />
        <div className={styles.actions}>
          <Button variant="secondary" icon={Copy} onClick={copy}>
            {t('share.copy')}
          </Button>
          <Button variant="ghost" icon={Link2Off} onClick={stop} loading={pending === 'stop'}>
            {t('share.stop')}
          </Button>
        </div>
      </>
    );
  } else if (!data.count) body = <p className={styles.note}>{t('share.empty')}</p>;
  else {
    body = (
      <Button ref={makeRef} variant="secondary" icon={Link2} onClick={make} loading={pending === 'make'}>
        {t('share.make')}
      </Button>
    );
  }

  return (
    <section className={styles.share} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.title}>
        {t('share.title')}
      </h3>
      <p className={styles.text}>{t('share.text')}</p>
      {body}
      <p className={said?.problem ? styles.problem : styles.note} role="status">
        {said?.text}
      </p>
    </section>
  );
}
