import { useId, useState } from 'react';
import { FileText, FolderOpen, X } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { screenFiles } from '@/utils/files';
import { useT } from '@/i18n';
import styles from './Setup.module.scss';

/** Labelled file picker with the chosen names below it. `multiple` adds to the files chosen before. */
export function FileField({ label, buttonLabel, hint, accept, files, onChange, multiple = false, audio = false, children }) {
  const t = useT();
  const id = useId();
  const [rejected, setRejected] = useState([]);

  const pick = (event) => {
    const { accepted, rejected: reasons } = screenFiles(event.target.files, multiple ? files.length : 0, { audio });
    event.target.value = ''; // the same file can be chosen again after it was removed
    const isNew = (file) => !files.some((item) => item.name === file.name && item.size === file.size);
    if (accepted.length) onChange(multiple ? [...files, ...accepted.filter(isNew)] : accepted.slice(0, 1));
    setRejected(reasons);
  };

  return (
    <div className={styles.field} role="group" aria-labelledby={`${id}-label`}>
      <div>
        <p id={`${id}-label`} className={styles.label}>
          {label}
        </p>
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      </div>
      {files.length > 0 && (
        <ul role="list" className={styles.files}>
          {files.map((file) => (
            <li key={`${file.name}-${file.size}`}>
              <FileText aria-hidden="true" />
              <span className={styles.fileName}>{file.name}</span>
              <Button variant="ghost" size="sm" icon={X} aria-label={t('common.removeFile', { name: file.name })} onClick={() => onChange(files.filter((item) => item !== file))}>
                {t('setup.remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.pickRow}>
        <label className={styles.pick}>
          <input type="file" className="visually-hidden" accept={accept} multiple={multiple} onChange={pick} aria-describedby={`${id}-hint`} />
          <FolderOpen aria-hidden="true" />
          {buttonLabel}
        </label>
        {children}
      </div>
      {rejected.length > 0 && (
        <ul role="alert" className={styles.problems}>
          {rejected.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
