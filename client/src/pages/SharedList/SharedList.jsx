import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FilePlus2 } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Select } from '@/components/Select/Select';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useToast } from '@/hooks/useToast';
import { getSharedList, importSharedList } from '@/services/share.service';
import { listSubjects } from '@/services/subjects.service';
import { getErrorMessage, getErrorStatus } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './SharedList.module.scss';

/** Links to lists are for the people who got them, not for search engines. */
function useNoIndex() {
  useEffect(() => {
    const meta = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex, nofollow' });
    document.head.append(meta);
    return () => meta.remove();
  }, []);
}

/** [{ group, questions }] in the order of the list; questions without a group come under no heading. */
const byGroup = (questions) => {
  const groups = new Map();
  for (const question of questions) {
    const group = question.group || '';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(question);
  }
  return [...groups].map(([group, items]) => ({ group, questions: items }));
};

const sameName = (a, b) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

function QuestionRow({ question }) {
  const t = useT();
  // The API answers "slide 12" or "slides 3–5, 7".
  const numbers = question.slides.replace(/^slides?\s+/, '');
  return (
    <li className={styles.row}>
      <div>
        <p className={styles.question}>{question.text}</p>
        {question.parts.length > 0 && (
          <ul className={styles.parts}>
            {question.parts.map((part, index) => (
              <li key={index}>{part}</li>
            ))}
          </ul>
        )}
      </div>
      {numbers && <span className={styles.slides}>{t(/[,–-]/.test(numbers) ? 'share.list.slides' : 'share.list.slide', { numbers })}</span>}
    </li>
  );
}

/** The one action of the page: signed out it leads to the sign-up and back, signed in it copies the list. */
function AddList({ token, name, onGone }) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const signedIn = useAuth().status === 'authenticated';
  const fetcher = useCallback((signal) => listSubjects({ signal }), []);
  const { data: courses = [], initialLoading } = useFetch(fetcher, { enabled: signedIn });
  const [picked, setPicked] = useState(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const target = picked ?? courses.find((course) => sameName(course.name, name))?.id ?? '';

  if (!signedIn) {
    return (
      <div className={styles.add}>
        <Button to="/register" icon={FilePlus2} state={{ from: `/lists/${token}` }}>
          {t('share.list.add')}
        </Button>
        <p className={styles.soft}>{t('share.list.account')}</p>
      </div>
    );
  }

  const add = async () => {
    setPending(true);
    setProblem('');
    try {
      const { subjectId, added } = await importSharedList(token, target);
      if (added) toast.success(t('share.list.added', { count: added }));
      else toast.info(t('share.list.already'));
      navigate(`/subjects/${subjectId}/questions`);
    } catch (error) {
      setPending(false);
      setProblem(getErrorMessage(error, t('share.list.addFailed')));
      if (getErrorStatus(error) === 404) onGone(); // the link was stopped while the page was open
    }
  };

  return (
    <div className={styles.add}>
      {courses.length > 0 && (
        <Select
          className={styles.course}
          label={t('share.list.where')}
          value={target}
          onChange={(event) => setPicked(event.target.value)}
          options={[{ value: '', label: t('share.list.newCourse') }, ...courses.map((course) => ({ value: course.id, label: course.name }))]}
        />
      )}
      <Button icon={FilePlus2} onClick={add} loading={pending} disabled={initialLoading}>
        {t('share.list.add')}
      </Button>
      {problem && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** Public page of a shared question list: /lists/:token */
export default function SharedList() {
  const t = useT();
  const { token } = useParams();
  const fetcher = useCallback((signal) => getSharedList(token, { signal }), [token]);
  const { data: list, error, initialLoading, reload } = useFetch(fetcher);
  const dead = getErrorStatus(error) === 404;
  useNoIndex();
  useDocumentTitle(list && !dead ? list.name : t('share.list.docTitle'));

  if (initialLoading) return <PageLoader label={t('share.list.loading')} />;

  if (dead) {
    return (
      <div className={styles.page}>
        <div className={styles.dead}>
          <h1 className={styles.title}>{t('share.list.deadTitle')}</h1>
          <p className={styles.lead}>{t('share.list.deadText')}</p>
          <Button to="/">{t('share.list.home')}</Button>
        </div>
      </div>
    );
  }
  if (!list) {
    return (
      <div className={styles.page}>
        <ErrorState title={t('share.list.failed')} error={error} onRetry={reload} />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{list.name}</h1>
          <p className={styles.lead}>{list.count ? t('share.list.count', { count: list.count }) : t('share.list.empty')}</p>
        </div>
        {list.count > 0 && <AddList token={token} name={list.name} onGone={reload} />}
      </header>
      {byGroup(list.questions).map(({ group, questions }) => (
        <section key={group} className={styles.group}>
          {group && <h2 className={styles.groupTitle}>{group}</h2>}
          <ul className={styles.rows}>
            {questions.map((question, index) => (
              <QuestionRow key={index} question={question} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
