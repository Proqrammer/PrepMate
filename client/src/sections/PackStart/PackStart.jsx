import { useState } from 'react';
import { BookOpenCheck, CircleAlert, ClipboardList, FilePlus, FileX, ScanText } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { JobProgress } from '@/sections/GeneratePanel/GeneratePanel';
import { MaterialOcrStatus } from '@/sections/OcrStatus/MaterialOcrStatus';
import { useToast } from '@/hooks/useToast';
import { setMaterialRole } from '@/services/examQuestions.service';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import { listFiles } from './packState';
import styles from './PackStart.module.scss';

const ICONS = { reading: ScanText, failed: CircleAlert, list: ClipboardList, unreadable: FileX };

/**
 * A subject that has files but no notes yet: what happens now, or the one button that is needed. It stands in every part of the
 * subject that lives from the notes and on top of the files, so nobody has to look for the way on. `state`: see packState.js.
 */
export function PackStart({ state, materials, polling, problem, starting, onStart, onFilesUsed, onGoToMaterials }) {
  const t = useT();
  const toast = useToast();
  const [switching, setSwitching] = useState(false);
  const Icon = ICONS[state] ?? BookOpenCheck;
  const lists = listFiles(materials);

  // The questions that were taken out of the file stay: nothing to confirm.
  const useLists = async () => {
    setSwitching(true);
    try {
      for (const file of lists) {
        const { material } = await setMaterialRole(file.id, 'material');
        onFilesUsed(material);
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSwitching(false);
    }
  };

  const text = {
    reading: t('generate.start.readingText'),
    working: t('generate.start.workingText'),
    failed: problem || serverText(polling.job?.error) || t('generate.failedText'),
    list: t('generate.start.listText', { count: lists.length }),
    unreadable: t('generate.start.unreadableText'),
  }[state];

  return (
    <section className={styles.card} aria-labelledby="pack-start-title" aria-busy={state === 'working' || state === 'reading'}>
      <span className={styles.icon} aria-hidden="true">
        <Icon />
      </span>
      <div className={styles.text} role={state === 'failed' ? 'alert' : undefined}>
        <h2 id="pack-start-title" className={styles.title}>
          {t(`generate.start.${state}`, { count: lists.length })}
        </h2>
        {text && <p>{text}</p>}
      </div>

      {state === 'working' && <JobProgress polling={polling} />}
      {state === 'reading' && materials.filter((material) => material.status === 'processing').map((material) => <MaterialOcrStatus key={material.id} material={material} />)}

      {(state === 'ready' || state === 'failed') && (
        <Button size="lg" variant="accent" icon={BookOpenCheck} onClick={onStart} loading={starting}>
          {t('generate.start.button')}
        </Button>
      )}
      {state === 'list' && (
        <div className={styles.actions}>
          <Button size="lg" variant="accent" icon={BookOpenCheck} onClick={useLists} loading={switching}>
            {t('generate.start.useList', { count: lists.length })}
          </Button>
          {onGoToMaterials && (
            <Button size="lg" variant="secondary" icon={FilePlus} onClick={onGoToMaterials}>
              {t('generate.start.addLecture')}
            </Button>
          )}
        </div>
      )}
      {state === 'unreadable' && onGoToMaterials && (
        <Button size="lg" variant="accent" icon={FilePlus} onClick={onGoToMaterials}>
          {t('generate.start.otherFile')}
        </Button>
      )}
    </section>
  );
}
