import { intl } from './core.js';

/** Numbers, percentages, dates and lists in the active UI language. */
export const formatNumber = (value, options) => intl('NumberFormat', options).format(value);
/** 0.42 → "42%" (en), "%42" (tr), "42 %" (lt). */
export const formatPercent = (fraction) => intl('NumberFormat', { style: 'percent', maximumFractionDigits: 0 }).format(fraction);
/** 7.5 → "7.5" (en), "7,5" (az, tr, lt); always one decimal. */
export const formatDecimal = (value, digits = 1) =>
  intl('NumberFormat', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
export const formatWith = (options, date) => intl('DateTimeFormat', options).format(date instanceof Date ? date : new Date(date));
/** type: 'conjunction' ("a, b and c") or 'disjunction' ("a, b or c"). */
export const formatList = (items, type = 'conjunction') => intl('ListFormat', { type, style: 'long' }).format(items);
export const formatRelative = (value, unit) => intl('RelativeTimeFormat', { numeric: 'auto' }).format(value, unit);
