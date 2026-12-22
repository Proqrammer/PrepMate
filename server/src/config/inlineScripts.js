/**
 * CSP hashes of the inline <script> blocks in client/index.html (W2-B: theme set before first paint,
 * so there is no flash of the wrong theme). The CSP stays strict (no 'unsafe-inline' scripts): when the
 * inline script changes, update the hash here — tests/unit/inlineScripts.test.js fails until you do.
 */
export const INLINE_SCRIPT_HASHES = Object.freeze(["'sha256-0Igu69oF3ZEInRh7EzQ5xnMxuWETglIErzptu8mSyZo='"]);
