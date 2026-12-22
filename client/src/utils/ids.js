/** Resolve an id from either a raw ObjectId string or a populated document. */
export function refId(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  return value.id ?? value._id ?? null;
}
