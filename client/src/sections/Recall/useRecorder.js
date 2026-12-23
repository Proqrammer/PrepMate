import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_RECORDING_S } from './answerFiles';

const release = (stream) => stream.getTracks().forEach((track) => track.stop());

/**
 * Records the microphone. `onRecorded(blob)` runs after `stop()` or when the time is up; `cancel()` and leaving the
 * page throw the recording away. `start()` rejects when the browser gives no microphone.
 */
export function useRecorder(onRecorded) {
  const [seconds, setSeconds] = useState(null); // null: not recording
  const current = useRef(null); // { recorder, stream, timer, keep }
  const mounted = useRef(true);
  const done = useRef(onRecorded);
  useEffect(() => {
    done.current = onRecorded;
  });

  const end = useCallback((keep) => {
    const session = current.current;
    if (!session) return;
    current.current = null;
    session.keep = keep;
    window.clearInterval(session.timer);
    if (session.recorder.state !== 'inactive') session.recorder.stop();
    release(session.stream);
    if (mounted.current) setSeconds(null);
  }, []);

  const start = useCallback(async () => {
    if (current.current) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    if (!mounted.current || current.current) {
      release(stream);
      return;
    }
    try {
      const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 64_000 });
      const session = { recorder, stream, keep: false, timer: null };
      const parts = [];
      recorder.ondataavailable = (event) => event.data.size && parts.push(event.data);
      recorder.onstop = () => session.keep && done.current(new Blob(parts, { type: recorder.mimeType }));
      const [track] = stream.getAudioTracks();
      if (track) track.onended = () => end(true); // the microphone was unplugged
      recorder.start(1000);
      const began = Date.now();
      session.timer = window.setInterval(() => {
        const passed = Math.floor((Date.now() - began) / 1000);
        if (passed >= MAX_RECORDING_S) end(true);
        else setSeconds(passed);
      }, 250);
      current.current = session;
      setSeconds(0);
    } catch (err) {
      release(stream);
      throw err;
    }
  }, [end]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      end(false);
    };
  }, [end]);

  return { seconds, start, stop: useCallback(() => end(true), [end]), cancel: useCallback(() => end(false), [end]) };
}
