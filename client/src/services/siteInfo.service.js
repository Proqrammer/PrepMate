import api from './api';

let cached = null;
let latest = null;

/** R3-B: public facts about this installation (operator, data location, engine, mail delivery). Cached per page load. */
export function getSiteInfo() {
  if (!cached) {
    cached = api
      .get('/site-info')
      .then(({ data }) => (latest = data.site))
      .catch((error) => {
        cached = null;
        throw error;
      });
  }
  return cached;
}

/** The facts when they are already here, otherwise null. */
export const knownSiteInfo = () => latest;

/** Before a legal page opens: so that it never shows the example contact for a moment. A slow or missing answer does not hold it up. */
export const preloadSiteInfo = () => Promise.race([getSiteInfo().catch(() => null), new Promise((resolve) => setTimeout(resolve, 1500))]);
