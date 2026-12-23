/**
 * Azerbaijani dates, numbers, lists and relative times. Chrome and Edge ship only a stub of the Azerbaijani
 * locale: they report it as supported but print "2026 M12 22, Tue" and join lists with a Turkish "ve".
 * Each factory mirrors the part of the Intl API the app uses: `create(options).format(…)`.
 */
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const MONTHS_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];
const DAYS = {
  long: ['bazar', 'bazar ertəsi', 'çərşənbə axşamı', 'çərşənbə', 'cümə axşamı', 'cümə', 'şənbə'],
  short: ['B.', 'B.e.', 'Ç.a.', 'Ç.', 'C.a.', 'C.', 'Ş.'],
  narrow: ['B', 'BE', 'ÇA', 'Ç', 'CA', 'C', 'Ş'],
};
const DAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** "22 dekabr 2026, çərşənbə axşamı", "22 dek 2026, 05:06", "Ç.a." */
function dateTimeFormat(options = {}) {
  // English supplies the calendar fields in the right time zone; only names and order are ours.
  const fields = new Intl.DateTimeFormat('en-US', {
    timeZone: options.timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  return {
    format(date) {
      const part = Object.fromEntries(fields.formatToParts(date).map(({ type, value }) => [type, value]));
      const month = Number(part.month) - 1;
      const day = [
        options.day && part.day,
        options.month && (options.month === 'long' ? MONTHS : MONTHS_SHORT)[month],
        options.year && part.year,
      ].filter(Boolean);
      return [
        day.join(' '),
        options.weekday && DAYS[options.weekday][DAY_INDEX[part.weekday]],
        options.hour && [part.hour, part.minute, options.second && part.second].filter(Boolean).join(':'),
      ]
        .filter(Boolean)
        .join(', ');
    },
  };
}

/** Same separators as German ("12.345,6"), but no space before the percent sign. */
function numberFormat(options) {
  const format = new Intl.NumberFormat('de-DE', options);
  return { format: (value) => format.format(value).replace(/\s%/u, '%') };
}

function listFormat({ type } = {}) {
  const joiner = type === 'disjunction' ? ' və ya ' : ' və ';
  return {
    format(items) {
      const list = [...items];
      return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + joiner + list.at(-1);
    },
  };
}

const UNITS = { second: 'saniyə', minute: 'dəqiqə', hour: 'saat', day: 'gün', week: 'həftə', month: 'ay', year: 'il' };
const NEAR_DAYS = { '-1': 'dünən', 0: 'bu gün', 1: 'sabah' };

function relativeTimeFormat() {
  return {
    format(value, unit) {
      const name = unit.replace(/s$/, '');
      if (name === 'day' && NEAR_DAYS[value]) return NEAR_DAYS[value];
      const amount = numberFormat().format(Math.abs(value));
      return `${amount} ${UNITS[name]} ${value < 0 || Object.is(value, -0) ? 'əvvəl' : 'sonra'}`;
    },
  };
}

export const AZ_FORMATS = Object.freeze({
  DateTimeFormat: dateTimeFormat,
  NumberFormat: numberFormat,
  ListFormat: listFormat,
  RelativeTimeFormat: relativeTimeFormat,
});
