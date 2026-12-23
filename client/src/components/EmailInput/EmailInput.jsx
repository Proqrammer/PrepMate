import { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Input } from '@/components/Input/Input';
import { Trans } from '@/i18n';
import { cx } from '@/utils/cx';
import { suggestEmail, validateEmail } from '@/utils/validators';
import styles from './EmailInput.module.scss';

/**
 * Email field that checks the address while it is written: a tick when it is right; once the field is left, what is wrong with it,
 * or the address that was probably meant. `error`: what the page or the server has to say about it.
 */
export function EmailInput({ value, error, hint, onChange, onBlur, ...rest }) {
  const field = useRef(null);
  const [left, setLeft] = useState(false);
  const problem = validateEmail(value);
  const meant = problem ? null : suggestEmail(value);
  const shownError = error || (left && value.trim() ? problem : '');

  const take = () => {
    onChange({ target: { value: meant } });
    field.current.focus(); // the button goes away
  };
  const suggestion = left && meant && (
    <Trans
      k="validation.emailTypo"
      values={{ email: meant }}
      components={{ fix: <button type="button" className={styles.fix} onClick={take} /> }}
    />
  );

  return (
    <Input
      ref={field}
      type="email"
      name="email"
      autoComplete="email"
      inputMode="email"
      value={value}
      error={shownError}
      hint={shownError ? undefined : suggestion || hint}
      onChange={onChange}
      // No address has a space.
      onBeforeInput={(event) => /^\s+$/.test(event.data ?? '') && event.preventDefault()}
      onBlur={(event) => {
        setLeft(true);
        onBlur?.(event);
      }}
      endAdornment={<Check className={cx(styles.tick, !problem && !meant && !error && styles.right)} aria-hidden="true" />}
      {...rest}
    />
  );
}
