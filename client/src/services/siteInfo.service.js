import api from './api';

let cached = null;

/** R3-B: public facts about this installation (operator, data location, engine, mail delivery). Cached per page load. */
export function getSiteInfo() {
  if (!cached) {
    cached = api
      .get('/site-info')
      .then(({ data }) => data.site)
      .catch((error) => {
        cached = null;
        throw error;
      });
  }
  return cached;
}
