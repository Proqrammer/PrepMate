import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Select } from '@/components/Select/Select';
import { createRoom } from '@/services/groups.service';
import { getErrorMessage } from '@/utils/errors';
import { t, useT } from '@/i18n';
import styles from './Groups.module.scss';

const TIMES = [10, 15, 20, 30, 45, 60].map((s) => ({ value: String(s), get label() { return t('startRoom.perQuestion', { count: s }); } }));
const COUNTS = [5, 10, 15, 20, 30];
const MAX_COUNT = COUNTS.at(-1);

/** Lengths a set of `available` questions can have; the last one is the whole set when it fits in a quiz. */
const countOptions = (available) => {
  const shorter = COUNTS.filter((n) => n < available || (n === MAX_COUNT && n <= available)).map((n) => ({ value: String(n), label: t('units.questions', { count: n }) }));
  return available < MAX_COUNT ? [...shorter, { value: String(available), label: t('startRoom.allQuestions', { count: available }) }] : shorter;
};

/** Opens a live quiz room over the multiple-choice questions of a shared set. */
export function StartRoomModal({ open, groupId, sets, initialSetId, onClose }) {
  const t = useT();
  const navigate = useNavigate();
  const usable = sets.filter((s) => s.counts?.mcq > 0);
  const [setId, setSetId] = useState(initialSetId && usable.some((s) => s.id === initialSetId) ? initialSetId : usable[0]?.id ?? '');
  const [time, setTime] = useState('20');
  const [wantedCount, setCount] = useState('10');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const chosen = usable.find((s) => s.id === setId);
  const counts = countOptions(chosen?.counts.mcq ?? 0);
  const count = counts.some((c) => c.value === wantedCount) ? wantedCount : counts.at(-1).value;

  const submit = async (event) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const room = await createRoom(groupId, { setId, timePerQuestionSec: Number(time), questionCount: Number(count) });
      navigate(`/rooms/${room.id}`);
    } catch (err) {
      setError(err);
      setPending(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('startRoom.title')} dismissible={!pending}>
      <form className={styles.form} onSubmit={submit}>
        {!usable.length ? (
          <Callout tone="info">{t('startRoom.needMcq')}</Callout>
        ) : (
          <>
            <p className={styles.muted}>
              {t('startRoom.intro')}
            </p>
            <Select
              label={t('startRoom.questionSet')}
              options={usable.map((s) => ({ value: s.id, label: t('startRoom.setOption', { title: s.title, count: s.counts.mcq }) }))}
              value={setId}
              onChange={(e) => setSetId(e.target.value)}
              data-autofocus
            />
            <Select label={t('startRoom.timeLimit')} options={TIMES} value={time} onChange={(e) => setTime(e.target.value)} />
            <Select
              label={t('startRoom.questionCount')}
              options={counts}
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </>
        )}
        {error && (
          <Callout tone="danger" role="alert">
            {getErrorMessage(error)}
          </Callout>
        )}
        <ModalFooter>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={pending} disabled={!setId}>
            {t('startRoom.open')}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
