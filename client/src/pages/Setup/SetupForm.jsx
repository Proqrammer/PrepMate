import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { useAuth } from '@/hooks/useAuth';
import { MATERIAL_ACCEPT_ATTRIBUTE, MAX_FILE_SIZE_MB, MAX_FILES_PER_UPLOAD } from '@/utils/files';
import { formatList, useT } from '@/i18n';
import { FileField } from './FileField';
import { QuestionListField } from './QuestionListField';
import { NO_LIST, toList } from './questionList';
import { setupRunner } from './setupStore';
import styles from './Setup.module.scss';

/** More files or the lecturer's list for a course that exists ({ id, name, files }). A new one begins with sections/StartFile. */
export function SetupForm({ course, resumed = false, onOther }) {
  const t = useT();
  const { user } = useAuth();
  const [slides, setSlides] = useState([]);
  const [list, setList] = useState(NO_LIST);
  const [problem, setProblem] = useState('');

  const submit = (event) => {
    event.preventDefault();
    const chosen = { userId: user.id, files: slides, list: toList(list) };
    if (!slides.length && !chosen.list) setProblem(t('setup.nothingChosen'));
    else setupRunner.start({ ...chosen, subjectId: course.id, name: course.name });
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title={t('setup.addTitle', { name: course.name })}
        description={resumed ? t('setup.resumed') : undefined}
        back={resumed ? undefined : { to: `/subjects/${course.id}/questions`, label: t('setup.backToCourse') }}
        actions={
          resumed && (
            <Button variant="secondary" icon={Plus} onClick={onOther}>
              {t('setup.otherExam')}
            </Button>
          )
        }
      />

      <form className={styles.form} onSubmit={submit} noValidate>
        {course.files.length > 0 && <p className={styles.there}>{t('setup.alreadyThere', { files: formatList(course.files) })}</p>}
        <FileField
          label={t('setup.slides.label')}
          buttonLabel={slides.length ? t('setup.slides.more') : t('setup.slides.choose')}
          hint={t('setup.slides.hint', { max: MAX_FILES_PER_UPLOAD, size: MAX_FILE_SIZE_MB })}
          accept={MATERIAL_ACCEPT_ATTRIBUTE}
          files={slides}
          onChange={setSlides}
          multiple
          audio
        />
        <QuestionListField value={list} onChange={setList} hint={t('setup.list.formats', { size: MAX_FILE_SIZE_MB })} />
        {problem && (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        )}
        <div className={styles.actions}>
          <Button type="submit" size="lg">
            {t('setup.addFiles')}
          </Button>
        </div>
      </form>
    </div>
  );
}
