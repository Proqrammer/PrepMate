import { useState } from 'react';
import { ClipboardList, FileText, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { MoreMenu } from '@/components/MoreMenu/MoreMenu';
import { Spinner } from '@/components/Spinner/Spinner';
import { useToast } from '@/hooks/useToast';
import { setMaterialRole } from '@/services/examQuestions.service';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';

/**
 * "⋯" of one file: mark it as the lecturer's list of questions (they go to "Lecturer's questions" and the file is left out
 * of the notes) or back, and delete it.
 */
export function MaterialMenu({ material, onRoleChanged, onDelete }) {
  const t = useT();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const isList = material.role === 'exam_questions';

  const change = async (role) => {
    setPending(true);
    try {
      const { material: updated, examQuestionCount } = await setMaterialRole(material.id, role);
      onRoleChanged?.(updated);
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

  const items = [
    material.status === 'ready' &&
      (isList
        ? { label: t('examQuestions.role.useAsMaterial'), icon: FileText, onSelect: () => setConfirmOff(true) }
        : { label: t('examQuestions.role.markAsList'), icon: ClipboardList, onSelect: () => change('exam_questions') }),
    { label: t('common.delete'), icon: Trash2, onSelect: onDelete, danger: true },
  ];

  return (
    <div>
      {pending && !confirmOff ? <Spinner label={t('examQuestions.role.reading')} /> : <MoreMenu items={items} label={`${t('common.moreActions')}: ${material.originalName}`} />}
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
