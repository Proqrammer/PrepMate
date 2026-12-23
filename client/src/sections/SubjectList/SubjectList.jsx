import { useCallback, useMemo, useState } from 'react';
import { useFetch } from '@/hooks/useAsync';
import { getProgressOverview } from '@/services/progress.service';
import { daysUntil } from '@/utils/formatDate';
import { SubjectCoverModal } from '@/sections/SubjectCoverModal/SubjectCoverModal';
import { SubjectCard } from './SubjectCard';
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

export function SubjectList({ subjects }) {
  const sorted = useMemo(() => sortSubjects(subjects), [subjects]);
  // Readiness and next step per subject; the cards also work without them.
  const fetcher = useCallback((signal) => getProgressOverview({ signal }), []);
  const { data: overview } = useFetch(fetcher);
  const [changing, setChanging] = useState(null);
  return (
    <>
    <ul className={styles.grid} role="list">
      {sorted.map((subject) => (
        <SubjectCard key={subject.id} subject={subject} progress={overview?.find((row) => row.id === subject.id)} onChangePicture={setChanging} />
      ))}
    </ul>
    <SubjectCoverModal subject={changing} onClose={() => setChanging(null)} />
    </>
  );
}
