/**
 * Minimal iCalendar (RFC 5545) writer: escaping, 75-octet line folding, CRLF line ends, UTF-8.
 * Pure functions, no I/O. Used by the study-plan calendar export (R3-1).
 */

const CRLF = '\r\n';
const MAX_OCTETS = 75;

/** Escapes a TEXT value (RFC 5545 §3.3.11): backslash, semicolon, comma and newlines. */
export function escapeText(value) {
  return String(value ?? '')
    // Control characters other than newline/tab are not allowed in TEXT values.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|[\r\n\u0085\u2028\u2029]/g, '\\n'); // incl. Unicode line separators some parsers split on
}

/**
 * Folds one content line so that no physical line is longer than 75 octets (UTF-8, CRLF
 * excluded). Continuation lines start with one space, which counts towards their 75 octets.
 * Never splits a multi-byte character (iterates by code point).
 */
export function foldLine(line) {
  const out = [];
  let current = '';
  let size = 0;
  let limit = MAX_OCTETS;
  for (const char of String(line)) {
    const bytes = Buffer.byteLength(char, 'utf8');
    if (size + bytes > limit) {
      out.push(current);
      current = ' ';
      size = 1;
      limit = MAX_OCTETS;
    }
    current += char;
    size += bytes;
  }
  out.push(current);
  return out.join(CRLF);
}

const pad = (n, width = 2) => String(n).padStart(width, '0');

/** DATE value "YYYYMMDD" of the UTC calendar day of a date (date-only values are stored as UTC midnight). */
export function formatDate(value) {
  const d = new Date(value);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** DATE-TIME value in UTC, "YYYYMMDDTHHMMSSZ". */
export function formatDateTime(value) {
  const d = new Date(value);
  return `${formatDate(d)}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** A date that is exactly midnight UTC is a date-only value (exam dates entered as YYYY-MM-DD). */
export const isDateOnly = (value) => {
  const d = new Date(value);
  return d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
};

export const addDaysUTC = (value, days) => new Date(new Date(value).getTime() + days * 86_400_000);

/** Builds a property line. `params` values are quoted when they contain separators. */
export function property(name, value, params = {}) {
  const paramText = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([key, v]) => {
      const text = String(v).replace(/["\r\n]/g, '');
      return `;${key}=${/[;:,]/.test(text) ? `"${text}"` : text}`;
    })
    .join('');
  return `${name}${paramText}:${value}`;
}

/**
 * Serialises a calendar. `events` are arrays of unfolded property lines (without BEGIN/END);
 * alarms can be nested by including 'BEGIN:VALARM' … 'END:VALARM' lines.
 * Returns the whole file: every line folded, CRLF line ends, final CRLF.
 */
export function buildCalendar({ prodId, name, description, refreshHours, method = 'PUBLISH', events }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${prodId}`, 'CALSCALE:GREGORIAN'];
  if (method) lines.push(`METHOD:${method}`);
  if (name) {
    lines.push(property('NAME', escapeText(name)));
    lines.push(property('X-WR-CALNAME', escapeText(name)));
  }
  if (description) {
    lines.push(property('DESCRIPTION', escapeText(description)));
    lines.push(property('X-WR-CALDESC', escapeText(description)));
  }
  if (refreshHours) {
    // RFC 7986 REFRESH-INTERVAL plus the older Outlook/Apple extension.
    lines.push(property('REFRESH-INTERVAL', `PT${refreshHours}H`, { VALUE: 'DURATION' }));
    lines.push(`X-PUBLISHED-TTL:PT${refreshHours}H`);
  }
  for (const event of events) lines.push('BEGIN:VEVENT', ...event, 'END:VEVENT');
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}
