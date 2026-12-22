import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const RETRY_MS = 100;
const MAX_TRIES = 30; // pages and their data load lazily

/** New page: start at the top. Link with a #hash: go to that element once it is on the page. */
export function ScrollManager() {
  const { pathname, hash, key } = useLocation();
  const type = useNavigationType();
  const previousPath = useRef(pathname);

  useEffect(() => {
    const changed = previousPath.current !== pathname;
    previousPath.current = pathname;
    if (!hash) {
      // Back/forward keeps the position the browser restores.
      if (changed && type !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' });
      return undefined;
    }
    let tries = 0;
    const find = () => {
      const target = document.getElementById(hash.slice(1));
      tries += 1;
      if (target) target.scrollIntoView({ block: 'start' });
      if (target || tries >= MAX_TRIES) clearInterval(timer);
    };
    const timer = setInterval(find, RETRY_MS);
    return () => clearInterval(timer);
  }, [pathname, hash, key, type]);

  return null;
}
