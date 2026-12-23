import { useCallback, useState } from 'react';
import { Layers, Plus, Settings2, Upload } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { CardBrowser } from '@/sections/Flashcards/CardBrowser';
import { CardFormModal } from '@/sections/Flashcards/CardFormModal';
import { DeckImportModal } from '@/sections/Flashcards/DeckImportModal';
import { DeckSettingsModal } from '@/sections/Flashcards/DeckSettingsModal';
import { FlashcardOverview } from '@/sections/Flashcards/FlashcardOverview';
import { ReviewSession } from '@/sections/Flashcards/ReviewSession';
import { ToolHead } from '@/sections/QuestionBank/ToolHead';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { getFlashcardStats, listFlashcards } from '@/services/flashcards.service';
import { useT } from '@/i18n';
import styles from '@/sections/Flashcards/Flashcards.module.scss';

/** Subject tab `flashcards`: spaced-repetition study, card browser, own cards, options and export. */
export function FlashcardsTab({ subjectId, topics, onGoToMaterials }) {
  const t = useT();
  const toast = useToast();
  const [studying, setStudying] = useState(false);
  const [editing, setEditing] = useState(null); // null | 'new' | card
  const [importing, setImporting] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);

  const statsFetcher = useCallback((signal) => getFlashcardStats(subjectId, { signal }), [subjectId]);
  const cardsFetcher = useCallback((signal) => listFlashcards(subjectId, { signal }), [subjectId]);
  const statsState = useFetch(statsFetcher, { enabled: !studying });
  const cardsState = useFetch(cardsFetcher, { enabled: !studying });
  const { reload: reloadStats } = statsState;
  const { reload: reloadCards, setData: setCardsData } = cardsState;

  const refreshAll = useCallback(() => {
    reloadStats();
    reloadCards();
  }, [reloadStats, reloadCards]);

  const endSession = useCallback(() => {
    setStudying(false);
    refreshAll();
  }, [refreshAll]);

  const handleCardChanged = useCallback(
    (card) => {
      setCardsData((data) => (data ? { ...data, cards: data.cards.map((item) => (item.id === card.id ? card : item)) } : data));
      reloadStats();
    },
    [setCardsData, reloadStats],
  );

  const handleCardDeleted = useCallback(
    (cardId) => {
      setCardsData((data) => (data ? { ...data, cards: data.cards.filter((item) => item.id !== cardId), total: data.total - 1 } : data));
      reloadStats();
    },
    [setCardsData, reloadStats],
  );

  const handleSaved = (card, updated) => {
    setEditing(null);
    toast.success(updated ? t('flashcards.cardSaved') : t('flashcards.cardCreated'));
    refreshAll();
  };

  if (studying) {
    return <ReviewSession subjectId={subjectId} onExit={endSession} />;
  }

  const stats = statsState.data;
  const cards = cardsState.data?.cards;
  let content;
  if ((statsState.initialLoading && !stats) || (cardsState.initialLoading && !cards)) {
    content = <PageLoader label={t('flashcards.loading')} />;
  } else if ((statsState.error && !stats) || (cardsState.error && !cards)) {
    content = (
      <ErrorState title={t('flashcards.failed')} error={statsState.error ?? cardsState.error} onRetry={refreshAll} />
    );
  } else if (!stats.counts.total && !topics.length) {
    content = (
      <EmptyState
        icon={Layers}
        title={t('flashcards.emptyTitle')}
        description={t('flashcards.emptyText')}
        action={
          <>
            <Button onClick={onGoToMaterials}>{t('common.goToMaterials')}</Button>
            <Button variant="secondary" icon={Upload} onClick={() => setImporting(true)}>
              {t('flashcards.import.button')}
            </Button>
            <Button variant="secondary" onClick={() => setEditing('new')}>
              {t('flashcards.createCard')}
            </Button>
          </>
        }
      />
    );
  } else {
    content = (
      <>
        <ToolHead
          title={t('subject.tabs.flashcards')}
          text={`${t('units.cards', { count: stats.counts.total })} · ${t('flashcards.notStudied', { count: stats.counts.new })}`}
          actions={
            <>
              <Button variant="ghost" icon={Settings2} onClick={() => setOptionsOpen(true)}>
                {t('flashcards.options')}
              </Button>
              <Button variant="secondary" icon={Upload} onClick={() => setImporting(true)}>
                {t('flashcards.import.button')}
              </Button>
              <Button variant="secondary" icon={Plus} onClick={() => setEditing('new')}>
                {t('flashcards.newCard')}
              </Button>
            </>
          }
        />
        <FlashcardOverview stats={stats} onStudy={() => setStudying(true)} />
        <CardBrowser
          subjectId={subjectId}
          cards={cards}
          topics={topics}
          onEdit={setEditing}
          onCardChanged={handleCardChanged}
          onCardDeleted={handleCardDeleted}
          onAddCard={() => setEditing('new')}
        />
      </>
    );
  }

  return (
    <div className={styles.tab}>
      {content}
      <CardFormModal
        open={Boolean(editing)}
        subjectId={subjectId}
        card={editing && editing !== 'new' ? editing : null}
        topics={topics}
        onSaved={handleSaved}
        onClose={() => setEditing(null)}
      />
      <DeckImportModal
        open={importing}
        subjectId={subjectId}
        topics={topics}
        onImported={(count) => {
          setImporting(false);
          toast.success(t('flashcards.import.done', { count }));
          refreshAll();
        }}
        onClose={() => setImporting(false)}
      />
      <DeckSettingsModal
        open={optionsOpen}
        subjectId={subjectId}
        onSaved={() => {
          setOptionsOpen(false);
          toast.success(t('flashcards.optionsSaved'));
          reloadStats();
        }}
        onClose={() => setOptionsOpen(false)}
      />
    </div>
  );
}
