import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ReadAloudContext } from './ReadAloudContext';
import { useAuth } from '@/hooks/useAuth';
import { usePreferences } from '@/hooks/usePreferences';
import { IDLE_STATE, SpeechController } from '@/readAloud/controller';
import { SpeechEngine, SpeechItem } from '@/readAloud/engine';
import { naturalVoices, pickVoice } from '@/readAloud/voices';
import { timeWords } from '@/readAloud/timing';
import { listNaturalVoices, makeSpeech, warmVoices } from '@/services/speech.service';
import { isOffline, onNetworkChange } from '@/pwa/networkStatus';

const hasSpeech = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

const hasAudio = () => typeof window !== 'undefined' && typeof window.Audio === 'function';

const createController = () => {
  const speech = hasSpeech();
  const engine = new SpeechEngine({
    synth: speech ? window.speechSynthesis : null,
    Utterance: speech ? window.SpeechSynthesisUtterance : null,
    audio: new Audio(),
    load: makeSpeech,
    timeWords,
    warm: (voiceIds) => warmVoices(voiceIds).catch(() => {}),
    createUrl: (blob) => URL.createObjectURL(blob),
    revokeUrl: (url) => URL.revokeObjectURL(url),
  });
  return new SpeechController({ synth: engine, Utterance: SpeechItem });
};

const voiceKey = (lang) => `voice${lang[0].toUpperCase()}${lang.slice(1)}`;
const NO_VOICES_AFTER_MS = 2500;

const readVoices = () => {
  try {
    return hasSpeech() ? window.speechSynthesis.getVoices() : [];
  } catch {
    return [];
  }
};

/**
 * R3-B: read-aloud for the whole app: natural voices from the PrepMate server (free, see readAloud/engine.js)
 * and the browser's own speech (Web Speech API; local voices work offline). One SpeechController; reading stops on navigation and when the page is left.
 * Settings (rate, voice per language, auto-read in flashcard review) are user preferences.
 */
export function ReadAloudProvider({ children }) {
  const supported = hasAudio();
  const { user } = useAuth();
  const userId = user?.id;
  const { preferences, updatePreferences } = usePreferences();
  const settings = preferences.readAloud;
  const [state, setState] = useState(IDLE_STATE);
  const [browserVoices, setVoices] = useState(readVoices);
  const [serverVoices, setServerVoices] = useState([]);
  const [offline, setOffline] = useState(isOffline);
  useEffect(() => onNetworkChange(setOffline), []);
  const voices = useMemo(() => [...naturalVoices(serverVoices), ...browserVoices], [serverVoices, browserVoices]);
  const [waited, setWaited] = useState(false);
  const [controller] = useState(() => (supported ? createController() : null));

  // The natural voices belong to signed-in pages; without them the browser's voices read.
  // A list that could not be loaded without a network is asked for again when the network is back.
  const voicesWanted = supported && Boolean(userId) && !offline && !serverVoices.length;
  useEffect(() => () => setServerVoices([]), [userId]);
  useEffect(() => {
    if (!voicesWanted) return undefined;
    const abort = new AbortController();
    listNaturalVoices({ signal: abort.signal }).then(setServerVoices, () => {});
    return () => abort.abort();
  }, [voicesWanted, userId]);

  useEffect(() => {
    if (!controller) return undefined;
    const unsubscribe = controller.subscribe(setState);
    return () => {
      unsubscribe();
      controller.stop();
    };
  }, [controller]);

  // Voices load asynchronously (Chrome fires `voiceschanged`); some systems have none at all.
  useEffect(() => {
    if (!supported) return undefined;
    const synth = hasSpeech() ? window.speechSynthesis : null;
    const load = () => setVoices(readVoices());
    synth?.addEventListener?.('voiceschanged', load);
    const timer = window.setTimeout(() => {
      load();
      setWaited(true);
    }, NO_VOICES_AFTER_MS);
    return () => {
      synth?.removeEventListener?.('voiceschanged', load);
      window.clearTimeout(timer);
    };
  }, [supported]);

  const voicesStatus = !supported ? 'unsupported' : voices.length ? 'ready' : waited ? 'none' : 'loading';

  useEffect(() => {
    controller?.configure({
      voices,
      rate: settings.rate,
      voiceFor: (lang) => settings[voiceKey(lang)] || '',
      online: !offline,
    });
  }, [controller, voices, settings, offline]);

  // Stop on navigation (another page or tab of a page) and when the page is left or reloaded
  // (Chrome otherwise keeps talking after a reload).
  const { pathname, search } = useLocation();
  useEffect(() => {
    controller?.stop();
  }, [controller, pathname, search]);
  useEffect(() => {
    if (!controller) return undefined;
    const leave = () => controller.stop();
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [controller]);

  const save = useCallback((changes) => updatePreferences({ readAloud: changes }).catch(() => {}), [updatePreferences]);

  const setRate = useCallback(
    (rate) => {
      controller?.setRate(rate);
      save({ rate });
    },
    [controller, save],
  );
  const setVoice = useCallback(
    (lang, voiceURI) => {
      controller?.configure({ voiceFor: (l) => (l === lang ? voiceURI : settings[voiceKey(l)] || '') });
      controller?.refreshVoice();
      save({ [voiceKey(lang)]: voiceURI });
    },
    [controller, save, settings],
  );
  const setAutoReadCards = useCallback((on) => save({ autoReadCards: on }), [save]);
  const pickFor = useCallback(
    (lang) => pickVoice(voices, lang, { preferredURI: settings[voiceKey(lang)] || '', online: !offline }),
    [voices, settings, offline],
  );

  const value = useMemo(
    () => ({
      supported,
      voicesStatus,
      voices,
      state,
      settings,
      controller,
      start: (doc, index) => controller?.play(doc, index),
      pause: () => controller?.pause(),
      resume: () => controller?.resume(),
      stop: () => controller?.stop(),
      next: () => controller?.next(),
      prev: () => controller?.prev(),
      nextSection: () => controller?.nextSection(),
      setRate,
      setVoice,
      setAutoReadCards,
      pickFor,
    }),
    [supported, voicesStatus, voices, state, settings, controller, setRate, setVoice, setAutoReadCards, pickFor],
  );

  return <ReadAloudContext.Provider value={value}>{children}</ReadAloudContext.Provider>;
}
