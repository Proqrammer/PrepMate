import { useCallback, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronDown, FileDown, Printer } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useToast } from '@/hooks/useToast';
import { getSubject } from '@/services/subjects.service';
import { listQuestions, listTopics } from '@/services/content.service';
import { listExamQuestions } from '@/services/examQuestions.service';
import { downloadNotesMarkdown, listTopicNotes } from '@/services/notes.service';
import { getErrorMessage } from '@/utils/errors';
import { PrintDocument } from '@/sections/PrintView/PrintDocument';
import { PrintShell } from '@/sections/PrintView/PrintShell';
import { t, Trans, useT } from '@/i18n';
import styles from './Print.module.scss';

const OPTIONS = [
  { id: 'glossary', get label() { return t('print.parts.glossary'); }, initial: true },
  { id: 'personal', get label() { return t('print.parts.personal'); }, initial: true },
  { id: 'questions', get label() { return t('print.parts.questions'); }, initial: false },
  { id: 'answers', get label() { return t('print.parts.answers'); }, initial: true },
  { id: 'examQuestions', get label() { return t('print.parts.examQuestions'); }, initial: false },
];

const flag = (params, id, initial) => (params.has(id) ? params.get(id) === '1' : initial);

/** Escapes a string for a CSS `content: "…"` value. */
const cssString = (value) => `"${String(value).replace(/[\\"]/g, '\\$&').replace(/[\n\r]+/g, ' ')}"`;

/**
 * Print-optimised view of a subject's notes (feature #9a): no app chrome, one topic per page,
 * subject name in the page header, light theme in print. "Print / Save as PDF" uses the browser's
 * print dialog; "Download Markdown" is generated on the server.
 */
export default function Print() {
  const t = useT();
  const { subjectId } = useParams();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [downloading, setDownloading] = useState(false);
  // The topics are open where they fit beside the paper.
  const [topicsOpen] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const options = useMemo(
    () => Object.fromEntries(OPTIONS.map((o) => [o.id, flag(params, o.id, o.initial)])),
    [params],
  );
  const topicsParam = params.get('topics');
  const noneSelected = topicsParam === 'none';
  const selected = useMemo(() => (!topicsParam || noneSelected ? [] : topicsParam.split(',').filter(Boolean)), [topicsParam, noneSelected]);

  const fetcher = useCallback(
    async (signal) => {
      const [subjectData, topics, notes, questions, exam] = await Promise.all([
        getSubject(subjectId, { signal }),
        listTopics(subjectId, { signal }),
        listTopicNotes(subjectId, { signal }),
        listQuestions(subjectId, {}, { signal }),
        listExamQuestions(subjectId, { signal }).catch(() => ({ examQuestions: [] })),
      ]);
      return { subject: subjectData.subject, topics, notes, questions, examQuestions: exam.examQuestions ?? [] };
    },
    [subjectId],
  );
  const state = useFetch(fetcher);
  useDocumentTitle(state.data ? t('print.docTitle', { subject: state.data.subject.name }) : t('print.title'));

  const setOption = (id, value) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set(id, value ? '1' : '0');
        return next;
      },
      { replace: true },
    );

  const toggleTopic = (topicId, allIds) => {
    const base = noneSelected ? [] : selected.length ? selected : allIds;
    const nextIds = base.includes(topicId) ? base.filter((id) => id !== topicId) : [...base, topicId];
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (!nextIds.length) next.set('topics', 'none');
        else if (nextIds.length === allIds.length) next.delete('topics');
        else next.set('topics', nextIds.join(','));
        return next;
      },
      { replace: true },
    );
  };

  if (state.initialLoading) return <PageLoader label={t('print.preparing')} fullScreen />;
  if (state.error && !state.data) {
    return (
      <main className={styles.errorPage}>
        <ErrorState title={t('print.failed')} error={state.error} onRetry={state.reload} />
      </main>
    );
  }

  const { subject, topics } = state.data;
  const allIds = topics.map((t) => t.id);
  const shownTopics = noneSelected ? [] : selected.length ? topics.filter((t) => selected.includes(t.id)) : topics;

  const download = async () => {
    setDownloading(true);
    try {
      const name = await downloadNotesMarkdown(subjectId, {
        topicIds: selected.length ? shownTopics.map((t) => t.id) : [],
        ...options,
      });
      toast.success(t('print.downloaded', { name }));
    } catch (error) {
      toast.error(getErrorMessage(error, t('print.markdownFailed')));
    } finally {
      setDownloading(false);
    }
  };

  const settings = (
    <>
      <fieldset className={styles.fieldset}>
        <legend>{t('common.include')}</legend>
        {OPTIONS.map((option) => (
          <label key={option.id} className={styles.check}>
            <Checkbox
              checked={options[option.id]}
              disabled={option.id === 'answers' && !options.questions}
              onChange={(event) => setOption(option.id, event.target.checked)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>
      <details className={styles.topicPicker} open={topicsOpen}>
        <summary>
          <span>{noneSelected || selected.length ? t('print.topicsSome', { shown: shownTopics.length, total: topics.length }) : t('print.topicsAll', { count: topics.length })}</span>
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className={styles.topicChecks}>
          {topics.map((topic, index) => (
            <label key={topic.id} className={styles.check}>
              <Checkbox checked={!noneSelected && (!selected.length || selected.includes(topic.id))} onChange={() => toggleTopic(topic.id, allIds)} />
              <span>
                {index + 1}. {topic.title}
              </span>
            </label>
          ))}
        </div>
      </details>
      <p className={styles.tip}>{t('print.tip')}</p>
    </>
  );

  return (
    <>
      {/* Running page header and page numbers (Chrome / Edge print margin boxes). */}
      <style>{`@page { size: A4; margin: 18mm 16mm 18mm; @top-left { content: ${cssString(subject.name)}; font: 9pt sans-serif; color: #555; } @bottom-right { content: counter(page) " / " counter(pages); font: 9pt sans-serif; color: #555; } }`}</style>
      <PrintShell
        backTo={`/subjects/${subjectId}?tab=notes`}
        backLabel={t('print.backToNotes')}
        title={t('print.docTitle', { subject: subject.name })}
        titleAs="p"
        actions={
          <>
            <Button variant="secondary" size="sm" icon={FileDown} onClick={download} loading={downloading} disabled={!shownTopics.length}>
              {t('print.downloadMarkdown')}
            </Button>
            <Button size="sm" icon={Printer} onClick={() => window.print()} disabled={!shownTopics.length}>
              {t('common.printSavePdf')}
            </Button>
          </>
        }
        panelLabel={t('print.options')}
        settings={settings}
      >
        <div className={styles.sheet}>
          {shownTopics.length ? (
            <PrintDocument {...state.data} topics={shownTopics} allTopics={topics} options={options} />
          ) : (
            <p className={styles.empty}>
              <Trans k="print.chooseTopic" components={{ link: <Link to={`/subjects/${subjectId}?tab=notes`} /> }} />
            </p>
          )}
        </div>
      </PrintShell>
    </>
  );
}
