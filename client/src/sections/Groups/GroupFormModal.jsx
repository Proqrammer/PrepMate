import { useState } from 'react';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { Input } from '@/components/Input/Input';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { getErrorMessage, getFieldErrors } from '@/utils/errors';
import { createGroup, updateGroup } from '@/services/groups.service';
import { useT } from '@/i18n';
import styles from './Groups.module.scss';

/** Create a group, or rename / re-describe one (`group` given). */
export function GroupFormModal({ open, group, onClose, onSaved }) {
  const t = useT();
  const [name, setName] = useState(group?.name ?? '');
  const [description, setDescription] = useState(group?.description ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const payload = { name: name.trim(), description: description.trim() };
      const saved = group ? await updateGroup(group.id, payload) : await createGroup(payload);
      onSaved(saved);
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  };

  const fields = error ? getFieldErrors(error) : {};
  return (
    <Modal open={open} onClose={onClose} title={group ? t('groups.form.edit') : t('groups.form.new')} dismissible={!pending}>
      <form onSubmit={submit} noValidate className={styles.form}>
        <Input
          label={t('groups.form.name')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          required
          data-autofocus
          error={fields.name}
          hint={t('groups.form.nameHint')}
        />
        <Input
          label={t('groups.form.description')}
          multiline
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          showCount
          error={fields.description}
        />
        {error && !fields.name && !fields.description && (
          <Callout tone="danger" role="alert">
            {getErrorMessage(error)}
          </Callout>
        )}
        <ModalFooter>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={pending} disabled={name.trim().length < 2}>
            {group ? t('common.save') : t('groups.createGroup')}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
