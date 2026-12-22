import { Radio, Trophy, Zap } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { formatDateTime } from '@/utils/formatDate';
import { t, useT } from '@/i18n';
import styles from './Groups.module.scss';

const STATUS = {
  lobby: { get label() { return t('quiz.status.waiting'); }, tone: 'primary' },
  question: { get label() { return t('sharedSet.inProgress'); }, tone: 'success' },
  reveal: { get label() { return t('sharedSet.inProgress'); }, tone: 'success' },
  finished: { get label() { return t('quiz.status.finished'); }, tone: 'neutral' },
};

function RoomRow({ room }) {
  const t = useT();
  const status = STATUS[room.status] ?? STATUS.finished;
  return (
    <li className={styles.card}>
      <div className={styles.spread}>
        <h3 className={styles.cardTitle}>{room.setTitle || t('quiz.quiz')}</h3>
        <Badge tone={status.tone} icon={room.status === 'finished' ? Trophy : Radio}>
          {status.label}
        </Badge>
      </div>
      <p className={styles.meta}>
        <span>{room.isHost ? t('quiz.hostYou') : t('quiz.hostName', { name: room.hostName })}</span>
        <span>{t('quiz.participants', { count: room.participantCount })}</span>
        <span>{t('quiz.perQuestion', { count: room.timePerQuestionSec })}</span>
        <span>{formatDateTime(room.finishedAt ?? room.createdAt)}</span>
      </p>
      <div className={styles.row}>
        <Button size="sm" to={`/rooms/${room.id}`} variant={room.status === 'finished' ? 'secondary' : 'primary'}>
          {room.status === 'finished' ? t('quiz.seeResults') : room.joined ? t('quiz.backToQuiz') : t('quiz.join')}
        </Button>
      </div>
    </li>
  );
}

/** Open quiz rooms of a group and the most recent finished ones. */
export function RoomList({ rooms, onStart, canStart }) {
  const t = useT();
  return (
    <div className={styles.stack}>
      {rooms.open.length ? (
        <ul className={styles.list}>
          {rooms.open.map((room) => (
            <RoomRow key={room.id} room={room} />
          ))}
        </ul>
      ) : (
        <EmptyState
          compact
          icon={Zap}
          title={t('quiz.noneTitle')}
          description={t('quiz.noneText')}
          action={canStart ? <Button onClick={onStart}>{t('group.startQuiz')}</Button> : null}
        />
      )}
      {rooms.recent.length > 0 && (
        <>
          <h3 className={styles.sectionTitle}>{t('quiz.recent')}</h3>
          <ul className={styles.list}>
            {rooms.recent.map((room) => (
              <RoomRow key={room.id} room={room} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
