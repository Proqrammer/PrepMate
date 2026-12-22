import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { useToast } from '@/hooks/useToast';
import { setMaterialRole } from '@/services/examQuestions.service';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './MaterialRoleToggle.module.scss';

/**
 * Shown under a material in the Materials list: marks a file as the lecturer's exam-question list
 * (its questions go to the "Exam questions" tab and it is left out of topic generation) or back.
 */
export function MaterialRoleToggle({ material, onChanged }) {
  const t = useT();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const isList = material.role === 'exam_questions';
  if (material.status !== 'ready') return null;

  const change = async (role) => {
    setPending(true);
    try {
      const { material: updated, examQuestionCount } = await setMaterialRole(material.id, role);
      onChanged?.(updated);
      toast.success(
        role === 'exam_questions'
          ? t('examQuestions.role.foundToast', { count: examQuestionCount })
          : t('examQuestions.role.materialAgain', { name: material.originalName }),
      );
      setConfirmOff(false);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={styles.row}>
      {isList ? (
        <>
          <span className={styles.tag}>
            <ClipboardList aria-hidden="true" /> {t('examQuestions.role.isList')}
          </span>
          <button type="button" className={styles.action} disabled={pending} onClick={() => setConfirmOff(true)}>
            {t('examQuestions.role.useAsMaterial')}
          </button>
        </>
      ) : (
        <button type="button" className={styles.action} disabled={pending} onClick={() => change('exam_questions')}>
          <ClipboardList aria-hidden="true" />
          {pending ? t('examQuestions.role.reading') : t('examQuestions.role.markAsList')}
        </button>
      )}
      <ConfirmDialog
        open={confirmOff}
        title={t('examQuestions.role.confirmTitle')}
        message={t('examQuestions.role.confirmText', { name: material.originalName })}
        confirmLabel={t('examQuestions.role.useAsMaterial')}
        tone="primary"
        pending={pending}
        onConfirm={() => change('material')}
        onCancel={() => setConfirmOff(false)}
      />
    </div>
  );
}
