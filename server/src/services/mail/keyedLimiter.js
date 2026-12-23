/**
 * R3-B: small in-memory sliding-window limiter keyed by anything (email address, user id). Used where
 * express-rate-limit's per-IP view is not enough: "3 reset emails per address per hour". One API
 * instance (see README), like the other in-memory limits.
 */
export function createKeyedLimiter({ windowMs, limit, maxKeys = 50_000 }) {
  const hits = new Map();
  let lastPruneAt = 0;

  const prune = (now) => {
    lastPruneAt = now;
    for (const [key, times] of hits) {
      const fresh = times.filter((t) => now - t < windowMs);
      if (fresh.length) hits.set(key, fresh);
      else hits.delete(key);
    }
  };

  return {
    /** Records a hit; { allowed, remaining, retryAfterMs }. A refused hit is not recorded. */
    hit(key, now = Date.now()) {
      const times = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (times.length >= limit) {
        hits.delete(key);
        hits.set(key, times);
        return { allowed: false, remaining: 0, retryAfterMs: windowMs - (now - times[0]) };
      }
      if (!hits.has(key) && hits.size >= maxKeys) {
        if (now - lastPruneAt >= windowMs / 2) prune(now);
        while (hits.size >= maxKeys) {
          const oldest = hits.keys().next().value;
          if (oldest === undefined) break;
          hits.delete(oldest);
        }
      }
      times.push(now);
      hits.delete(key);
      hits.set(key, times);
      return { allowed: true, remaining: limit - times.length, retryAfterMs: 0 };
    },
    reset(key) {
      if (key === undefined) hits.clear();
      else hits.delete(key);
    },
  };
}
