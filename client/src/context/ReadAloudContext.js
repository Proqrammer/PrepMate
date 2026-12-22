import { createContext } from 'react';

/**
 * R3-B read-aloud. Value: { supported, voicesStatus ('loading'|'ready'|'none'|'unsupported'), voices, state,
 * settings, controller, start(doc), pause(), resume(), stop(), next(), prev(), nextSection(), setRate(rate),
 * setVoice(lang, voiceURI), setAutoReadCards(on), pickFor(lang) }. See context/ReadAloudProvider.jsx.
 */
export const ReadAloudContext = createContext(null);
