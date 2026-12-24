/**
 * A word the way people type it: no capitals, no accents, and every i the same. Plain toLowerCase() does not find
 * "İstatistik" for "istatistik", nor "Statistika" for "STATİSTİKA".
 */
export function searchText(text) {
  return String(text)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[Iıİ]/g, 'i')
    .toLowerCase()
    .replaceAll('ə', 'e');
}

/** All typed words are somewhere in the text, in any order. */
export function matches(text, query) {
  const where = searchText(text);
  return searchText(query).split(/\s+/).every((word) => where.includes(word));
}
