import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Save, Trash2 } from 'lucide-react';
import { Input } from '@/components/Input/Input';
import { PasswordInput } from '@/components/PasswordInput/PasswordInput';
import { Select } from '@/components/Select/Select';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { useAuth } from '@/hooks/useAuth';
import { BackupCard } from '@/sections/Backups/BackupCard';
import { AccountEmail } from '@/sections/AccountEmail/AccountEmail';
import { useToast } from '@/hooks/useToast';
import { languageOptions } from '@/utils/languages';
import { formatDate } from '@/utils/formatDate';
import { getErrorCode, getErrorMessage, getErrorStatus, getFieldErrors } from '@/utils/errors';
import { validateName } from '@/utils/validators';
import { Trans, useT } from '@/i18n';
import styles from './AccountSettings.module.scss';

function ProfileForm({ user }) {
  const t = useT();
  const { updateUser } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ name: user.name, preferredLanguage: user.preferredLanguage || 'en' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const dirty = form.name.trim() !== user.name || form.preferredLanguage !== user.preferredLanguage;

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nameError = validateName(form.name);
    setErrors({ name: nameError });
    if (nameError || !dirty) return;

    const changes = {};
    if (form.name.trim() !== user.name) changes.name = form.name.trim();
    if (form.preferredLanguage !== user.preferredLanguage) changes.preferredLanguage = form.preferredLanguage;

    setSaving(true);
    try {
      await updateUser(changes);
      toast.success(t('account.profileUpdated'));
    } catch (error) {
      const fieldErrors = getFieldErrors(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      else toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <Input
        label={t('common.name')}
        name="name"
        autoComplete="name"
        value={form.name}
        maxLength={80}
        onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
        error={errors.name}
        required
      />
      <Select
        label={t('common.languageForHeadings')}
        name="preferredLanguage"
        value={form.preferredLanguage}
        onChange={(event) => setForm((current) => ({ ...current, preferredLanguage: event.target.value }))}
        options={languageOptions()}
        error={errors.preferredLanguage}
        hint={t('account.languageHint')}
      />
      <div className={styles.actions}>
        <Button type="submit" icon={Save} loading={saving} disabled={!dirty}>
          {t('common.saveChanges')}
        </Button>
      </div>
    </form>
  );
}

function DeleteAccountDialog({ open, onClose }) {
  const t = useT();
  const { deleteAccount } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const close = () => {
    setPassword('');
    setError('');
    onClose();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!password) {
      setError(t('accountEmail.enterPassword'));
      return;
    }
    setDeleting(true);
    setError('');
    try {
      await deleteAccount(password);
      toast.success(t('account.deletedToast'));
      navigate('/', { replace: true });
    } catch (deleteError) {
      setDeleting(false);
      const wrongPassword = getErrorCode(deleteError) === 'INVALID_PASSWORD' || getErrorStatus(deleteError) === 403;
      setError(wrongPassword ? t('accountEmail.wrongPassword') : getErrorMessage(deleteError));
    }
  };

  return (
    <Modal open={open} onClose={close} title={t('account.deleteTitle')} size="sm" dismissible={!deleting}>
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <p>
          {t('account.deleteText')}
        </p>
        <PasswordInput
          label={t('account.confirmPassword')}
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (error) setError('');
          }}
          error={error}
          required
          data-autofocus
        />
        <ModalFooter>
          <Button variant="secondary" onClick={close} disabled={deleting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="danger" icon={Trash2} loading={deleting}>
            {t('account.deleteAccount')}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/** Account → Profile: name, language for headings, email address. */
export function ProfileSettings() {
  const t = useT();
  const { user } = useAuth();
  if (!user) return null;

  return (
    <>
      <section className={styles.card} aria-labelledby="profile-title">
        <div className={styles.cardHead}>
          <h2 id="profile-title" className={styles.cardTitle}>
            {t('account.profile')}
          </h2>
          {user.createdAt && <p className={styles.cardText}>{t('account.memberSince', { date: formatDate(user.createdAt) })}</p>}
        </div>
        <ProfileForm key={`${user.name}-${user.preferredLanguage}`} user={user} />
      </section>

      {/* R3-B: email address, confirmation status and change */}
      <section id="email" className={styles.card} aria-labelledby="email-title">
        <div className={styles.cardHead}>
          <h2 id="email-title" className={styles.cardTitle}>
            {t('account.emailAddress')}
          </h2>
          <p className={styles.cardText}>{t('account.emailHint')}</p>
        </div>
        <AccountEmail />
      </section>
    </>
  );
}

/** Account → Your data: what is stored, and deleting the account. */
export function DataSettings() {
  const t = useT();
  const { user } = useAuth();
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <>
      <section className={styles.card} aria-labelledby="privacy-title">
        <div className={styles.cardHead}>
          <h2 id="privacy-title" className={styles.cardTitle}>
            {t('footer.privacy')}
          </h2>
        </div>
        <ul className={styles.privacyList}>
          <li>{t('account.privacyFiles')}</li>
          <li>{t('account.privacyVisible')}</li>
          <li>{t('account.privacyDelete')}</li>
        </ul>
        {/* R3-B */}
        <p className={styles.cardText}>
          <Trans k="account.privacyDetails" components={{ privacy: <Link to="/privacy" />, terms: <Link to="/terms" /> }} />
        </p>
      </section>

      {user?.role === 'admin' && <BackupCard />}

      <section className={`${styles.card} ${styles.danger}`} aria-labelledby="danger-title">
        <div className={styles.cardHead}>
          <h2 id="danger-title" className={styles.cardTitle}>
            {t('account.dangerZone')}
          </h2>
          <p className={styles.cardText}>{t('account.dangerText')}</p>
        </div>
        <Callout tone="danger">{t('account.dangerFinal')}</Callout>
        <div className={styles.actions}>
          <Button variant="danger" icon={Trash2} onClick={() => setDeleteOpen(true)}>
            {t('account.deleteAccount')}
          </Button>
        </div>
      </section>

      <DeleteAccountDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </>
  );
}
