import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Mail, Save, ShieldCheck, Trash2, TriangleAlert } from 'lucide-react';
import { Input } from '@/components/Input/Input';
import { PasswordInput } from '@/components/PasswordInput/PasswordInput';
import { Select } from '@/components/Select/Select';
import { Button } from '@/components/Button/Button';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { useAuth } from '@/hooks/useAuth';
import { BackupCard } from '@/sections/Backups/BackupCard';
import { AccountEmail } from '@/sections/AccountEmail/AccountEmail';
import { AccountPassword } from '@/sections/AccountPassword/AccountPassword';
import { useToast } from '@/hooks/useToast';
import { languageOptions } from '@/utils/languages';
import { formatDate } from '@/utils/formatDate';
import { getErrorCode, getErrorMessage, getErrorStatus, getFieldErrors } from '@/utils/errors';
import { validateName } from '@/utils/validators';
import { Trans, useT } from '@/i18n';
import { SettingBlock, SettingRow, SettingsCard, SettingsFooter } from './SettingsCard';
import styles from './AccountSettings.module.scss';

const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('');

function ProfileForm({ user }) {
  const t = useT();
  const { updateUser } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ name: user.name, preferredLanguage: user.preferredLanguage || 'en' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const id = useId();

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
    <form onSubmit={handleSubmit} noValidate>
      <SettingRow label={t('common.name')} htmlFor={`${id}-name`}>
        <Input
          id={`${id}-name`}
          name="name"
          autoComplete="name"
          value={form.name}
          maxLength={80}
          onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          error={errors.name}
          required
        />
      </SettingRow>
      <SettingRow label={t('common.languageForHeadings')} hint={t('account.languageHint')} hintId={`${id}-language-hint`} htmlFor={`${id}-language`}>
        <Select
          id={`${id}-language`}
          name="preferredLanguage"
          value={form.preferredLanguage}
          onChange={(event) => setForm((current) => ({ ...current, preferredLanguage: event.target.value }))}
          options={languageOptions()}
          error={errors.preferredLanguage}
          aria-describedby={`${id}-language-hint${errors.preferredLanguage ? ` ${id}-language-error` : ''}`}
        />
      </SettingRow>
      <SettingsFooter>
        <Button type="submit" icon={Save} loading={saving} disabled={!dirty}>
          {t('common.saveChanges')}
        </Button>
      </SettingsFooter>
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
      <SettingsCard titleId="profile-title" title={t('account.profile')} text={user.createdAt && t('account.memberSince', { date: formatDate(user.createdAt) })} avatar={initials(user.name)}>
        <ProfileForm key={`${user.name}-${user.preferredLanguage}`} user={user} />
      </SettingsCard>

      {/* R3-B: email address, confirmation status and change */}
      <SettingsCard id="email" titleId="email-title" icon={Mail} title={t('account.emailAddress')} text={t('account.emailHint')}>
        <AccountEmail />
        <AccountPassword />
      </SettingsCard>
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
      <SettingsCard titleId="privacy-title" icon={ShieldCheck} title={t('footer.privacy')}>
        <SettingBlock className={styles.privacy}>
          <ul className={styles.privacyList} role="list">
            {[t('account.privacyFiles'), t('account.privacyVisible'), t('account.privacyDelete')].map((text) => (
              <li key={text}>
                <Check aria-hidden="true" /> <span>{text}</span>
              </li>
            ))}
          </ul>
          {/* R3-B */}
          <p className={styles.help}>
            <Trans k="account.privacyDetails" components={{ privacy: <Link to="/privacy" />, terms: <Link to="/terms" /> }} />
          </p>
        </SettingBlock>
      </SettingsCard>

      {user?.role === 'admin' && <BackupCard />}

      <SettingsCard titleId="danger-title" icon={TriangleAlert} title={t('account.dangerZone')} tone="danger">
        <SettingRow label={t('account.dangerText')} hint={t('account.dangerFinal')}>
          <div className={styles.end}>
            <Button variant="danger" icon={Trash2} onClick={() => setDeleteOpen(true)}>
              {t('account.deleteAccount')}
            </Button>
          </div>
        </SettingRow>
      </SettingsCard>

      <DeleteAccountDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </>
  );
}
