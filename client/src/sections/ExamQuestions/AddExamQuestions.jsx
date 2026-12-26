import { useState } from 'react';
import { ClipboardList, FileText, Upload, X } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { FileDropzone } from '@/components/FileDropzone/FileDropzone';
import { Input } from '@/components/Input/Input';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { useToast } from '@/hooks/useToast';
import { addExamQuestions, previewExamQuestions, uploadExamQuestionFiles } from '@/services/examQuestions.service';
import { ACCEPT_ATTRIBUTE, MAX_FILE_SIZE_MB, formatBytes, screenFiles } from '@/utils/files';
import { getErrorMessage } from '@/utils/errors';
import { t, Trans, useT } from '@/i18n';
import styles from './ExamQuestions.module.scss';

const MODES = [
  { value: 'paste', get label() { return t('examQuestions.add.paste'); } },
  { value: 'upload', get label() { return t('examQuestions.add.upload'); } },
];
const MAX_PASTE = 100_000;

/** Add the lecturer's exam questions: paste them (with a preview) or upload the question file. */
export function AddExamQuestions({ open, subjectId, onClose, onAdded, onGoToMaterials }) {
  const t = useT();
  const toast = useToast();
  const [mode, setMode] = useState('paste');
  const [text, setText] = useState('');
  const [preview, setPreview] = useState(null);
  const [files, setFiles] = useState([]);
  const [rejected, setRejected] = useState([]);
  const [progress, setProgress] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const reset = () => {
    setText('');
    setPreview(null);
    setFiles([]);
    setRejected([]);
    setProgress(null);
    setError('');
  };

  const close = () => {
    if (pending) return;
    reset();
    onClose();
  };

  const goToMaterials = () => {
    if (pending) return;
    close();
    onGoToMaterials();
  };

  const runPreview = async () => {
    setError('');
    setPending(true);
    try {
      setPreview(await previewExamQuestions(subjectId, text));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPending(false);
    }
  };

  const submitText = async () => {
    setError('');
    setPending(true);
    try {
      const created = await addExamQuestions(subjectId, text);
      toast.success(t('examQuestions.add.addedToast', { count: created.length }));
      onAdded(created);
      reset();
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPending(false);
    }
  };

  const submitFiles = async () => {
    setError('');
    setPending(true);
    setProgress(0);
    try {
      const result = await uploadExamQuestionFiles(subjectId, files, { onProgress: setProgress });
      const failed = result.materials.filter((m) => m.status === 'failed');
      const lectures = result.materials.filter((m) => m.role === 'material' && m.status === 'ready');
      const empty = result.found.filter((f) => f.count === 0 && ![...failed, ...lectures].some((m) => m.id === f.material) && !result.materials.some((m) => m.id === f.material && m.status === 'processing'));
      if (lectures.length) toast.info(t('examQuestions.add.lectureToast', { name: lectures.map((m) => m.originalName).join(', ') }));
      if (result.examQuestions.length) {
        toast.success(t('examQuestions.add.foundToast', { count: result.examQuestions.length }));
      }
      onAdded(result.examQuestions, result.materials);
      if (failed.length || empty.length) {
        setError(
          [
            ...failed.map((m) => `“${m.originalName}”: ${m.error ?? t('examQuestions.add.couldNotRead')}`),
            ...empty.map(() => t('examQuestions.add.noneInFile')),
          ].join(' '),
        );
        setFiles([]);
      } else {
        reset();
        onClose();
      }
    } catch (err) {
      setError(getErrorMessage(err, t('materials.uploadFailedRetry')));
    } finally {
      setPending(false);
      setProgress(null);
    }
  };

  const handleFiles = (picked) => {
    const { accepted, rejected: reasons } = screenFiles(picked, 0);
    setFiles(accepted);
    setRejected(reasons);
    setError('');
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={t('examQuestions.add.title')}
      description={t('examQuestions.add.text')}
      size="lg"
      dismissible={!pending}
    >
      <div className={styles.addBody}>
        <SegmentedControl legend={t('examQuestions.add.how')} options={MODES} value={mode} swaps="add-questions" onChange={(value) => { setMode(value); setError(''); }} />

        <div className={styles.addMode} data-swap-area="add-questions">
          {mode === 'paste' ? (
            <>
              <Input
                label={t('header.questions')}
                hint={t('examQuestions.add.pasteHint')}
                multiline
                rows={10}
                maxLength={MAX_PASTE}
                placeholder={t('examQuestions.add.placeholder')}
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setPreview(null);
                }}
                data-autofocus
              />
              {preview && (
                <div className={styles.preview} aria-live="polite">
                  <p className={styles.previewTitle}>
                    {preview.length ? t('examQuestions.add.found', { count: preview.length }) : t('examQuestions.add.noneFound')}
                  </p>
                  {preview.length > 0 && (
                    <ol className={styles.previewList}>
                      {preview.slice(0, 8).map((q, index) => (
                        <li key={`${index}-${q.text}`}>
                          {q.group && <span className={styles.previewGroup}>{q.group} · </span>}
                          {q.text}
                          {q.parts.length > 0 && <span className={styles.muted}> (+{t('examQuestions.add.subQuestions', { count: q.parts.length })})</span>}
                        </li>
                      ))}
                      {preview.length > 8 && <li className={styles.muted}>{t('examQuestions.add.more', { count: preview.length - 8 })}</li>}
                    </ol>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <FileDropzone
                onFiles={handleFiles}
                accept={ACCEPT_ATTRIBUTE}
                multiple
                disabled={pending}
                title={t('examQuestions.add.drop')}
                hint={t('examQuestions.add.formats', { count: MAX_FILE_SIZE_MB })}
              />
              {rejected.length > 0 && (
                <Callout tone="warning" title={t('materials.rejectedTitle')}>
                  <ul>
                    {rejected.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </Callout>
              )}
              {files.length > 0 && (
                <ul className={styles.fileList}>
                  {files.map((file, index) => (
                    <li key={`${file.name}-${file.size}`}>
                      <FileText aria-hidden="true" />
                      <span className={styles.fileName}>{file.name}</span>
                      <span className={styles.muted}>{formatBytes(file.size)}</span>
                      <Button variant="ghost" size="sm" iconOnly icon={X} disabled={pending} onClick={() => setFiles((list) => list.filter((_, i) => i !== index))}>
                        {t('common.removeFile', { name: file.name })}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {progress !== null && (
                <ProgressBar value={progress >= 100 ? null : progress} label={progress >= 100 ? t('examQuestions.add.reading') : t('examQuestions.add.uploading')} showValue={progress < 100} />
              )}
              <p className={styles.muted}>
                <Trans
                  k="examQuestions.add.alreadyUploaded"
                  components={{ link: <button type="button" className={styles.linkButton} disabled={pending} onClick={goToMaterials} /> }}
                />
              </p>
            </>
          )}
        </div>

        {error && (
          <Callout tone="danger" title={t('examQuestions.add.failed')} role="alert">
            {error}
          </Callout>
        )}
      </div>

      <ModalFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          {t('common.cancel')}
        </Button>
        {mode === 'paste' ? (
          <>
            <Button variant="secondary" icon={ClipboardList} onClick={runPreview} disabled={text.trim().length < 3 || pending}>
              {t('examQuestions.add.preview')}
            </Button>
            <Button onClick={submitText} loading={pending} disabled={text.trim().length < 3 || (preview && !preview.length)}>
              {preview?.length ? t('examQuestions.add.addCount', { count: preview.length }) : t('examQuestions.addQuestions')}
            </Button>
          </>
        ) : (
          <Button icon={Upload} onClick={submitFiles} loading={pending} disabled={!files.length}>
            {t('examQuestions.add.uploadAndRead')}
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
}
