import { useEffect, useState } from 'react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { FileDropzone } from '@/components/FileDropzone/FileDropzone';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { CoverPicture } from '@/components/SubjectCover/SubjectCover';
import { useCoverImage } from '@/hooks/usePageImage';
import { useSubjectColour, useSubjectCover } from '@/hooks/useSubjects';
import { updateSubject, uploadSubjectCover } from '@/services/subjects.service';
import { getErrorMessage } from '@/utils/errors';
import { COVER_NAMES, isOwnCover } from '@/utils/subjectCovers';
import { useT } from '@/i18n';
import { canMove, cropPhoto, photoSize } from './coverPhoto';
import styles from './SubjectCoverModal.module.scss';

function CoverForm({ subject, onClose, onPendingChange }) {
  const t = useT();
  const current = useSubjectCover(subject.id);
  const { url: currentUrl } = useCoverImage(isOwnCover(current) ? subject.id : null, current);
  const [motif, setMotif] = useState(null); // null: nothing chosen yet
  const [photo, setPhoto] = useState(null); // { file, url, width, height }
  const [focus, setFocus] = useState(50);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  const chooseMotif = (name) => {
    setPhoto(null);
    setMotif(name);
    setError('');
  };

  const choosePhoto = async ([file]) => {
    try {
      const size = await photoSize(file);
      setPhoto({ file, url: URL.createObjectURL(file), ...size });
      setMotif(null);
      setFocus(50);
      setError('');
    } catch {
      setError(t('errors.codes.NOT_A_PICTURE'));
    }
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    onPendingChange(true);
    setError('');
    try {
      if (photo) await uploadSubjectCover(subject.id, await cropPhoto(photo.file, focus));
      else await updateSubject(subject.id, { cover: motif });
      onPendingChange(false);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
      onPendingChange(false);
    }
  };

  const shown = motif ?? (photo || isOwnCover(current) ? null : current);
  return (
    <form className={styles.form} onSubmit={save}>
      {error && (
        <Callout tone="danger" role="alert">
          {error}
        </Callout>
      )}
      <div className={styles.preview}>
        <CoverPicture motif={shown} url={photo?.url ?? (motif ? null : currentUrl)} focus={photo ? focus : 50} />
      </div>
      {photo && canMove(photo) && (
        <label className={styles.focus}>
          <span>{t('covers.focus')}</span>
          <input type="range" min="0" max="100" value={focus} onChange={(event) => setFocus(Number(event.target.value))} />
        </label>
      )}
      <FileDropzone compact multiple={false} accept="image/*" onFiles={choosePhoto} disabled={saving} title={t('covers.upload')} hint={t('covers.uploadHint')} />
      <fieldset className={styles.choice} disabled={saving}>
        <legend>{t('covers.ready')}</legend>
        <div className={styles.motifs}>
          {COVER_NAMES.map((name) => (
            <label key={name} className={styles.motif} data-tip={t(`covers.names.${name}`)}>
              <input type="radio" name="cover" value={name} checked={shown === name} onChange={() => chooseMotif(name)} aria-label={t(`covers.names.${name}`)} />
              <CoverPicture motif={name} place="tile" />
            </label>
          ))}
        </div>
      </fieldset>
      <ModalFooter>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={saving} disabled={!photo && (!motif || motif === subject.cover)}>
          {t('common.save')}
        </Button>
      </ModalFooter>
    </form>
  );
}

/** The student chooses a ready-made picture for the card of a subject or uploads one. Open while there is a `subject`. */
export function SubjectCoverModal({ subject, onClose }) {
  const t = useT();
  const [pending, setPending] = useState(false);
  const colour = useSubjectColour(subject?.id);
  return (
    <Modal open={Boolean(subject)} onClose={onClose} title={t('covers.title')} description={subject?.name} size="lg" dismissible={!pending}>
      {subject && (
        <div data-subject={colour}>
          <CoverForm key={subject.id} subject={subject} onClose={onClose} onPendingChange={setPending} />
        </div>
      )}
    </Modal>
  );
}
