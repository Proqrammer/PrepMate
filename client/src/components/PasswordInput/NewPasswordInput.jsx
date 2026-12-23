import { useEffect, useId, useState } from 'react';
import { Check, X } from 'lucide-react';
import { PasswordInput } from './PasswordInput';
import { useT } from '@/i18n';
import { checkPassword } from '@/utils/validators';
import styles from './NewPasswordInput.module.scss';

const REFUSED_MS = 1600;

/**
 * Field for a new password with its rules below: each gets a tick as soon as the password keeps it. Once the field is left, or the
 * form was sent, the missing ones are marked. A space cannot be typed; its rule says why. (A pasted one stays, marked: nobody
 * should get another password than the one they copied.)
 */
export function NewPasswordInput({ value, error, ...rest }) {
  const t = useT();
  const id = useId();
  const [left, setLeft] = useState(false);
  const [refused, setRefused] = useState(0);
  const rules = checkPassword(value);
  const wrong = value !== '' && Boolean(left || error) && rules.some(([, kept]) => !kept);

  useEffect(() => {
    if (!refused) return undefined;
    const timer = setTimeout(() => setRefused(0), REFUSED_MS);
    return () => clearTimeout(timer);
  }, [refused]);

  const stateOf = (rule, kept) => {
    if (rule === 'spaces' && refused) return 'wrong';
    if (kept) return 'kept';
    return wrong ? 'wrong' : 'open';
  };

  return (
    // The button that shows the password belongs to the field: going there is not leaving.
    <div onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setLeft(true)}>
      <PasswordInput
        name="password"
        autoComplete="new-password"
        value={value}
        error={wrong ? '' : error}
        invalid={wrong || Boolean(error)}
        aria-describedby={id}
        onBeforeInput={(event) => {
          if (!/^\s+$/.test(event.data ?? '')) return;
          event.preventDefault();
          setRefused((count) => count + 1);
        }}
        {...rest}
      />
      <ul id={id} className={styles.rules} role="list" aria-live="polite">
        {rules.map(([rule, kept]) => {
          const state = stateOf(rule, kept);
          return (
            <li key={rule === 'spaces' ? `spaces-${refused}` : rule} data-state={state} aria-atomic="true">
              <span className={styles.sign} aria-hidden="true">
                {state === 'wrong' ? <X /> : <Check />}
              </span>
              <span>
                {t(`validation.password.${rule}`)}
                <span className="visually-hidden">: {t(state === 'kept' ? 'validation.password.kept' : 'validation.password.open')}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
