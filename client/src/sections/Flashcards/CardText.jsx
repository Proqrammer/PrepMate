import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './ReviewSession.module.scss';

const OPTION = /^([A-H])\)\s+(.*)$/;

/**
 * Card text with line breaks kept. A final block of lettered lines ("A) …" / "B) …") — the options
 * of a multiple-choice card — is shown as a list.
 */
export function CardText({ text, className, optionsClassName }) {
  const t = useT();
  const blocks = String(text ?? '').split(/\n{2,}/);
  const lastLines = blocks.length > 1 ? blocks[blocks.length - 1].split('\n') : [];
  const isOptions = lastLines.length >= 2 && lastLines.every((line) => OPTION.test(line));
  if (!isOptions) return <p className={className}>{text}</p>;
  return (
    <>
      <p className={className}>{blocks.slice(0, -1).join('\n\n')}</p>
      <ol className={cx(styles.options, optionsClassName)} aria-label={t('flashcards.answerOptions')}>
        {lastLines.map((line) => {
          const [, letter, option] = OPTION.exec(line);
          return (
            <li key={line}>
              <span className={styles.optionLetter} aria-hidden="true">
                {letter}
              </span>
              <span>
                <span className="visually-hidden">{letter}) </span>
                {option}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}
