/** The ideas a student compares the answer with: the outline of the question, each with its slide. Pure. */

const PLACE_RE = /^(.*?),\s*(?:slide|page|p\.)\s*(\d+)$/i;

/** "week 1.pdf, slide 12" → the material with that name and the number (null when unknown). */
export function resolveSource(source, materials = []) {
  const label = typeof source === 'string' ? source.trim() : '';
  const place = PLACE_RE.exec(label);
  const page = place ? Number(place[2]) : null;
  const named = materials.filter((material) => material.originalName === (place ? place[1] : label));
  // Two files with one name: the one that has a picture of this slide.
  const material = named.find((m) => page && m.pages?.images?.includes(page)) ?? named[0];
  return { material: material ? String(material._id) : null, page };
}

const pointsOf = (question) => (Array.isArray(question?.outline?.points) ? question.outline.points : []);

export const coverage = (question) => {
  const strength = question?.matchStrength ?? 'pending';
  if (strength === 'pending') return 'pending';
  return strength === 'none' || !pointsOf(question).length ? 'gap' : 'covered';
};

export function ideasOf(question, materials) {
  if (coverage(question) !== 'covered') return [];
  return pointsOf(question)
    .filter((point) => typeof point?.text === 'string' && point.text.trim())
    .map((point) => {
      const source = typeof point.source === 'string' ? point.source : '';
      return { text: point.text.trim(), source, ...resolveSource(source, materials) };
    });
}
