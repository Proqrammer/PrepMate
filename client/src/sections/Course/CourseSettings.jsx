import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, ChevronDown, FolderOpen, Pencil, Printer, ScrollText, Settings2, Timer, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { useToast } from '@/hooks/useToast';
import { ShareList } from '@/sections/ShareList/ShareList';
import { deleteSubject, updateSubject } from '@/services/subjects.service';
import { getErrorMessage } from '@/utils/errors';
import { validateSubjectName } from '@/utils/validators';
import { formatList, useT } from '@/i18n';
import { InlineEdit } from './InlineEdit';
import styles from './Course.module.scss';

/** What is needed now and then: files, reading, print, sharing, the name, deleting. */
export function CourseSettings({ subject, materials, onRenamed }) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const base = `/subjects/${subject.id}`;
  const links = [
    [`/setup?subject=${subject.id}`, t('courses.addFiles'), Upload],
    [`${base}?tab=materials`, t('courses.settings.files'), FolderOpen],
    [`${base}?tab=notes`, t('courses.settings.reading'), BookOpen],
    [`${base}?tab=mocks`, t('courses.settings.timedPaper'), Timer],
    [`${base}/print`, t('courses.settings.print'), Printer],
    [`${base}/cheatsheet`, t('courses.settings.cheatSheet'), ScrollText],
  ];

  const remove = async () => {
    setDeleting(true);
    try {
      await deleteSubject(subject.id);
      toast.success(t('courses.settings.deleted', { name: subject.name }));
      navigate('/dashboard', { replace: true });
    } catch (error) {
      setDeleting(false);
      toast.error(getErrorMessage(error));
    }
  };

  return (
    <details className={styles.settings}>
      <summary>
        <Settings2 aria-hidden="true" />
        <span>{t('courses.settings.title')}</span>
        <ChevronDown className={styles.arrow} aria-hidden="true" />
      </summary>
      <div className={styles.settingsBody}>
        <p className={styles.soft}>
          {materials.length ? t('courses.settings.fileNames', { files: formatList(materials.map((material) => material.originalName)) }) : t('courses.settings.noFiles')}
        </p>
        <ul role="list" className={styles.links}>
          {links.map(([to, label, Icon]) => (
            <li key={to}>
              <Link to={to}>
                <Icon aria-hidden="true" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <div className={styles.block}>
          <ShareList subjectId={subject.id} />
        </div>
        <div className={styles.manage}>
          <InlineEdit
            openLabel={t('courses.settings.rename')}
            openIcon={Pencil}
            name="name"
            label={t('courses.settings.name')}
            initial={subject.name}
            maxLength={120}
            validate={validateSubjectName}
            onSave={async (name) => onRenamed(await updateSubject(subject.id, { name }))}
          />
          <Button variant="dangerGhost" icon={Trash2} onClick={() => setConfirming(true)}>
            {t('courses.settings.delete')}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        title={t('courses.settings.deleteTitle', { name: subject.name })}
        message={t('courses.settings.deleteText')}
        confirmLabel={t('courses.settings.delete')}
        pending={deleting}
        onConfirm={remove}
        onCancel={() => setConfirming(false)}
      />
    </details>
  );
}
