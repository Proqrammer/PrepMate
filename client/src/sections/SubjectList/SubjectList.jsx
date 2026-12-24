import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ArchiveRestore, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { useFetch } from '@/hooks/useAsync';
import { useSubjectColour } from '@/hooks/useSubjects';
import { useToast } from '@/hooks/useToast';
import { getProgressOverview } from '@/services/progress.service';
import { updateSubject } from '@/services/subjects.service';
import { getErrorMessage } from '@/utils/errors';
import { daysUntil } from '@/utils/formatDate';
import { SubjectCoverModal } from '@/sections/SubjectCoverModal/SubjectCoverModal';
import { SubjectCard } from './SubjectCard';
import { formatNumber, useT } from '@/i18n';
import styles from './SubjectList.module.scss';

/** Upcoming exams first (soonest on top), then subjects without a date, then past exams. */
function sortSubjects(subjects) {
  const rank = (subject) => {
    const days = daysUntil(subject.examDate);
    if (days === null) return [1, 0];
    if (days < 0) return [2, -days];
    return [0, days];
  };
  return [...subjects].sort((a, b) => {
    const [groupA, valueA] = rank(a);
    const [groupB, valueB] = rank(b);
    return groupA - groupB || valueA - valueB || a.name.localeCompare(b.name);
  });
}

function ArchivedRow({ subject, restoring, onRestore }) {
  const t = useT();
  const colour = useSubjectColour(subject.id);
  return (
    <li className={styles.archivedRow} data-subject={colour}>
      <span className={styles.archivedSwatch} aria-hidden="true">
        {subject.name.trim().charAt(0).toUpperCase()}
      </span>
      <Link to={`/subjects/${subject.id}`} className={styles.archivedName}>
        {subject.name}
      </Link>
      <Button
        variant="secondary"
        size="sm"
        icon={ArchiveRestore}
        loading={restoring}
        onClick={() => onRestore(subject)}
      >
        {t('subject.restore')}
      </Button>
    </li>
  );
}

export function SubjectList({ subjects, onRestored }) {
  const t = useT();
  const toast = useToast();
  const active = useMemo(() => sortSubjects(subjects.filter((subject) => !subject.archived)), [subjects]);
  const archived = useMemo(() => sortSubjects(subjects.filter((subject) => subject.archived)), [subjects]);
  // Readiness and next step per subject; the cards also work without them.
  const fetcher = useCallback((signal) => getProgressOverview({ signal }), []);
  const { data: overview, initialLoading: pending } = useFetch(fetcher);
  const [changing, setChanging] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  const [restoringId, setRestoringId] = useState(null);

  const handleRestore = async (subject) => {
    setRestoringId(subject.id);
    try {
      const saved = await updateSubject(subject.id, { archived: false });
      onRestored?.(saved);
      toast.success(t('subject.restored', { name: subject.name }));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className={styles.wrap}>
      {active.length > 0 ? (
        <ul className={styles.grid} role="list">
          {active.map((subject) => (
            <SubjectCard key={subject.id} subject={subject} progress={overview?.find((row) => row.id === subject.id)} pending={pending} onChangePicture={setChanging} />
          ))}
        </ul>
      ) : (
        <EmptyState icon={Archive} title={t('subject.allArchivedTitle')} description={t('subject.allArchivedText')} />
      )}

      {archived.length > 0 && (
        <section className={styles.archivedSection} aria-labelledby="archived-subjects-heading">
          <button
            type="button"
            id="archived-subjects-heading"
            className={styles.archivedToggle}
            aria-expanded={showArchived || active.length === 0}
            onClick={() => setShowArchived((open) => !open)}
          >
            <Archive aria-hidden="true" />
            <span>{t('subject.archivedSection', { count: formatNumber(archived.length) })}</span>
            {showArchived || active.length === 0 ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          </button>

          {(showArchived || active.length === 0) && (
            <ul className={styles.archivedList} role="list">
              {archived.map((subject) => (
                <ArchivedRow key={subject.id} subject={subject} restoring={restoringId === subject.id} onRestore={handleRestore} />
              ))}
            </ul>
          )}
        </section>
      )}

      <SubjectCoverModal subject={changing} onClose={() => setChanging(null)} />
    </div>
  );
}
