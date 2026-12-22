import { AudioLines, ScanText } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { formatPercent, t, useT } from '@/i18n';
import styles from './MaterialOcrStatus.module.scss';

const LANGUAGE_NAMES = { get eng() { return t('languages.en'); }, get lit() { return t('languages.lt'); }, get rus() { return t('languages.ru'); } };

/**
 * OCR state of an uploaded material (feature #6): progress while a scanned PDF is being read,
 * and an "OCR text — check for errors" badge once its text came from text recognition.
 */
export function MaterialOcrStatus({ material }) {
  const t = useT();
  const isAudio = material.kind === 'audio';
  if (material.status === 'processing') {
    const { done = 0, total = 0 } = material.ocrInfo ?? {};
    const value = total ? Math.round((done / total) * 100) : null;
    return (
      <div className={styles.progress}>
        <ProgressBar
          value={value}
          size="sm"
          tone="accent"
          label={isAudio ? (total ? t('ocr.listening', { done, total }) : t('ocr.preparingAudio')) : total ? t('ocr.reading', { done, total }) : t('ocr.preparing')}
          showValue={Boolean(total)}
        />
        <p className={styles.hint}>{t('ocr.hint')}</p>
      </div>
    );
  }
  if (material.status === 'ready' && isAudio) {
    return (
      <p className={styles.ocr}>
        <Badge tone="warning" size="sm" icon={AudioLines}>
          {t('ocr.audioBadge')}
        </Badge>
      </p>
    );
  }
  if (material.status !== 'ready' || !material.ocr) return null;
  const info = material.ocrInfo ?? {};
  const languages = (info.languages ?? []).map((code) => LANGUAGE_NAMES[code] ?? code).join(', ');
  const details = [
    info.ocrPages ? t('ocr.pages', { count: info.ocrPages }) : null,
    languages || null,
    Number.isFinite(info.confidence) ? t('ocr.confidence', { percent: formatPercent(info.confidence / 100) }) : null,
    info.skippedPages ? t('ocr.skipped', { count: info.skippedPages }) : null,
  ].filter(Boolean);
  return (
    <p className={styles.ocr}>
      <Badge tone="warning" size="sm" icon={ScanText} title={t('ocr.badgeTitle')}>
        {t('ocr.badge')}
      </Badge>
      {details.length > 0 && <span className={styles.details}>{details.join(' · ')}</span>}
    </p>
  );
}
