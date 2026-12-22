import { useEffect, useMemo, useRef } from 'react';
import { useReadAloud } from '@/hooks/useReadAloud';
import { buildQueue } from '@/readAloud/segments';
import { SENTENCE_HIGHLIGHT, clearHighlights, highlightSupported, highlightText } from '@/readAloud/highlight';

/**
 * R3-B: one readable "document" (a topic, the glossary, a card side, a model answer).
 * `segments` = [{ id, label, text }] (plain text, see readAloud/segments.js). Reading stops when the
 * document changes or its component unmounts. With `containerRef`, the sentence being read is
 * highlighted in that element.
 */
export function useReadAloudDoc({ id, segments, containerRef, lang: forcedLang }) {
  const player = useReadAloud();
  const { lang, queue } = useMemo(() => buildQueue(segments, { lang: forcedLang }), [segments, forcedLang]);
  const doc = useMemo(() => ({ id, queue }), [id, queue]);
  const { state, controller } = player;
  const active = state.docId === id && state.status !== 'idle';
  const cursor = useRef({ value: 0 });

  // Stop when this document goes away or becomes another one (e.g. the next topic or card).
  useEffect(
    () => () => {
      if (controller?.isActive(id)) controller.stop();
    },
    [controller, id],
  );

  const item = active ? state.item : null;
  const { charIndex, charLength } = state;
  useEffect(() => {
    if (!containerRef || !item) return undefined;
    const range = highlightText(containerRef.current, item.text, { word: { charIndex, charLength }, cursor: cursor.current });
    return () => {
      if (!range) return;
      clearHighlights();
    };
  }, [containerRef, item, charIndex, charLength]);

  // Keep the sentence in view (only when it changes, not on every word).
  useEffect(() => {
    if (!containerRef || !item) return;
    const highlight = highlightSupported() ? CSS.highlights.get(SENTENCE_HIGHLIGHT) : null;
    const range = highlight ? [...highlight][0] : null;
    const rect = range?.getBoundingClientRect();
    if (rect && (rect.top < 80 || rect.bottom > window.innerHeight - 24)) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollBy({ top: rect.top - window.innerHeight / 3, behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [containerRef, item]);

  useEffect(() => {
    if (!active) cursor.current.value = 0;
  }, [active]);

  return {
    ...player,
    doc,
    lang,
    queue,
    active,
    start: (index = 0) => player.start(doc, index),
    toggle: () => {
      if (!active) player.start(doc, 0);
      else if (state.status === 'playing') player.pause();
      else player.resume();
    },
  };
}
