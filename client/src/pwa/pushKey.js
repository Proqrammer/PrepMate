/** Public key of the server as the browser wants it: base64url text → bytes. */
export function toKeyBytes(text) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  return Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
}

/** `stored`: ArrayBuffer of an existing subscription, or null. */
export function sameKey(stored, wanted) {
  if (!stored) return false;
  const bytes = new Uint8Array(stored);
  return bytes.length === wanted.length && bytes.every((byte, index) => byte === wanted[index]);
}
