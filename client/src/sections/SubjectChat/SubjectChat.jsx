import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Info, Layers, SendHorizontal, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Input } from '@/components/Input/Input';
import { Markdown } from '@/components/Markdown/Markdown';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { SourceMark } from '@/components/SourceMark/SourceMark';
import { Spinner } from '@/components/Spinner/Spinner';
import { CardFormModal } from '@/sections/Flashcards/CardFormModal';
import { useAuth } from '@/hooks/useAuth';
import { useSiteInfo } from '@/hooks/useSiteInfo';
import { useToast } from '@/hooks/useToast';
import { askSubject } from '@/services/chat.service';
import { chatKey } from '@/pwa/offlineData';
import { getErrorMessage } from '@/utils/errors';
import { readJSON, writeJSON } from '@/utils/storage';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import { smallTalkIn } from './smallTalk';
import styles from './SubjectChat.module.scss';

const MAX_TURNS = 20;
const LANGUAGE_KEY = 'prepmate:chat-language';

function Reply({ reply }) {
  const t = useT();
  if (reply.mode === 'talk') return <p>{t(`chat.talk.${reply.talk}`)}</p>;
  return (
    <>
      {reply.answer ? <Markdown>{reply.answer}</Markdown> : <p>{reply.found ? t('chat.places') : t('chat.notFound')}</p>}
      {reply.sources.length > 0 && (
        <div className={styles.sources}>
          <h3>{t('chat.fromMaterials')}</h3>
          <ul role="list">
            {reply.sources.map((source) => (
              <li key={`${source.material}-${source.number}`}>
                <p className={styles.file}>
                  {source.name}
                  <SourceMark source={source} />
                </p>
                <blockquote>{source.quote}</blockquote>
              </li>
            ))}
          </ul>
        </div>
      )}
      {reply.mode === 'passages' && (
        <p className={styles.small}>
          <Info aria-hidden="true" />
          {t('chat.noAi')}
        </p>
      )}
    </>
  );
}

/** Questions about the subject, answered from the student's own materials by the online AI or the free local AI. */
export function SubjectChat({ subjectId, topics }) {
  const t = useT();
  const { user } = useAuth();
  const { answers: company } = useSiteInfo().ai;
  const toast = useToast();
  const storageKey = chatKey(user?.id, subjectId);
  const [turns, setTurns] = useState(() => readJSON(storageKey, []));
  const [question, setQuestion] = useState('');
  const [answerIn, setAnswerIn] = useState(() => (readJSON(LANGUAGE_KEY, 'materials') === 'question' ? 'question' : 'materials'));
  const [asking, setAsking] = useState(null); // the question that is being answered
  const [error, setError] = useState('');
  const [cardDraft, setCardDraft] = useState(null);
  const endRef = useRef(null);
  const request = useRef(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (asking) endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [asking]);

  const store = (next) => {
    setTurns(next);
    writeJSON(storageKey, next);
  };

  const ask = async (text) => {
    const asked = text.trim();
    if (asked.length < 2 || asking) return;
    const talk = smallTalkIn(asked);
    if (talk) {
      setQuestion('');
      setError('');
      store([...turns, { question: asked, reply: { mode: 'talk', talk, answer: null, sources: [] } }].slice(-MAX_TURNS));
      return;
    }
    setAsking(asked);
    setQuestion('');
    setError('');
    const controller = new AbortController();
    request.current = controller;
    try {
      const history = turns
        .filter((turn) => turn.reply.answer && turn.reply.sources.length)
        .slice(-2)
        .map((turn) => ({ question: turn.question, answer: turn.reply.answer.slice(0, 2000) }));
      const reply = await askSubject(subjectId, { question: asked, history, answerIn }, { signal: controller.signal });
      store([...turns, { question: asked, reply }].slice(-MAX_TURNS));
    } catch (err) {
      if (controller.signal.aborted) return;
      setQuestion(asked);
      setError(getErrorMessage(err));
    }
    setAsking(null);
  };

  const submit = (event) => {
    event.preventDefault();
    ask(question);
  };

  return (
    <div className={styles.wrap}>
      <header className={styles.head}>
        <div>
          <h2>{t('chat.title')}</h2>
        </div>
        {turns.length > 0 && (
          <Button variant="ghost" size="sm" icon={Trash2} className={styles.clear} onClick={() => store([])} disabled={Boolean(asking)}>
            {t('chat.clear')}
          </Button>
        )}
      </header>

      <ol className={styles.turns} role="list" aria-live="polite" hidden={!turns.length && !asking}>
        {turns.map((turn, index) => (
          <li key={`${index}-${turn.question}`}>
            <p className={styles.question}>{turn.question}</p>
            <div className={styles.answer}>
              <Reply reply={turn.reply} />
              {turn.reply.answer && turn.reply.sources.length > 0 && (
                <div className={styles.turnActions}>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Layers}
                    onClick={() => setCardDraft({ front: turn.question, back: turn.reply.answer })}
                  >
                    {t('chat.makeFlashcard')}
                  </Button>
                </div>
              )}
            </div>
          </li>
        ))}
        {asking && (
          <li>
            <p className={styles.question}>{asking}</p>
            <div className={styles.answer}>
              <Spinner showLabel label={t('chat.thinking')} />
            </div>
          </li>
        )}
      </ol>
      <div ref={endRef} />

      {error && (
        <Callout tone="danger" role="alert">
          {error}
        </Callout>
      )}

      <form className={cx(styles.form, turns.length > 0 && styles.formStays)} onSubmit={submit}>
        <Input
          label={t('chat.question')}
          hideLabel
          multiline
          rows={2}
          maxLength={500}
          inputClassName={styles.field}
          value={question}
          placeholder={t('chat.placeholder')}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
          }}
        />
        <div className={styles.formBar}>
          <SegmentedControl
            className={styles.language}
            legend={t('chat.answerIn')}
            value={answerIn}
            onChange={(value) => {
              setAnswerIn(value);
              writeJSON(LANGUAGE_KEY, value);
            }}
            options={[
              { value: 'materials', label: t('chat.inMaterials') },
              { value: 'question', label: t('chat.inQuestion') },
            ]}
          />
          <Button type="submit" icon={SendHorizontal} disabled={question.trim().length < 2 || Boolean(asking)}>
            {t('chat.ask')}
          </Button>
        </div>
      </form>

      {company?.freePlan && (
        <p className={styles.small}>
          <Info aria-hidden="true" />
          {t('chat.sentTo', { company: company.name })}
        </p>
      )}

      {turns.at(-1)?.reply.mode === 'ai' && (
        <p className={styles.small}>
          <Info aria-hidden="true" />
          {turns.at(-1).reply.online ? t('chat.checkOnline') : answerIn === 'question' ? t('chat.checkTranslated') : t('chat.check')}
        </p>
      )}

      {(!turns.length || turns.at(-1).reply.mode === 'talk') && !asking && topics.length > 0 && (
        <div className={styles.examples}>
          <h3>{t('chat.examples')}</h3>
          <ul role="list">
            {topics.slice(0, 3).map((topic) => (
              <li key={topic.id}>
                <button type="button" onClick={() => ask(t('chat.explain', { title: topic.title }))}>
                  <span>{t('chat.explain', { title: topic.title })}</span>
                  <ArrowRight aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <CardFormModal
        open={Boolean(cardDraft)}
        subjectId={subjectId}
        initial={cardDraft}
        topics={topics}
        onSaved={() => {
          setCardDraft(null);
          toast.success(t('flashcards.cardCreated'));
        }}
        onClose={() => setCardDraft(null)}
      />
    </div>
  );
}
