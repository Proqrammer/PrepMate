import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { useAuth } from '@/hooks/useAuth';
import { MATERIAL_ACCEPT_ATTRIBUTE, MAX_FILE_SIZE_MB, MAX_FILES_PER_UPLOAD } from '@/utils/files';
import { todayInputValue } from '@/utils/formatDate';
import { isSupportedLanguage } from '@/utils/languages';
import { collectErrors, validateSubjectName } from '@/utils/validators';
import { formatList, useT } from '@/i18n';
import { FileField } from './FileField';
import { QuestionListField } from './QuestionListField';
import { fromList, NO_LIST, toList } from './questionList';
import { setupRunner } from './setupStore';
import { clearTryDraft } from '@/sections/TryQuestion/tryDraft';
import styles from './Setup.module.scss';

/** A new course, or with `course` ({ id, name, files }) more files or a list for one that exists. `draft`: what was entered before. */
export function SetupForm({ course = null, resumed = false, onOther, draft = null }) {
  const t = useT();
  const { user } = useAuth();
  const nameRef = useRef(null);
  const dateRef = useRef(null);
  const [name, setName] = useState(draft?.payload?.name ?? '');
  const [examDate, setExamDate] = useState(draft?.payload?.examDate ?? '');
  const [slides, setSlides] = useState(draft?.files ?? []);
  const [list, setList] = useState(draft ? fromList(draft.list) : NO_LIST);
  const [errors, setErrors] = useState({});

  const submit = (event) => {
    event.preventDefault();
    const chosen = { userId: user.id, files: slides, list: toList(list) };
    if (course) {
      if (!slides.length && !chosen.list) setErrors({ form: t('setup.nothingChosen') });
      else setupRunner.start({ ...chosen, subjectId: course.id, name: course.name });
      return;
    }
    const found = collectErrors({
      name: validateSubjectName(name),
      examDate: (examDate && examDate < todayInputValue()) || dateRef.current?.validity.badInput ? t('setup.datePast') : '',
    });
    setErrors(found);
    if (found.name) nameRef.current?.focus();
    else if (found.examDate) dateRef.current?.focus();
    else {
      const language = isSupportedLanguage(user.preferredLanguage) ? user.preferredLanguage : 'en';
      const payload = { name: name.trim(), language, ...(examDate ? { examDate } : {}) };
      clearTryDraft();
      setupRunner.start({ ...chosen, payload, name: payload.name });
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title={course ? t('setup.addTitle', { name: course.name }) : t('setup.title')}
        description={resumed ? t('setup.resumed') : undefined}
        back={course && !resumed ? { to: `/subjects/${course.id}/questions`, label: t('setup.backToCourse') } : undefined}
        actions={
          resumed && (
            <Button variant="secondary" icon={Plus} onClick={onOther}>
              {t('setup.otherExam')}
            </Button>
          )
        }
      />

      <form className={styles.form} onSubmit={submit} noValidate>
        {course?.files.length > 0 && <p className={styles.there}>{t('setup.alreadyThere', { files: formatList(course.files) })}</p>}
        {!course && (
          <div className={styles.facts}>
            <Input ref={nameRef} label={t('setup.course')} name="course" autoComplete="off" maxLength={120} required value={name} onChange={(event) => setName(event.target.value)} error={errors.name} />
            <Input
              ref={dateRef}
              label={t('setup.examDate')}
              name="examDate"
              type="date"
              min={todayInputValue()}
              value={examDate}
              onChange={(event) => setExamDate(event.target.value)}
              error={errors.examDate}
              hint={t('setup.examDateHint')}
            />
          </div>
        )}
        <QuestionListField value={list} onChange={setList} hint={course ? t('setup.list.formats', { size: MAX_FILE_SIZE_MB }) : t('setup.list.none')} />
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
        {errors.form && (
          <p role="alert" className={styles.problem}>
            {errors.form}
          </p>
        )}
        <div className={styles.actions}>
          <Button type="submit" size="lg">
            {course ? t('setup.addFiles') : t('setup.submit')}
          </Button>
        </div>
      </form>
    </div>
  );
}
