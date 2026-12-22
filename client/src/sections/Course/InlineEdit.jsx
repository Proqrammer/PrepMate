import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { cx } from '@/utils/cx';
import { getErrorMessage, getFieldErrors } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './Course.module.scss';

function EditForm({ name, initial, submitLabel, validate, onSave, onClose, ...field }) {
  const t = useT();
  const inputRef = useRef(null);
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => inputRef.current?.focus(), []);

  const submit = async (event) => {
    event.preventDefault();
    const problem = validate?.(value, inputRef.current) ?? '';
    setError(problem);
    if (problem) {
      inputRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      await onSave(value.trim());
      onClose();
    } catch (failure) {
      setSaving(false);
      setError(getFieldErrors(failure)[name] ?? getErrorMessage(failure));
    }
  };

  return (
    <form className={cx(styles.form, field.multiline && styles.wide)} onSubmit={submit} noValidate>
      <Input ref={inputRef} name={name} value={value} onChange={(event) => setValue(event.target.value)} error={error} autoComplete="off" {...field} />
      <div className={styles.actions}>
        <Button type="submit" loading={saving}>
          {submitLabel ?? t('common.save')}
        </Button>
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** A button that opens one field in its place. `onSave(value)` may reject; the message is shown at the field. */
export function InlineEdit({ openLabel, openIcon, openSize, openVariant = 'secondary', ...form }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open && wasOpen.current) buttonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  if (open) return <EditForm {...form} onClose={() => setOpen(false)} />;
  return (
    <Button ref={buttonRef} variant={openVariant} size={openSize} icon={openIcon} onClick={() => setOpen(true)}>
      {openLabel}
    </Button>
  );
}
