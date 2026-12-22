import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, LoaderCircle, Mic, Square, X } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useFetch } from '@/hooks/useAsync';
import { getAnswerTools, readAnswer } from '@/services/recall.service';
import { getErrorMessage, isCancelError } from '@/utils/errors';
import { t, useT } from '@/i18n';
import { canRecord, clock, shrinkPhoto } from './answerFiles';
import { useRecorder } from './useRecorder';
import styles from './Recall.module.scss';

const MIC_PROBLEM = {
  get NotAllowedError() { return t('recall.tools.micBlocked'); },
  get NotFoundError() { return t('recall.tools.noMic'); },
};
const READING = {
  get speech() { return t('recall.tools.readingSpeech'); },
  get photo() { return t('recall.tools.readingPhoto'); },
};

/**
 * Speak the answer, or photograph a handwritten one. `onText(text)` gets what was read; `onBusy(busy)` says when
 * something is still on its way. Hidden where the server or the browser cannot do it.
 */
export function AnswerTools({ onText, onBusy }) {
  const t = useT();
  const fetcher = useCallback((signal) => getAnswerTools({ signal }), []);
  const { data: offered } = useFetch(fetcher);
  const [reading, setReading] = useState(null); // 'speech' | 'photo'
  const [problem, setProblem] = useState('');
  const [added, setAdded] = useState(false);
  const request = useRef(null);
  const picker = useRef(null);

  const read = async (kind, prepare) => {
    const controller = new AbortController();
    request.current = controller;
    setReading(kind);
    setProblem('');
    setAdded(false);
    try {
      let blob;
      try {
        blob = await prepare();
      } catch {
        setProblem(t('recall.tools.badPhoto'));
        return;
      }
      const text = await readAnswer(kind, blob, { signal: controller.signal });
      if (controller.signal.aborted) return;
      onText(text);
      setAdded(true);
    } catch (error) {
      if (!isCancelError(error) && !controller.signal.aborted) setProblem(getErrorMessage(error));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setReading(null);
      }
    }
  };

  const { seconds, start, stop, cancel } = useRecorder((blob) => read('speech', () => blob));
  const recording = seconds !== null;
  const busy = recording || reading !== null;
  useEffect(() => onBusy(busy), [busy, onBusy]);
  useEffect(() => () => request.current?.abort(), []);

  const speak = () => {
    setProblem('');
    setAdded(false);
    start().catch((error) => setProblem(MIC_PROBLEM[error?.name] ?? t('recall.tools.noMic')));
  };
  const choosePhoto = (event) => {
    const [file] = event.target.files;
    event.target.value = ''; // the same photo can be chosen again
    if (file) read('photo', () => shrinkPhoto(file));
  };

  const voice = offered?.voice && canRecord();
  const photo = offered?.photo;
  if (!voice && !photo) return null;

  return (
    <div className={styles.tools}>
      {recording && (
        <div className={styles.recording}>
          <span className={styles.recordingState}>
            <span className={styles.recordingDot} aria-hidden="true" />
            {t('recall.tools.listening')} <span role="timer">{clock(seconds)}</span>
          </span>
          <Button size="sm" icon={Square} onClick={stop}>
            {t('recall.tools.stop')}
          </Button>
          <Button size="sm" variant="ghost" icon={X} onClick={cancel}>
            {t('common.cancel')}
          </Button>
        </div>
      )}
      {reading && (
        <div className={styles.recording}>
          <span className={styles.recordingState} role="status">
            <LoaderCircle className={styles.toolSpinner} aria-hidden="true" />
            {READING[reading]}
          </span>
          <Button size="sm" variant="ghost" icon={X} onClick={() => request.current?.abort()}>
            {t('common.cancel')}
          </Button>
        </div>
      )}
      {!busy && (
        <div className={styles.toolButtons}>
          {voice && (
            <Button size="sm" variant="secondary" icon={Mic} onClick={speak}>
              {t('recall.tools.speak')}
            </Button>
          )}
          {photo && (
            <Button size="sm" variant="secondary" icon={Camera} onClick={() => picker.current.click()}>
              {t('recall.tools.photo')}
            </Button>
          )}
        </div>
      )}
      <input ref={picker} type="file" accept="image/*" hidden onChange={choosePhoto} aria-label={t('recall.tools.photo')} />
      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : (
        <p className={styles.toolNote} role="status">
          {added ? t('recall.tools.added') : t('recall.tools.local')}
        </p>
      )}
    </div>
  );
}
