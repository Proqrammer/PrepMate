import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Modal } from '@/components/Modal/Modal';
import { Spinner } from '@/components/Spinner/Spinner';
import { usePageImage } from '@/hooks/usePageImage';
import { useT } from '@/i18n';
import { PageViewerContext } from './pageViewerContext';
import styles from './PageViewer.module.scss';

function Page({ material, number, onChange }) {
  const t = useT();
  const { url, failed } = usePageImage(material.id, number);
  const numbers = useMemo(() => material.pages?.images ?? [], [material.pages?.images]);
  const at = numbers.indexOf(number);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'ArrowLeft' && at > 0) onChange(numbers[at - 1]);
      if (event.key === 'ArrowRight' && at < numbers.length - 1) onChange(numbers[at + 1]);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [at, numbers, onChange]);

  return (
    <>
      <div className={styles.stage}>
        {url && <img src={url} alt={t('sources.pageOf', { name: material.originalName, number })} />}
        {!url && !failed && <Spinner showLabel label={t('sources.loading')} />}
        {failed && <Callout tone="danger">{t('sources.failed')}</Callout>}
      </div>
      <div className={styles.controls}>
        <Button variant="secondary" size="sm" icon={ChevronLeft} disabled={at <= 0} onClick={() => onChange(numbers[at - 1])}>
          {t('common.previous')}
        </Button>
        <span aria-live="polite">{t('sources.position', { number, total: numbers.at(-1) })}</span>
        <Button variant="secondary" size="sm" iconRight={ChevronRight} disabled={at >= numbers.length - 1} onClick={() => onChange(numbers[at + 1])}>
          {t('common.next')}
        </Button>
      </div>
    </>
  );
}

/** Opens the slide or page a statement comes from. `materials`: files of the subject with `pages`. */
export function PageViewerProvider({ materials, children }) {
  const [shown, setShown] = useState(null); // { material, number }
  const byId = useMemo(() => new Map(materials.map((material) => [material.id, material])), [materials]);
  const setNumber = useCallback((number) => setShown((current) => ({ ...current, number })), []);
  const value = useMemo(
    () => ({
      hasImage: (id, number) => Boolean(byId.get(id)?.pages?.images?.includes(number)),
      figuresOf: (id) => byId.get(id)?.pages?.figures ?? [],
      open: (id, number) => {
        const material = byId.get(id);
        if (material) setShown({ material, number });
      },
    }),
    [byId],
  );
  return (
    <PageViewerContext.Provider value={value}>
      {children}
      <Modal open={Boolean(shown)} onClose={() => setShown(null)} title={shown?.material?.originalName ?? ''} size="xl">
        {shown?.material && <Page material={shown.material} number={shown.number} onChange={setNumber} />}
      </Modal>
    </PageViewerContext.Provider>
  );
}
