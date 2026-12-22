import { Radio, Trophy, Zap } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { cx } from '@/utils/cx';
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
  const finished = room.status === 'finished';
  return (
    <li className={styles.row}>
      <span className={cx(styles.rowIcon, !finished && styles.rowIconLive)} aria-hidden="true">
        {finished ? <Trophy /> : <Radio />}
      </span>
      <div className={styles.rowText}>
        <h3 className={styles.rowTitle}>{room.setTitle || t('quiz.quiz')}</h3>
        <p className={styles.meta}>
          <span>{room.isHost ? t('quiz.hostYou') : t('quiz.hostName', { name: room.hostName })}</span>
          <span>{t('quiz.participants', { count: room.participantCount })}</span>
          <span>{t('quiz.perQuestion', { count: room.timePerQuestionSec })}</span>
          <span>{formatDateTime(room.finishedAt ?? room.createdAt)}</span>
        </p>
      </div>
      <div className={styles.rowEnd}>
        <Badge tone={status.tone}>{status.label}</Badge>
        <Button to={`/rooms/${room.id}`} variant={finished ? 'secondary' : 'primary'}>
          {finished ? t('quiz.seeResults') : room.joined ? t('quiz.backToQuiz') : t('quiz.join')}
        </Button>
      </div>
    </li>
  );
}

/** Open quiz rooms of a group and the most recent finished ones (rows inside the card of the page). */
export function RoomList({ rooms, onStart, canStart }) {
  const t = useT();
  return (
    <>
      {rooms.open.length ? (
        <ul className={styles.rows}>
          {rooms.open.map((room) => (
            <RoomRow key={room.id} room={room} />
          ))}
        </ul>
      ) : (
        <div className={styles.empty}>
          <h3>{t('quiz.noneTitle')}</h3>
          <p>{t('quiz.noneText')}</p>
          <Button icon={Zap} onClick={onStart} disabled={!canStart}>
            {t('group.startQuiz')}
          </Button>
        </div>
      )}
      {rooms.recent.length > 0 && (
        <>
          <h3 className={styles.divider}>{t('quiz.recent')}</h3>
          <ul className={styles.rows}>
            {rooms.recent.map((room) => (
              <RoomRow key={room.id} room={room} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
