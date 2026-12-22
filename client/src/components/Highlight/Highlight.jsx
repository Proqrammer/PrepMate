import styles from './Highlight.module.scss';

/**
 * Text with highlighted character ranges (`[[start, end], …]`, from the search API).
 * Renders plain text nodes only, never HTML.
 */
export function Highlight({ text = '', ranges = [] }) {
  if (!ranges.length) return text;
  const pieces = [];
  let cursor = 0;
  ranges
    .filter(([start, end]) => end > start && start >= 0 && end <= text.length)
    .sort((a, b) => a[0] - b[0])
    .forEach(([start, end]) => {
      if (start < cursor) return;
      if (start > cursor) pieces.push(text.slice(cursor, start));
      pieces.push(
        <mark key={start} className={styles.mark}>
          {text.slice(start, end)}
        </mark>,
      );
      cursor = end;
    });
  if (cursor < text.length) pieces.push(text.slice(cursor));
  return <>{pieces}</>;
}
