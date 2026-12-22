import { forwardRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from '@/components/Input/Input';
import { useT } from '@/i18n';
import styles from './PasswordInput.module.scss';

/** Password field with a show/hide toggle. */
export const PasswordInput = forwardRef(function PasswordInput(props, ref) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <Input
      ref={ref}
      {...props}
      type={visible ? 'text' : 'password'}
      endAdornment={
        <button
          type="button"
          className={styles.toggle}
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? t('common.hidePassword') : t('common.showPassword')}
          aria-pressed={visible}
        >
          <Icon aria-hidden="true" />
        </button>
      }
    />
  );
});
