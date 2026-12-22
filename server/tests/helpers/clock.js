/**
 * Moves the process clock: `startClockAt(iso)` makes "now" that instant and lets time run on normally.
 * API tests that count "today's" work call it with noonToday() so they never cross UTC midnight; the
 * behaviour around midnight itself is tested with injected clocks in dayBoundaries.test.js.
 */
export function startClockAt(when) {
  const Base = globalThis.Date;
  const offset = new Base(when).getTime() - Base.now();
  const now = () => Base.now() + offset;
  // A Proxy (not a subclass): `instanceof Date` keeps working for dates created anywhere.
  globalThis.Date = new Proxy(Base, {
    construct: (Target, args) => Reflect.construct(Target, args.length ? args : [now()]),
    apply: () => new Base(now()).toString(),
    get: (Target, key) => (key === 'now' ? now : Reflect.get(Target, key)),
  });
  return () => {
    globalThis.Date = Base;
  };
}

export const noonToday = () => `${new Date().toISOString().slice(0, 10)}T12:00:00.000Z`;
