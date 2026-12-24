import { useState } from 'react';
import { AudioLines, CircleAlert, CircleCheck, ClipboardList, ClipboardPaste, File, FileText, Presentation, ScanText, Upload, X } from 'lucide-react';
import { FileDropzone } from '@/components/FileDropzone/FileDropzone';
import { Button } from '@/components/Button/Button';
import { Badge } from '@/components/Badge/Badge';
import { Callout } from '@/components/Callout/Callout';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { useToast } from '@/hooks/useToast';
import { deleteMaterial, uploadMaterials } from '@/services/materials.service';
import { MATERIAL_ACCEPT_ATTRIBUTE, MAX_AUDIO_SIZE_MB, MAX_FILE_SIZE_MB, MAX_FILES_PER_UPLOAD, formatBytes, screenFiles } from '@/utils/files';
import { formatDateTime } from '@/utils/formatDate';
import { getErrorMessage } from '@/utils/errors';
import { MaterialOcrStatus } from '@/sections/OcrStatus/MaterialOcrStatus';
import { MaterialMenu } from './MaterialMenu';
import { PasteMaterialModal } from './PasteMaterialModal';
import { t, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import styles from './MaterialsPanel.module.scss';

const KIND_ICONS = { pdf: FileText, docx: FileText, pptx: Presentation, text: File, audio: AudioLines };
const KIND_LABELS = { get pdf() { return t('materials.kinds.pdf'); }, get docx() { return t('materials.kinds.word'); }, get pptx() { return t('materials.kinds.powerpoint'); }, get text() { return t('materials.kinds.text'); }, get audio() { return t('materials.kinds.audio'); } };

/** Reading, ready or failed. A file that becomes ready while the student looks at it says so with a small movement. */
function MaterialStatus({ status }) {
  const t = useT();
  const [first] = useState(status);
  if (status === 'processing') {
    return (
      <Badge tone="info" icon={ScanText}>
        {t('materials.status.reading')}
      </Badge>
    );
  }
  if (status === 'failed') {
    return (
      <Badge tone="danger" icon={CircleAlert}>
        {t('materials.status.failed')}
      </Badge>
    );
  }
  return (
    <Badge tone="success" icon={CircleCheck} className={first === 'processing' ? styles.justReady : undefined}>
      {t('materials.status.ready')}
    </Badge>
  );
}

function materialMeta(material) {
  const parts = [KIND_LABELS[material.kind] ?? material.kind];
  if (material.size) parts.push(formatBytes(material.size));
  if (material.pageCount) parts.push(t('units.pages', { count: material.pageCount }));
  if (material.status === 'ready' && material.charCount) parts.push(t('materials.characters', { count: material.charCount }));
  return parts.join(' · ');
}

export function MaterialsPanel({ subjectId, materials, onUploaded, onDeleted, onRoleChanged }) {
  const t = useT();
  const toast = useToast();
  const [staged, setStaged] = useState([]);
  const [rejected, setRejected] = useState([]);
  const [progress, setProgress] = useState(null);
  const [uploadError, setUploadError] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [pasting, setPasting] = useState(false);

  const uploading = progress !== null;

  const handleFiles = (files) => {
    const { accepted, rejected: reasons } = screenFiles(files, staged.length, { audio: true });
    // Skip exact duplicates already staged.
    const fresh = accepted.filter(
      (file) => !staged.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified),
    );
    setStaged((current) => [...current, ...fresh]);
    setRejected(reasons);
    setUploadError('');
  };

  const removeStaged = (index) => setStaged((current) => current.filter((_, i) => i !== index));

  const handleUpload = async () => {
    if (!staged.length) return;
    setUploadError('');
    setProgress(0);
    try {
      const created = await uploadMaterials(subjectId, staged, { onProgress: setProgress });
      const failed = created.filter((material) => material.status === 'failed');
      const scanned = created.filter((material) => material.status === 'processing' && material.kind !== 'audio').length;
      const ready = created.length - failed.length - scanned;
      onUploaded(created);
      setStaged([]);
      setRejected([]);
      if (ready) toast.success(t('materials.readyToast', { count: ready }));
      if (scanned) toast.info(t('materials.scanningToast', { count: scanned }));
      if (failed.length) {
        toast.error(t('materials.failedToast', { count: failed.length }));
      }
    } catch (error) {
      setUploadError(getErrorMessage(error, t('materials.uploadFailedRetry')));
    } finally {
      setProgress(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteMaterial(toDelete.id);
      onDeleted(toDelete.id);
      toast.success(t('materials.removed', { name: toDelete.originalName }));
      setToDelete(null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className={styles.panel} aria-labelledby="materials-title">
      <div className={styles.headRow}>
        <div className={styles.head}>
          <h2 id="materials-title" className={styles.title}>
            {t('subject.groups.files')}
          </h2>
        </div>
        <Button variant="secondary" size="sm" icon={ClipboardPaste} onClick={() => setPasting(true)} disabled={uploading}>
          {t('materials.paste.button')}
        </Button>
      </div>

      <FileDropzone
        onFiles={handleFiles}
        accept={MATERIAL_ACCEPT_ATTRIBUTE}
        disabled={uploading}
        compact={materials.length > 0 || staged.length > 0}
        hint={`${t('materials.formats', { size: MAX_FILE_SIZE_MB, count: MAX_FILES_PER_UPLOAD })}. ${t('materials.audioFormats', { size: MAX_AUDIO_SIZE_MB })}`}
      />

      {rejected.length > 0 && (
        <Callout tone="warning" title={t('materials.rejectedTitle')}>
          <ul className={styles.reasons}>
            {rejected.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </Callout>
      )}

      {staged.length > 0 && (
        <div className={styles.staged}>
          <p className={styles.stagedTitle}>
            {t('materials.staged', { count: staged.length, max: MAX_FILES_PER_UPLOAD })}
          </p>
          <ul className={styles.stagedList} role="list">
            {staged.map((file, index) => (
              <li key={`${file.name}-${file.size}-${file.lastModified}`} className={styles.stagedItem}>
                <FileText className={styles.fileIcon} aria-hidden="true" />
                <span className={styles.fileName}>{file.name}</span>
                <span className={styles.fileSize}>{formatBytes(file.size)}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  iconOnly
                  icon={X}
                  onClick={() => removeStaged(index)}
                  disabled={uploading}
                >
                  {t('common.removeFile', { name: file.name })}
                </Button>
              </li>
            ))}
          </ul>

          {uploading ? (
            <ProgressBar
              value={progress >= 100 ? null : progress}
              label={progress >= 100 ? t('materials.extracting') : t('materials.uploading', { count: staged.length })}
              showValue={progress < 100}
            />
          ) : (
            <div className={styles.stagedActions}>
              <Button variant="ghost" onClick={() => setStaged([])}>
                {t('materials.clear')}
              </Button>
              <Button icon={Upload} onClick={handleUpload}>
                {t('materials.upload', { count: staged.length })}
              </Button>
            </div>
          )}
        </div>
      )}

      {uploadError && (
        <Callout tone="danger" title={t('materials.uploadFailed')} role="alert">
          {uploadError}
        </Callout>
      )}

      {materials.length > 0 ? (
        <ul className={styles.list} role="list" aria-label={t('materials.uploaded')}>
          {materials.map((material) => {
            const Icon = KIND_ICONS[material.kind] ?? File;
            const failed = material.status === 'failed';
            return (
              <li key={material.id} className={styles.item}>
                <span className={failed ? styles.kindIconFailed : styles.kindIcon} aria-hidden="true">
                  <Icon />
                </span>
                <div className={styles.itemBody}>
                  <p className={styles.itemName} title={material.originalName}>
                    {material.originalName}
                  </p>
                  <p className={styles.itemMeta}>
                    {t('materials.addedMeta', { meta: materialMeta(material), date: formatDateTime(material.createdAt) })}
                  </p>
                  {failed && material.error && <p className={styles.itemError}>{serverText(material.error)}</p>}
                  <MaterialOcrStatus material={material} />
                  {material.role === 'exam_questions' && (
                    <p className={styles.itemRole}>
                      <ClipboardList aria-hidden="true" /> {t('examQuestions.role.isList')}
                    </p>
                  )}
                </div>
                <MaterialStatus status={material.status} />
                <MaterialMenu material={material} onRoleChanged={onRoleChanged} onDelete={() => setToDelete(material)} />
              </li>
            );
          })}
        </ul>
      ) : (
        !staged.length && <p className={styles.emptyList}>{t('materials.empty')}</p>
      )}

      <PasteMaterialModal
        open={pasting}
        subjectId={subjectId}
        onUploaded={(created) => {
          onUploaded(created);
          toast.success(t('materials.readyToast', { count: created.length }));
        }}
        onClose={() => setPasting(false)}
      />

      <ConfirmDialog
        open={Boolean(toDelete)}
        title={t('materials.deleteTitle')}
        message={
          toDelete
            ? t('materials.deleteText', { name: toDelete.originalName })
            : ''
        }
        confirmLabel={t('common.delete')}
        pending={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </section>
  );
}
