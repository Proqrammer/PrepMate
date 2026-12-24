import { useCallback, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Input } from '@/components/Input/Input';
import { Select } from '@/components/Select/Select';
import { Spinner } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { listSubjects } from '@/services/subjects.service';
import { listQuestions } from '@/services/content.service';
import { listExamQuestions } from '@/services/examQuestions.service';
import { shareSet } from '@/services/groups.service';
import { getErrorMessage } from '@/utils/errors';
import { Trans, useT } from '@/i18n';
import styles from './Groups.module.scss';

const MAX_ITEMS = 100;
const fetchSubjects = (signal) => listSubjects({ signal });

function PickList({ legend, items, selected, onToggle, onToggleAll, renderLabel }) {
  const t = useT();
  if (!items.length) return null;
  const allOn = items.every((item) => selected.has(item.id));
  return (
    <fieldset className={styles.fieldset}>
      <legend className="visually-hidden">{legend}</legend>
      <div className={styles.spread}>
        <span className={styles.sectionTitle} aria-hidden="true">
          {legend}
        </span>
        <Button size="sm" variant="ghost" onClick={() => onToggleAll(items, !allOn)}>
          {allOn ? t('shareSet.selectNone') : t('shareSet.selectAll')}
        </Button>
      </div>
      <ul className={styles.pickList}>
        {items.map((item) => (
          <li key={item.id}>
            <label className={styles.pick}>
              <Checkbox checked={selected.has(item.id)} onChange={() => onToggle(item.id)} />
              <span className={styles.pickText}>{renderLabel(item)}</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

/**
 * Publishes a snapshot of selected practice questions and exam-question outlines of one of the
 * student's subjects into a group. Materials, notes and highlights are never part of it.
 */
export function ShareSetModal({ open, groupId, onClose, onShared }) {
  const t = useT();
  const { data: subjects, initialLoading: loadingSubjects, error: subjectsError, reload: reloadSubjects } = useFetch(fetchSubjects);
  const [subjectId, setSubjectId] = useState('');
  const subject = subjects?.find((s) => s.id === subjectId);
  const fetchContent = useCallback(
    async (signal) => {
      const [questions, exam] = await Promise.all([listQuestions(subjectId, {}, { signal }), listExamQuestions(subjectId, { signal })]);
      return { questions, examQuestions: exam.examQuestions ?? [] };
    },
    [subjectId],
  );
  const { data: content, initialLoading: loadingContent, error: contentError } = useFetch(fetchContent, { enabled: Boolean(subjectId) });
  const [selectedQ, setSelectedQ] = useState(() => new Set());
  const [selectedE, setSelectedE] = useState(() => new Set());
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  const total = selectedQ.size + selectedE.size;

  const toggle = (setter) => (id) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = (setter) => (items, on) =>
    setter((prev) => {
      const next = new Set(prev);
      for (const item of items) {
        if (on) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });

  const submit = async (event) => {
    event.preventDefault();
    if (!total || total > MAX_ITEMS || !confirmed || pending) return;
    setPending(true);
    setError(null);
    try {
      const set = await shareSet(groupId, {
        subjectId,
        title: title.trim() || t('shareSet.defaultTitle', { subject: subject?.name ?? '' }),
        description: description.trim(),
        questionIds: [...selectedQ],
        examQuestionIds: [...selectedE],
        confirmRights: true,
      });
      onShared(set);
    } catch (err) {
      setError(err);
      setPending(false);
    }
  };

  const questions = content?.questions ?? [];
  const examQuestions = content?.examQuestions ?? [];
  return (
    <Modal open={open} onClose={onClose} title={t('shareSet.title')} size="lg" dismissible={!pending}>
      <form className={styles.form} onSubmit={submit}>
        <Callout tone="warning" icon={TriangleAlert} title={t('shareSet.rightsTitle')}>
          <Trans k="shareSet.rightsText" />
        </Callout>

        {loadingSubjects ? (
          <Spinner showLabel label={t('dashboard.loading')} />
        ) : !subjects ? (
          <ErrorState title={t('dashboard.failed')} error={subjectsError} onRetry={reloadSubjects} />
        ) : (
          <Select
            label={t('shareSet.fromSubject')}
            placeholder={t('copySet.chooseSubject')}
            options={subjects.map((s) => ({ value: s.id, label: s.name }))}
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setSelectedQ(new Set());
              setSelectedE(new Set());
              setError(null);
              const chosen = subjects.find((s) => s.id === e.target.value);
              if (chosen && !title) setTitle(t('shareSet.defaultTitle', { subject: chosen.name }));
            }}
            data-autofocus
          />
        )}

        {subjectId && loadingContent && <Spinner showLabel label={t('shareSet.loadingQuestions')} />}
        {contentError && <Callout tone="danger">{getErrorMessage(contentError)}</Callout>}
        {subjectId && content && !questions.length && !examQuestions.length && (
          <Callout tone="info">{t('shareSet.noQuestions')}</Callout>
        )}

        <PickList
          legend={t('shareSet.practiceQuestions', { count: questions.length })}
          items={questions}
          selected={selectedQ}
          onToggle={toggle(setSelectedQ)}
          onToggleAll={toggleAll(setSelectedQ)}
          renderLabel={(q) => (
            <>
              {q.prompt}
              <span className={styles.pickTopic}>
                {q.type === 'mcq' ? t('common.multipleChoice') : t('common.openQuestion')}
                {q.likelihood ? ` · ${t(`questions.likelihood.${q.likelihood}`)}` : ''}
              </span>
            </>
          )}
        />
        <PickList
          legend={t('shareSet.examQuestions', { count: examQuestions.length })}
          items={examQuestions}
          selected={selectedE}
          onToggle={toggle(setSelectedE)}
          onToggleAll={toggleAll(setSelectedE)}
          renderLabel={(eq) => (
            <>
              {eq.text}
              <span className={styles.pickTopic}>{t('shareSet.outlinePoints', { count: eq.outline?.points?.length ?? 0 })}</span>
            </>
          )}
        />

        {subjectId && (
          <>
            <Input label={t('shareSet.setTitle')} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
            <Input label={t('shareSet.note')} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
            <label className={styles.checkbox}>
              <Checkbox checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              <span>{t('shareSet.confirmRights')}</span>
            </label>
          </>
        )}
        {total > MAX_ITEMS && <Callout tone="warning">{t('shareSet.tooMany', { count: MAX_ITEMS })}</Callout>}
        {error && (
          <Callout tone="danger" role="alert">
            {getErrorMessage(error)}
          </Callout>
        )}
        <ModalFooter>
          <span className={styles.muted} aria-live="polite">
            {t('shareSet.selected', { count: total })}
          </span>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={pending} disabled={!total || total > MAX_ITEMS || !confirmed || title.trim().length < 2}>
            {t('shareSet.submit')}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
