/**
 * R3-B: shared facts for the Privacy Policy and Terms of use. LEGAL_LAST_UPDATED must match
 * LEGAL_VERSION / LEGAL_LAST_UPDATED in server/src/config/legal.js (bump both when the texts change).
 */
import { formatWith } from '../../i18n/format.js';

export const LEGAL_LAST_UPDATED = '2026-12-22';

/** Used until GET /site-info answers (or when it cannot be reached, e.g. offline). Same as the server defaults. */
export const FALLBACK_SITE = Object.freeze({
  operator: { name: 'PrepMate operator', email: 'operator@example.com' },
  dataLocation: 'MongoDB Atlas, Frankfurt (Germany, EU) region',
  ai: { provider: 'local', external: false, externalName: null, externalLocation: null, ollama: false },
  mailDelivery: 'smtp',
  legal: { version: LEGAL_LAST_UPDATED, lastUpdated: LEGAL_LAST_UPDATED, minimumAge: 16 },
});

export const formatLegalDate = (iso) =>
  formatWith({ day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }, new Date(`${iso}T12:00:00Z`));
