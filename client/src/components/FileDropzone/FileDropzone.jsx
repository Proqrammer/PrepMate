import { useEffect, useId, useRef, useState } from 'react';
import { Check, CloudUpload } from 'lucide-react';
import { cx } from '@/utils/cx';
import { Trans } from '@/i18n';
import styles from './FileDropzone.module.scss';

const TAKEN_MS = 1200;

/**
 * Drag-and-drop area backed by a real file input (keyboard and screen-reader friendly).
 * Calls `onFiles(File[])` with whatever the user picked or dropped. `compact`: one low row.
 */
export function FileDropzone({ onFiles, accept, multiple = true, disabled = false, title, hint, compact = false, className }) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [taken, setTaken] = useState(0); // counts up with every choice; back to 0 after a moment

  useEffect(() => {
    if (!taken) return undefined;
    const timer = window.setTimeout(() => setTaken(0), TAKEN_MS);
    return () => window.clearTimeout(timer);
  }, [taken]);

  const emit = (fileList) => {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    setTaken((count) => count + 1);
    onFiles(files);
  };

  const handleDragEnter = (event) => {
    event.preventDefault();
    if (disabled) return;
    dragDepth.current += 1;
    setDragging(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
  };

  const handleDrop = (event) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (!disabled) emit(event.dataTransfer.files);
  };

  const handleChange = (event) => {
    emit(event.target.files);
    // Allow picking the same file again after removing it.
    event.target.value = '';
  };

  return (
    <label
      htmlFor={inputId}
      className={cx(styles.zone, compact && styles.compact, dragging && styles.dragging, disabled && styles.disabled, className)}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        className={styles.input}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={handleChange}
        aria-describedby={hint ? hintId : undefined}
      />
      <span className={styles.iconWrap} aria-hidden="true">
        {taken ? <Check key={taken} className={cx(styles.icon, styles.taken)} /> : <CloudUpload className={styles.icon} />}
      </span>
      <span className={styles.text}>
        <span className={styles.title}>{title ?? <Trans k="dropzone.chooseOrDrag" components={{ link: <span className={styles.link} /> }} />}</span>
        {hint && (
          <span id={hintId} className={styles.hint}>
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}
