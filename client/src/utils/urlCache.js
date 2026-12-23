/**
 * Object URLs of pictures, each loaded once. A URL holds its picture in memory until it is revoked, so only the
 * `max` last used ones are kept; a picture that is on screen (between `take` and `release`) is never dropped.
 */
export function createUrlCache({ load, createUrl, revokeUrl, max }) {
  const entries = new Map(); // key → { promise, users }, the least recently used one first

  const drop = (key, entry) => {
    entries.delete(key);
    entry.promise.then(revokeUrl, () => {});
  };

  const trim = () => {
    for (const [key, entry] of entries) {
      if (entries.size <= max) return;
      if (!entry.users) drop(key, entry);
    }
  };

  return {
    /** Promise of the URL. Every `take` needs one `release`. */
    take(key, ...args) {
      let entry = entries.get(key);
      if (entry) entries.delete(key);
      else {
        entry = { users: 0, promise: load(...args).then(createUrl) };
        const made = entry;
        made.promise.catch(() => entries.get(key) === made && entries.delete(key)); // the next one tries again
      }
      entry.users += 1;
      entries.set(key, entry);
      trim();
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        entry.users -= 1;
        trim();
      };
      return { url: entry.promise, release };
    },
    clear() {
      for (const [key, entry] of entries) drop(key, entry);
    },
    get size() {
      return entries.size;
    },
  };
}
