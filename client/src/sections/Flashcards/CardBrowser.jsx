import { memo, useDeferredValue, useMemo, useState } from 'react';
import { ChevronDown, EyeOff, Eye, Layers, ListFilter, Pencil, Search, Trash2 } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Input } from '@/components/Input/Input';
import { Select } from '@/components/Select/Select';
import { useToast } from '@/hooks/useToast';
import { deleteFlashcard, updateFlashcard } from '@/services/flashcards.service';
import { getErrorMessage } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { DeckExport } from './DeckExport';
import { BUCKET_LABELS, KIND_LABELS, cardKind, dueLabel } from './flashcardUtils';
import { t, useT } from '@/i18n';
import styles from './Flashcards.module.scss';

const PAGE_SIZE = 50;
const KIND_OPTIONS = [
  { value: '', get label() { return t('flashcards.filters.allKinds'); } },
  { value: 'term', get label() { return t('common.keyTerms'); } },
  { value: 'question', get label() { return t('header.questions'); } },
  { value: 'custom', get label() { return t('flashcards.filters.yours'); } },
];
const STATE_OPTIONS = [
  { value: '', get label() { return t('flashcards.filters.anyState'); } },
  { value: 'due', get label() { return t('flashcards.dueToday'); } },
  { value: 'new', get label() { return t('flashcards.states.new'); } },
  { value: 'learning', get label() { return t('flashcards.states.learning'); } },
  { value: 'young', get label() { return t('flashcards.filters.young'); } },
  { value: 'mature', get label() { return t('flashcards.filters.mature'); } },
  { value: 'suspended', get label() { return t('flashcards.filters.suspended'); } },
  { value: 'leech', get label() { return t('flashcards.filters.leeches'); } },
];
const BUCKET_TONES = { new: 'primary', learning: 'warning', young: 'teal', mature: 'success' };
const EMPTY_FILTERS = { q: '', topicId: '', kind: '', state: '' };

const endOfToday = () => {
  const end = new Date();
  end.setHours(24, 0, 0, 0);
  return end.getTime();
};

function matches(card, filters, query, todayEnd) {
  if (filters.topicId && card.topic !== filters.topicId) return false;
  if (filters.kind && card.source.kind !== filters.kind) return false;
  switch (filters.state) {
    case 'suspended':
      if (!card.suspended) return false;
      break;
    case 'leech':
      if (!card.leech) return false;
      break;
    case 'due':
      if (card.suspended || card.state === 'new' || !card.due || new Date(card.due).getTime() >= todayEnd) return false;
      break;
    case '':
      break;
    default:
      if (card.suspended || card.bucket !== filters.state) return false;
  }
  if (query) {
    const haystack = `${card.front}\n${card.back}\n${card.topicTitle}`.toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  return true;
}

const CardRow = memo(function CardRow({ card, busy, onEdit, onToggleSuspend, onDelete }) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const kind = cardKind(card);
  const due = card.suspended ? null : dueLabel(card);
  const bodyId = `card-body-${card.id}`;
  // Closed: only the question. The options of a multiple-choice card come with the whole card.
  const front = expanded || kind !== 'mcq' ? card.front : card.front.split(/\n{2,}/)[0];
  const facts = [KIND_LABELS[kind], due, card.topicTitle].filter(Boolean);
  return (
    <li className={cx(styles.row, card.suspended && styles.rowSuspended)}>
      <div className={styles.rowFrontSide}>
        <p className={cx(styles.rowFront, !expanded && styles.clamp)}>{front}</p>
        <p className={styles.rowMeta}>
          {card.suspended ? (
            <Badge size="sm" tone="danger">
              {t('flashcards.suspended')}
            </Badge>
          ) : (
            <Badge size="sm" tone={BUCKET_TONES[card.bucket]}>
              {BUCKET_LABELS[card.bucket]}
            </Badge>
          )}
          {card.leech && (
            <Badge size="sm" tone="warning">
              {t('flashcards.leech')}
            </Badge>
          )}
          <span>{facts.join(' · ')}</span>
        </p>
      </div>
      <p id={bodyId} className={cx(styles.rowBack, !expanded && styles.clamp)}>
        {card.back}
      </p>
      <div className={styles.rowActions}>
        <Button
          variant="ghost"
          size="sm"
          iconOnly
          icon={ChevronDown}
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((value) => !value)}
          className={cx(styles.expand, expanded && styles.expandOpen)}
        >
          {expanded ? t('flashcards.showLess') : t('flashcards.showWhole')}
        </Button>
        {card.editable && (
          <Button variant="ghost" size="sm" iconOnly icon={Pencil} onClick={() => onEdit(card)} disabled={busy}>
            {t('flashcards.editCard')}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          iconOnly
          icon={card.suspended ? Eye : EyeOff}
          onClick={() => onToggleSuspend(card)}
          disabled={busy}
        >
          {card.suspended ? t('flashcards.unsuspendCard') : t('flashcards.suspendCard')}
        </Button>
        {card.editable && (
          <Button variant="dangerGhost" size="sm" iconOnly icon={Trash2} onClick={() => onDelete(card)} disabled={busy}>
            {t('flashcards.deleteCard')}
          </Button>
        )}
      </div>
    </li>
  );
});

/** Searchable, filterable list of a subject's cards with edit / suspend / delete actions. */
export function CardBrowser({ subjectId, cards, topics, onEdit, onCardChanged, onCardDeleted, onAddCard }) {
  const t = useT();
  const toast = useToast();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [busyId, setBusyId] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const deferredQuery = useDeferredValue(filters.q.trim().toLowerCase());

  const topicOptions = useMemo(
    () => [{ value: '', label: t('common.allTopics') }, ...topics.map((topic) => ({ value: topic.id, label: topic.title }))],
    [topics, t],
  );
  const visible = useMemo(() => {
    const todayEnd = endOfToday();
    return cards.filter((card) => matches(card, filters, deferredQuery, todayEnd));
  }, [cards, filters, deferredQuery]);
  const filtered = Object.values(filters).some(Boolean);

  const update = (field) => (event) => {
    setLimit(PAGE_SIZE);
    setFilters((current) => ({ ...current, [field]: event.target.value }));
  };

  const toggleSuspend = async (card) => {
    setBusyId(card.id);
    try {
      const updated = await updateFlashcard(card.id, { suspended: !card.suspended });
      onCardChanged(updated);
      toast.success(updated.suspended ? t('flashcards.suspendedToast') : t('flashcards.unsuspendedToast'));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteFlashcard(toDelete.id);
      onCardDeleted(toDelete.id);
      toast.success(t('flashcards.deletedToast'));
      setToDelete(null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className={styles.browser} aria-labelledby="card-browser-title">
      <div className={styles.browserHeader}>
        <div>
          <h3 id="card-browser-title" className={styles.sectionTitle}>
            {t('flashcards.allCards')}
          </h3>
          <p className={styles.count} aria-live="polite">
            {filtered ? t('flashcards.countOf', { shown: visible.length, count: cards.length }) : t('units.cards', { count: cards.length })}
          </p>
        </div>
        <DeckExport subjectId={subjectId} disabled={!cards.length} />
      </div>

      <div className={styles.listCard}>
        {cards.length > 0 && (
          <div className={styles.filters} role="search" aria-label={t('flashcards.filterCards')}>
            <Input
              label={t('flashcards.searchCards')}
              hideLabel
              type="search"
              placeholder={t('flashcards.searchPlaceholder')}
              value={filters.q}
              onChange={update('q')}
              endAdornment={<Search aria-hidden="true" className={styles.searchIcon} />}
              maxLength={200}
            />
            <Select label={t('common.topic')} hideLabel size="sm" options={topicOptions} value={filters.topicId} onChange={update('topicId')} />
            <Select label={t('flashcards.cardType')} hideLabel size="sm" options={KIND_OPTIONS} value={filters.kind} onChange={update('kind')} />
            <Select label={t('flashcards.cardState')} hideLabel size="sm" options={STATE_OPTIONS} value={filters.state} onChange={update('state')} />
          </div>
        )}

        {cards.length === 0 ? (
          <EmptyState
            compact
            className={styles.noRows}
            icon={Layers}
            title={t('flashcards.noCardsTitle')}
            description={t('flashcards.noCardsText')}
            action={<Button onClick={onAddCard}>{t('flashcards.createCard')}</Button>}
          />
        ) : visible.length === 0 ? (
          <EmptyState
            compact
            className={styles.noRows}
            icon={ListFilter}
            title={t('flashcards.noneMatch')}
            action={
              <Button variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
                {t('common.clearFilters')}
              </Button>
            }
          />
        ) : (
          <>
            <ul className={styles.rows} role="list">
              {visible.slice(0, limit).map((card) => (
                <CardRow
                  key={card.id}
                  card={card}
                  busy={busyId === card.id}
                  onEdit={onEdit}
                  onToggleSuspend={toggleSuspend}
                  onDelete={setToDelete}
                />
              ))}
            </ul>
            {visible.length > limit && (
              <div className={styles.more}>
                <Button variant="secondary" onClick={() => setLimit((value) => value + PAGE_SIZE)}>
                  {t('flashcards.showMore', { count: Math.min(PAGE_SIZE, visible.length - limit) })}
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title={t('flashcards.deleteTitle')}
        message={t('flashcards.deleteText')}
        confirmLabel={t('flashcards.deleteCard')}
        pending={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </section>
  );
}
