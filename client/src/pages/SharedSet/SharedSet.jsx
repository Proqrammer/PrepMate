import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BookCopy, ChevronRight, ClipboardCopy, Play, Shuffle, Trash2, TriangleAlert, Zap } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { PageLoader } from '@/components/Spinner/Spinner';
import { CopySetModal } from '@/sections/Groups/CopySetModal';
import { PanelHead } from '@/sections/Groups/PanelHead';
import { StartRoomModal } from '@/sections/Groups/StartRoomModal';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { deleteSet, getSet, listSetAttempts, startSetAttempt } from '@/services/groups.service';
import { formatDate, formatDateTime } from '@/utils/formatDate';
import { getErrorMessage, getErrorStatus } from '@/utils/errors';
import { ITEM_KIND_LABELS, OPTION_LETTERS, setCountsLabel } from '@/utils/groups';
import { formatScore, scoreTone } from '@/utils/score';
import shared from '@/sections/Groups/Groups.module.scss';
import { formatList, useT } from '@/i18n';
import { cx } from '@/utils/cx';
import styles from './SharedSet.module.scss';

function SetItem({ item }) {
  const t = useT();
  return (
    <li className={shared.item}>
      <span className={shared.number} aria-hidden="true">
        {item.index + 1}
      </span>
      <div className={shared.itemBody}>
        <p className={shared.meta}>
          <span>
            <span className="visually-hidden">{item.index + 1}. </span>
            {ITEM_KIND_LABELS[item.kind]}
          </span>
          {item.topicTitle && <span>{item.topicTitle}</span>}
        </p>
        <p className={shared.prompt}>{item.prompt}</p>
        {item.parts?.length > 0 && (
          <ul className={shared.points}>
            {item.parts.map((part) => (
              <li key={part}>{part}</li>
            ))}
          </ul>
        )}
        {item.kind === 'mcq' && (
          <ol className={shared.options}>
            {item.options.map((option, i) => (
              <li key={`${i}-${option}`}>
                {OPTION_LETTERS[i]}) {option}
              </li>
            ))}
          </ol>
        )}
        <details className={styles.answer}>
          <summary>
            <ChevronRight aria-hidden="true" /> {t('sharedSet.showAnswer')}
          </summary>
          {item.kind === 'mcq' && (
            <p className={shared.correct}>
              {OPTION_LETTERS[item.correctOptionIndex]}) {item.options[item.correctOptionIndex]}
            </p>
          )}
          {item.modelAnswer && <p className={shared.answerText}>{item.modelAnswer}</p>}
          {item.explanation && <p className={shared.answerText}>{item.explanation}</p>}
          {item.keyTerms?.length > 0 && (
            <ul className={shared.points}>
              {item.keyTerms.map((t) => (
                <li key={t.term}>
                  <strong>{t.term}</strong>: {t.definition}
                </li>
              ))}
            </ul>
          )}
          {item.points?.length > 0 && (
            <ul className={shared.points}>
              {item.points.map((p) => (
                <li key={p.text}>{p.text}</li>
              ))}
            </ul>
          )}
        </details>
      </div>
    </li>
  );
}

export default function SharedSet() {
  const t = useT();
  const { groupId, setId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const fetchSet = useCallback((signal) => getSet(setId, { signal }), [setId]);
  const fetchAttempts = useCallback((signal) => listSetAttempts(setId, { signal }), [setId]);
  const { data: set, error, initialLoading, reload } = useFetch(fetchSet);
  const { data: attempts } = useFetch(fetchAttempts, { enabled: Boolean(set) });
  useDocumentTitle(set?.title ?? t('group.tabs.sets'));
  const [modal, setModal] = useState(null);
  const [pending, setPending] = useState(null);

  if (initialLoading) return <PageLoader label={t('sharedSet.loading')} />;
  if (error && !set) {
    return getErrorStatus(error) === 404 ? (
      <EmptyState icon={BookCopy} title={t('sharedSet.notFoundTitle')} description={t('sharedSet.notFoundText')} action={<Button to={`/groups/${groupId}`}>{t('group.backToGroup')}</Button>} />
    ) : (
      <ErrorState title={t('sharedSet.failed')} error={error} onRetry={reload} />
    );
  }

  const practise = async (options) => {
    setPending(options.kinds ? 'mcq' : 'all');
    try {
      const attempt = await startSetAttempt(set.id, options);
      navigate(`/practice/${attempt.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setPending(null);
    }
  };

  const remove = async () => {
    setPending('delete');
    try {
      await deleteSet(set.id);
      toast.success(t('sharedSet.removed', { title: set.title }));
      navigate(`/groups/${groupId}`, { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
      setPending(null);
      setModal(null);
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        back={{ to: `/groups/${groupId}`, label: t('group.backToGroup') }}
        title={set.title}
        description={set.description}
        meta={
          <>
            <span>{setCountsLabel(set.counts)}</span>
            <span>
              {set.sharedByYou ? t('sharedSet.sharedByYou', { date: formatDate(set.createdAt) }) : t('sharedSet.sharedBy', { name: set.sharedBy.name, date: formatDate(set.createdAt) })}
            </span>
            {set.sourceSubjectName && <span>{t('sharedSet.fromSubject', { subject: set.sourceSubjectName })}</span>}
          </>
        }
      />

      <div className={styles.layout}>
        <aside className={styles.aside}>
          <div className={styles.actions}>
            <Button icon={Play} onClick={() => practise({})} loading={pending === 'all'}>
              {t('sharedSet.practiseAll')}
            </Button>
            {set.counts.mcq > 0 && set.counts.mcq < set.itemCount && (
              <Button variant="secondary" icon={Shuffle} onClick={() => practise({ kinds: ['mcq'], shuffle: true })} loading={pending === 'mcq'}>
                {t('sharedSet.mcqOnly')}
              </Button>
            )}
            {set.counts.mcq > 0 && (
              <Button variant="secondary" icon={Zap} onClick={() => setModal('room')}>
                {t('sharedSet.startLiveQuiz')}
              </Button>
            )}
            <Button variant="secondary" icon={ClipboardCopy} onClick={() => setModal('copy')}>
              {t('sharedSet.copyIntoSubject')}
            </Button>
            {set.canDelete && (
              <Button variant="ghost" icon={Trash2} onClick={() => setModal('delete')}>
                {t('common.delete')}
              </Button>
            )}
          </div>

          {attempts?.length > 0 && (
            <section className={styles.runs} aria-labelledby="attempts-title">
              <h2 id="attempts-title" className={styles.runsTitle}>
                {t('sharedSet.yourRuns')}
              </h2>
              <ul role="list">
                {attempts.map((a) => (
                  <li key={a.id}>
                    <Link to={`/practice/${a.id}`}>{formatDateTime(a.startedAt)}</Link>
                    {a.status === 'completed' ? (
                      <Badge tone={scoreTone(a.totalScore)}>{formatScore(a.totalScore)}/10</Badge>
                    ) : (
                      <Badge tone="primary">{t('sharedSet.inProgress')}</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Callout tone="warning" icon={TriangleAlert}>
            {set.sharedByYou ? t('sharedSet.sourceYou') : t('sharedSet.sourceOther', { name: set.sharedBy.name })}
          </Callout>
        </aside>

        <section className={cx(shared.panel, styles.items)} aria-labelledby="items-title">
          <PanelHead id="items-title" title={t('header.questions')} />
          <ol className={shared.rows}>
            {set.items.map((item) => (
              <SetItem key={item.index} item={item} />
            ))}
          </ol>
        </section>
      </div>

      {modal === 'copy' && (
        <CopySetModal
          open
          set={set}
          onClose={() => setModal(null)}
          onCopied={(copied, subject) => {
            setModal(null);
            const parts = [];
            if (copied.questions) parts.push(t('units.practiceQuestions', { count: copied.questions }));
            if (copied.flashcards) parts.push(t('units.flashcards', { count: copied.flashcards }));
            toast.success(
              parts.length
                ? t(copied.skipped ? 'sharedSet.addedSkipped' : 'sharedSet.added', { items: formatList(parts), subject: subject.name, skipped: copied.skipped })
                : t('sharedSet.nothingNew', { subject: subject.name }),
            );
          }}
        />
      )}
      {modal === 'room' && <StartRoomModal open groupId={groupId} sets={[set]} initialSetId={set.id} onClose={() => setModal(null)} />}
      <ConfirmDialog
        open={modal === 'delete'}
        title={t('group.deleteTitle', { name: set.title })}
        message={t('sharedSet.deleteText')}
        confirmLabel={t('sharedSet.deleteSet')}
        pending={pending === 'delete'}
        onConfirm={remove}
        onCancel={() => setModal(null)}
      />
    </div>
  );
}
