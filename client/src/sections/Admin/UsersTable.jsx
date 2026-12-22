import { useCallback, useEffect, useState } from 'react';
import { Ban, ChevronLeft, ChevronRight, RotateCcw, Search } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Input } from '@/components/Input/Input';
import { Select } from '@/components/Select/Select';
import { Spinner } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { listAdminUsers, setUserDisabled } from '@/services/admin.service';
import { formatDate, formatDateTime } from '@/utils/formatDate';
import { getErrorMessage } from '@/utils/errors';
import { t, useT } from '@/i18n';
import { cx } from '@/utils/cx';
import styles from './Admin.module.scss';

const SORTS = [
  { value: 'createdAt:desc', get label() { return t('admin.sort.newest'); } },
  { value: 'createdAt:asc', get label() { return t('admin.sort.oldest'); } },
  { value: 'lastActiveAt:desc', get label() { return t('admin.sort.active'); } },
  { value: 'name:asc', get label() { return t('admin.sort.name'); } },
  { value: 'email:asc', get label() { return t('admin.sort.email'); } },
];
const LIMIT = 20;
const TONES = ['primary', 'teal', 'accent', 'success'];
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('');

/** Always the same colour for the same person. */
const toneOf = (name = '') => TONES[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TONES.length];

/** Users table: search, sort, paging; disable/enable normal accounts (audit-logged on the server). */
export function UsersTable({ currentUserId, onChanged }) {
  const t = useT();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('createdAt:desc');
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState(null);
  const [pending, setPending] = useState(false);

  // Debounced search.
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [query]);

  const [field, dir] = sort.split(':');
  const fetcher = useCallback((signal) => listAdminUsers({ q: q || undefined, sort: field, dir, page, limit: LIMIT }, { signal }), [q, field, dir, page]);
  const { data, error, loading, reload, setData } = useFetch(fetcher);

  const toggle = async () => {
    setPending(true);
    try {
      const user = await setUserDisabled(target.id, !target.disabled);
      setData((prev) => ({ ...prev, users: prev.users.map((u) => (u.id === user.id ? user : u)) }));
      toast.success(user.disabled ? t('admin.users.disabledToast', { email: user.email }) : t('admin.users.enabledToast', { email: user.email }));
      onChanged?.();
      setTarget(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <section className={styles.section} aria-labelledby="users-title">
      <div className={styles.sectionHead}>
        <h2 id="users-title" className={styles.sectionTitle}>
          {t('admin.tabs.users')} {loading && data && <Spinner size="sm" />}
        </h2>
        <div className={styles.toolbar}>
          <Input
            label={t('admin.users.search')}
            hideLabel
            placeholder={t('admin.users.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            endAdornment={<Search aria-hidden="true" />}
            maxLength={100}
            className={styles.search}
            type="search"
          />
          <Select label={t('admin.users.sort')} hideLabel options={SORTS} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} />
        </div>
      </div>
      {!data && (
        <div className={styles.pad}>
          {error ? <ErrorState title={t('admin.users.failed')} error={error} onRetry={reload} /> : <Spinner showLabel label={t('admin.users.loading')} />}
        </div>
      )}
      {data && (
        <>
          <div className={styles.tableWrap}>
            <table className={cx(styles.table, styles.stacked)}>
              <caption className="visually-hidden">{t('admin.users.caption', { count: data.total })}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('common.accountPage')}</th>
                  <th scope="col">{t('admin.users.created')}</th>
                  <th scope="col">{t('admin.users.lastActive')}</th>
                  <th scope="col" className={styles.num}>
                    {t('header.subjects')}
                  </th>
                  <th scope="col">{t('admin.users.role')}</th>
                  <th scope="col">
                    <span className="visually-hidden">{t('admin.users.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id} className={u.disabled ? styles.disabledRow : undefined}>
                    <td className={styles.personCell}>
                      <div className={styles.person}>
                        <span className={cx(styles.avatar, styles[`tone-${toneOf(u.name)}`])} aria-hidden="true">
                          {initials(u.name)}
                        </span>
                        <span className={styles.personText}>
                          <span className={styles.strong}>{u.name}</span>
                          <span className={styles.personEmail}>{u.email}</span>
                        </span>
                      </div>
                    </td>
                    <td data-label={t('admin.users.created')}>{formatDate(u.createdAt)}</td>
                    <td data-label={t('admin.users.lastActive')}>{u.lastActiveAt ? formatDateTime(u.lastActiveAt) : '—'}</td>
                    <td data-label={t('header.subjects')} className={styles.num}>
                      <strong>{u.subjectCount}</strong>
                    </td>
                    <td data-label={t('admin.users.role')}>
                      <span className={styles.badges}>
                        <Badge tone={u.role === 'admin' ? 'accent' : 'neutral'}>
                          {t(`admin.roles.${u.role}`)}
                        </Badge>
                        {u.disabled && (
                          <Badge tone="danger">
                            {t('admin.users.disabled')}
                          </Badge>
                        )}
                      </span>
                    </td>
                    <td className={styles.actionCell}>
                      {u.role !== 'admin' && u.id !== currentUserId && (
                        <Button size="sm" variant="secondary" icon={u.disabled ? RotateCcw : Ban} onClick={() => setTarget(u)}>
                          {u.disabled ? t('admin.users.enable') : t('admin.users.disable')}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {!data.users.length && (
                  <tr>
                    <td colSpan={6} className={styles.emptyCell}>
                      {t('admin.users.noMatch', { query: q })}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className={styles.pager}>
            <span className={styles.muted}>
              {t('admin.users.footer', { count: data.total, page: data.page, pages: data.pages })}
            </span>
            <Button size="sm" variant="secondary" icon={ChevronLeft} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              {t('common.previous')}
            </Button>
            <Button size="sm" variant="secondary" iconRight={ChevronRight} disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>
              {t('common.next')}
            </Button>
          </div>
        </>
      )}
      <ConfirmDialog
        open={Boolean(target)}
        title={target?.disabled ? t('admin.users.enableTitle', { email: target?.email }) : t('admin.users.disableTitle', { email: target?.email })}
        message={
          target?.disabled
            ? t('admin.users.enableText')
            : t('admin.users.disableText')
        }
        confirmLabel={target?.disabled ? t('admin.users.enableAccount') : t('admin.users.disableAccount')}
        tone={target?.disabled ? 'primary' : 'danger'}
        pending={pending}
        onConfirm={toggle}
        onCancel={() => setTarget(null)}
      />
    </section>
  );
}
