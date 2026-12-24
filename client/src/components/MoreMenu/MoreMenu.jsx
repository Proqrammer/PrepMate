import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Ellipsis } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './MoreMenu.module.scss';

const GAP = 6;
const EDGE = 12;

/**
 * The "⋯" button with the actions that are needed now and then. It lies in the top layer (popover), so no card cuts it off;
 * the browser closes it with Escape and a click outside.
 * items: [{ label, icon, to | onSelect, danger?, apart? }]; empty entries are left out.
 */
export function MoreMenu({ items, label, className }) {
  const t = useT();
  const id = useId();
  const button = useRef(null);
  const menu = useRef(null);
  const name = label ?? t('common.moreActions');

  useEffect(() => {
    const node = menu.current;
    const close = () => node.hidePopover();
    const place = (event) => {
      if (event.newState !== 'open') return;
      const box = button.current.getBoundingClientRect();
      const above = window.innerHeight - box.bottom < 280 && box.top > window.innerHeight - box.bottom;
      node.style.right = `${Math.max(EDGE, document.documentElement.clientWidth - box.right)}px`;
      node.style.top = above ? 'auto' : `${box.bottom + GAP}px`;
      node.style.bottom = above ? `${window.innerHeight - box.top + GAP}px` : 'auto';
    };
    const toggled = (event) => {
      const open = event.newState === 'open';
      button.current?.setAttribute('aria-expanded', String(open));
      window[open ? 'addEventListener' : 'removeEventListener']('scroll', close, { passive: true });
      window[open ? 'addEventListener' : 'removeEventListener']('resize', close);
      if (open) node.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
    };
    node.addEventListener('beforetoggle', place);
    node.addEventListener('toggle', toggled);
    return () => {
      node.removeEventListener('beforetoggle', place);
      node.removeEventListener('toggle', toggled);
      window.removeEventListener('scroll', close);
      window.removeEventListener('resize', close);
    };
  }, []);

  const move = (event) => {
    const entries = [...menu.current.querySelectorAll('[role="menuitem"]')];
    const at = entries.indexOf(document.activeElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: entries.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    entries[(next + entries.length) % entries.length].focus();
  };

  const choose = (item) => () => {
    menu.current.hidePopover();
    item.onSelect?.();
  };

  return (
    <>
      <button ref={button} type="button" className={cx(styles.button, className)} popovertarget={id} aria-haspopup="menu" aria-expanded="false" aria-label={name} data-tip={name}>
        <Ellipsis aria-hidden="true" />
      </button>
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={name} className={styles.menu} onKeyDown={move}>
        {items.filter(Boolean).map((item) => {
          const Icon = item.icon;
          const props = {
            role: 'menuitem',
            tabIndex: -1,
            className: cx(styles.item, item.danger && styles.danger, item.apart && styles.apart),
            onClick: choose(item),
          };
          const content = (
            <>
              <Icon aria-hidden="true" />
              {item.label}
            </>
          );
          return item.to ? (
            <Link key={item.label} to={item.to} {...props}>
              {content}
            </Link>
          ) : (
            <button key={item.label} type="button" {...props}>
              {content}
            </button>
          );
        })}
      </div>
    </>
  );
}
