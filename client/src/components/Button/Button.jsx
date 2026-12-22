import { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { cx } from '@/utils/cx';
import styles from './Button.module.scss';

/**
 * Button that renders a <button>, a router <Link> (`to`) or an <a> (`href`).
 * variant: primary | secondary | ghost | danger | accent | onDark ; size: sm | md | lg
 */
export const Button = forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled = false,
    fullWidth = false,
    icon: Icon,
    iconRight: IconRight,
    iconOnly = false,
    to,
    href,
    type = 'button',
    className,
    children,
    ...rest
  },
  ref,
) {
  const classes = cx(
    styles.button,
    styles[variant],
    styles[size],
    fullWidth && styles.fullWidth,
    iconOnly && styles.iconOnly,
    loading && styles.loading,
    className,
  );

  const content = (
    <>
      {loading ? (
        <LoaderCircle className={styles.spinner} aria-hidden="true" />
      ) : (
        Icon && <Icon className={styles.icon} aria-hidden="true" />
      )}
      {children && <span className={iconOnly ? 'visually-hidden' : styles.label}>{children}</span>}
      {IconRight && !loading && <IconRight className={styles.icon} aria-hidden="true" />}
    </>
  );

  if (to && !disabled) {
    return (
      <Link ref={ref} to={to} className={classes} {...rest}>
        {content}
      </Link>
    );
  }

  if (href && !disabled) {
    return (
      <a ref={ref} href={href} className={classes} {...rest}>
        {content}
      </a>
    );
  }

  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {content}
    </button>
  );
});
