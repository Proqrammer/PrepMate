import { useCallback, useEffect, useRef, useState } from 'react';
import { Glider } from '@/components/Glider/Glider';
import { useViewSwap } from '@/hooks/useViewSwap';
import { cx } from '@/utils/cx';
import { prefersReducedMotion } from '@/utils/motion';
import { directionOf } from '@/utils/swapView';
import styles from './Tabs.module.scss';

const tabId = (prefix, id) => `${prefix}-tab-${id}`;
const panelId = (prefix, id) => `${prefix}-panel-${id}`;

/**
 * WAI-ARIA tablist with roving tabindex and automatic activation.
 * On narrow screens the bar scrolls horizontally (touch, trackpad, keyboard); the active tab is
 * moved to the middle and edge fades show only when there is more to scroll in that direction.
 * variant 'pills': rounded buttons; from md up they wrap to a second line, so all of them are visible
 * (with `wrap` also on phones: for a few short tabs).
 * The pill of the open tab slides to the next one, and the TabPanel with the same idPrefix moves in the same direction.
 * tabs: [{ id, label, icon?, count? }]
 */
export function Tabs({ tabs, activeId, onChange, idPrefix, label, className, variant = 'bar', wrap = false }) {
  const refs = useRef({});
  const scrollerRef = useRef(null);
  const firstScroll = useRef(true);
  const [edges, setEdges] = useState({ start: false, end: false });
  const swap = useViewSwap(idPrefix, activeId);

  const updateEdges = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const max = scroller.scrollWidth - scroller.clientWidth;
    const start = scroller.scrollLeft > 1;
    const end = max - scroller.scrollLeft > 1;
    setEdges((current) => (current.start === start && current.end === end ? current : { start, end }));
  }, []);

  // Track scroll position and size changes (ResizeObserver also fires once on observe).
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;
    scroller.addEventListener('scroll', updateEdges, { passive: true });
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateEdges);
      observer.observe(scroller);
      if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    }
    return () => {
      scroller.removeEventListener('scroll', updateEdges);
      observer?.disconnect();
    };
  }, [updateEdges]);

  // Bring the active tab to the middle of the scroller (without scrolling the page).
  useEffect(() => {
    const scroller = scrollerRef.current;
    const tab = refs.current[activeId];
    if (!scroller || !tab) return;
    const instant = firstScroll.current || prefersReducedMotion();
    firstScroll.current = false;
    const target = tab.offsetLeft + tab.offsetWidth / 2 - scroller.clientWidth / 2;
    const max = scroller.scrollWidth - scroller.clientWidth;
    scroller.scrollTo({ left: Math.min(Math.max(target, 0), max), behavior: instant ? 'auto' : 'smooth' });
  }, [activeId]);

  const open = (id) => {
    if (id === activeId) return;
    swap(() => onChange(id), directionOf(tabs.map((tab) => tab.id), activeId, id));
  };

  const focusTab = (index) => {
    const tab = tabs[(index + tabs.length) % tabs.length];
    refs.current[tab.id]?.focus({ preventScroll: true });
    open(tab.id);
  };

  const handleKeyDown = (event, index) => {
    const keys = {
      ArrowRight: () => focusTab(index + 1),
      ArrowLeft: () => focusTab(index - 1),
      Home: () => focusTab(0),
      End: () => focusTab(tabs.length - 1),
    };
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  return (
    <div className={cx(styles.bar, variant === 'pills' && styles.pills, wrap && styles.wrap, className)}>
      <div className={styles.scroller} ref={scrollerRef}>
        <div role="tablist" aria-label={label} className={styles.list}>
          <Glider on="[aria-selected='true']" watch={activeId} />
          {tabs.map((tab, index) => {
            const selected = tab.id === activeId;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                ref={(node) => {
                  refs.current[tab.id] = node;
                }}
                type="button"
                role="tab"
                id={tabId(idPrefix, tab.id)}
                aria-selected={selected}
                aria-controls={selected ? panelId(idPrefix, tab.id) : undefined}
                tabIndex={selected ? 0 : -1}
                className={cx(styles.tab, selected && styles.selected)}
                onClick={() => open(tab.id)}
                onKeyDown={(event) => handleKeyDown(event, index)}
              >
                {Icon && <Icon className={styles.icon} aria-hidden="true" />}
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && <span className={styles.count}>{tab.count}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <span className={cx(styles.fade, styles.fadeStart, edges.start && styles.fadeVisible)} aria-hidden="true" />
      <span className={cx(styles.fade, styles.fadeEnd, edges.end && styles.fadeVisible)} aria-hidden="true" />
    </div>
  );
}

export function TabPanel({ idPrefix, id, children, className }) {
  return (
    <div role="tabpanel" id={panelId(idPrefix, id)} aria-labelledby={tabId(idPrefix, id)} tabIndex={0} data-swap-area={idPrefix} className={cx(styles.panel, className)}>
      {children}
    </div>
  );
}
