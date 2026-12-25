import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileDropzone } from '@/components/FileDropzone/FileDropzone';
import { SubjectFormModal } from '@/sections/SubjectFormModal/SubjectFormModal';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { MATERIAL_ACCEPT_ATTRIBUTE, MAX_FILE_SIZE_MB, screenFiles } from '@/utils/files';
import { Trans, useT } from '@/i18n';
import { keepFiles } from './waitingFiles';
import styles from './StartFile.module.scss';

/**
 * The one way to begin, the same on the home page, the empty dashboard and /setup: a file. Everything else (name, notes, questions)
 * is made from it; the exam date and the lecturer's list are asked for later, when they are of use.
 * `onFiles(files)`: only on /setup; elsewhere the files wait (waitingFiles) while the student goes there, by way of sign-up if needed.
 */
export function StartFile({ onFiles }) {
  const t = useT();
  const navigate = useNavigate();
  const toast = useToast();
  const { user, status } = useAuth();
  const signedIn = status === 'authenticated';
  const [rejected, setRejected] = useState([]);
  const [creating, setCreating] = useState(false);

  const take = (list) => {
    const { accepted, rejected: reasons } = screenFiles(list, 0, { audio: true });
    setRejected(reasons);
    if (!accepted.length) return;
    if (onFiles) {
      onFiles(accepted);
      return;
    }
    keepFiles(accepted);
    if (signedIn) navigate('/setup');
    else navigate('/register', { state: { from: '/setup' } });
  };

  return (
    <div className={styles.start}>
      <FileDropzone
        className={styles.zone}
        accept={MATERIAL_ACCEPT_ATTRIBUTE}
        onFiles={take}
        title={<Trans k="start.drop" components={{ link: <span className={styles.link} /> }} />}
        hint={t('start.formats', { size: MAX_FILE_SIZE_MB })}
      />
      {rejected.length > 0 && (
        <ul role="alert" className={styles.problems}>
          {rejected.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      {signedIn && (
        <p className={styles.other}>
          {t('start.noFile')}{' '}
          <button type="button" className={styles.textButton} onClick={() => setCreating(true)}>
            {t('start.empty')}
          </button>
        </p>
      )}
      {signedIn && (
        <SubjectFormModal
          open={creating}
          onClose={() => setCreating(false)}
          defaultLanguage={user.preferredLanguage}
          onSaved={(subject) => {
            setCreating(false);
            toast.success(t('dashboard.created', { name: subject.name }));
            navigate(`/subjects/${subject.id}`);
          }}
        />
      )}
    </div>
  );
}
