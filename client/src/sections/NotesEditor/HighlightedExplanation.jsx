import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Highlighter, Trash2, X } from 'lucide-react';
import { Markdown } from '@/components/Markdown/Markdown';
import { Button } from '@/components/Button/Button';
import { createAnchor, rangeToOffsets, rehypeHighlights } from '@/utils/textQuote';
import { cx } from '@/utils/cx';
import { t, useT } from '@/i18n';
import styles from './HighlightedExplanation.module.scss';

const HIGHLIGHT_COLORS = [
  { id: 'yellow', get label() { return t('highlights.colors.yellow'); } },
  { id: 'green', get label() { return t('highlights.colors.green'); } },
  { id: 'blue', get label() { return t('highlights.colors.blue'); } },
  { id: 'pink', get label() { return t('highlights.colors.pink'); } },
];

function ColorButtons({ onPick, current, labelKey, disabled }) {
  const t = useT();
  return HIGHLIGHT_COLORS.map((color) => (
    <button
      key={color.id}
      type="button"
      className={cx(styles.swatch, styles[`swatch-${color.id}`], current === color.id && styles.swatchCurrent)}
      aria-label={t(labelKey, { color: color.label })}
      aria-pressed={current ? current === color.id : undefined}
      aria-disabled={disabled || undefined} // not `disabled`: the button keeps the focus and the text selection
      // Keep the text selection while clicking.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => !disabled && onPick(color.id)}
    />
  ));
}

// A tap on the toolbar can clear the selection on a phone before the click arrives.
const TAP_MS = 700;

const clip = (text, max = 90) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * The topic explanation with the student's highlights. Select text → a small toolbar offers
 * colours; click a highlight → change its colour or remove it. "Your highlights" lists them all
 * (keyboard-accessible, and shows highlights whose text is no longer in the explanation).
 */
export function HighlightedExplanation({ markdown, highlights = [], extraPlugins, onAdd, onRecolor, onRemove }) {
  const t = useT();
  const wrapRef = useRef(null);
  const contentRef = useRef(null);
  const pressedAt = useRef(0); // last press on the toolbar of the selection
  const [selection, setSelection] = useState(null); // { anchor, top, left }
  const [active, setActive] = useState(null); // { id, top, left }
  const [foundIds, setFoundIds] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  const plugins = useMemo(
    () => [...(extraPlugins ?? []), [rehypeHighlights, { highlights: highlights.map((h) => ({ id: h.id, exact: h.exact, prefix: h.prefix, suffix: h.suffix, color: h.color })) }]],
    [highlights, extraPlugins],
  );

  // Which highlights could be placed (marks in the DOM after rendering).
  useLayoutEffect(() => {
    const ids = new Set([...(contentRef.current?.querySelectorAll('mark[data-highlight-id]') ?? [])].map((m) => m.dataset.highlightId));
    setFoundIds((previous) => (previous.size === ids.size && [...ids].every((id) => previous.has(id)) ? previous : ids));
  }, [plugins, markdown]);

  const positionOf = useCallback((rect) => {
    const box = wrapRef.current.getBoundingClientRect();
    return { top: rect.top - box.top, left: Math.min(Math.max(rect.left - box.left + rect.width / 2, 90), box.width - 90) };
  }, []);

  const readSelection = useCallback(() => {
    const root = contentRef.current;
    const sel = window.getSelection();
    if (!root || !sel || sel.isCollapsed || !sel.rangeCount) {
      if (Date.now() - pressedAt.current < TAP_MS) return;
      setSelection(null);
      return;
    }
    const range = sel.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) {
      setSelection(null);
      return;
    }
    const offsets = rangeToOffsets(root, range);
    const anchor = offsets && createAnchor(root.textContent, offsets.start, offsets.end);
    if (!anchor) {
      setSelection(null);
      return;
    }
    setActive(null);
    setSelection({ anchor, ...positionOf(range.getBoundingClientRect()) });
  }, [positionOf]);

  useEffect(() => {
    let timer = null;
    const onChange = () => {
      clearTimeout(timer);
      timer = setTimeout(readSelection, 120);
    };
    document.addEventListener('selectionchange', onChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', onChange);
    };
  }, [readSelection]);

  useEffect(() => {
    if (!selection && !active) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setSelection(null);
        setActive(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selection, active]);

  const handleClick = (event) => {
    const mark = event.target.closest?.('mark[data-highlight-id]');
    if (!mark || !window.getSelection()?.isCollapsed) return;
    setSelection(null);
    setActive({ id: mark.dataset.highlightId, ...positionOf(mark.getBoundingClientRect()) });
  };

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const add = (color) =>
    run(async () => {
      const ok = await onAdd(selection.anchor, color);
      if (ok !== false) {
        window.getSelection()?.removeAllRanges();
        setSelection(null);
      }
    });

  const activeHighlight = active && highlights.find((h) => h.id === active.id);
  const missing = highlights.filter((h) => !foundIds.has(h.id));

  return (
    <div className={styles.wrap} ref={wrapRef}>
      {/* Clicking a highlight opens its options; the list below offers the same for keyboard users. */}
      <div ref={contentRef} className={styles.content} onClick={handleClick}>
        <Markdown size="lg" rehypePlugins={plugins}>
          {markdown}
        </Markdown>
      </div>

      {selection && (
        <div className={styles.toolbar} role="toolbar" aria-label={t('highlights.toolbar')} style={{ top: selection.top, left: selection.left }} onPointerDown={() => { pressedAt.current = Date.now(); }}>
          <Highlighter className={styles.toolbarIcon} aria-hidden="true" />
          <ColorButtons onPick={add} labelKey="highlights.highlightIn" disabled={busy} />
          <button type="button" className={styles.close} aria-label={t('common.close')} onMouseDown={(e) => e.preventDefault()} onClick={() => setSelection(null)} disabled={busy}>
            <X aria-hidden="true" />
          </button>
        </div>
      )}

      {activeHighlight && (
        <div className={styles.toolbar} role="toolbar" aria-label={t('highlights.options')} style={{ top: active.top, left: active.left }}>
          <ColorButtons current={activeHighlight.color} onPick={(color) => run(() => onRecolor(activeHighlight.id, color))} labelKey="highlights.changeTo" disabled={busy} />
          <button
            type="button"
            className={styles.close}
            aria-label={t('highlights.remove')}
            onClick={() => run(async () => {
              await onRemove(activeHighlight.id);
              setActive(null);
            })}
            disabled={busy}
          >
            <Trash2 aria-hidden="true" />
          </button>
          <button type="button" className={styles.close} aria-label={t('common.close')} onClick={() => setActive(null)}>
            <X aria-hidden="true" />
          </button>
        </div>
      )}

      {highlights.length > 0 && (
        <details className={styles.list}>
          <summary>
            <Highlighter aria-hidden="true" /> {t('highlights.yours', { count: highlights.length })}
            {missing.length > 0 && <span className={styles.missingCount}> · {t('highlights.missingCount', { count: missing.length })}</span>}
          </summary>
          <ul role="list">
            {highlights.map((h) => (
              <li key={h.id} className={styles.listItem}>
                <span className={cx(styles.dot, styles[`swatch-${h.color}`])} aria-hidden="true" />
                <span className={cx(styles.quote, !foundIds.has(h.id) && styles.quoteMissing)}>
                  “{clip(h.exact)}”{!foundIds.has(h.id) && <em> {t('highlights.missing')}</em>}
                </span>
                <Button variant="ghost" size="sm" iconOnly icon={Trash2} onClick={() => run(() => onRemove(h.id))} disabled={busy}>
                  {t('highlights.removeOne', { text: clip(h.exact, 40) })}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
