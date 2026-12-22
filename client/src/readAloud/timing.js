/**
 * When each word of a sentence is said, for the word highlight. The natural voices give no word times, so
 * they are worked out from the sound: words share the time without pauses by their length, and pauses in the
 * sound are matched with the gaps between words, most of all those at commas and dashes. Pure functions.
 */
const FRAME_S = 0.01;
const PAUSE_S = 0.09;
const WORD_RE = /[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu;
const NO_PUNCTUATION_COST = 0.22; // seconds: a pause between two words without punctuation is less likely
const SKIP_COST = 0.35;

/** Samples (−1…1) and rate of a mono 16-bit PCM WAV, or null for anything else. */
export function readWav(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 46 || view.getUint32(0) !== 0x52494646 || view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1 || view.getUint16(34, true) !== 16) return null;
  const samples = new Float32Array((buffer.byteLength - 44) >> 1);
  for (let i = 0; i < samples.length; i += 1) samples[i] = view.getInt16(44 + i * 2, true) / 32768;
  return { samples, rate: view.getUint32(24, true) };
}

/** Silent stretches [{ from, to }] in seconds; the one at the end is where the sentence stops. */
export function findPauses(samples, rate) {
  const size = Math.round(rate * FRAME_S);
  const loud = [];
  for (let at = 0; at + size <= samples.length; at += size) {
    let sum = 0;
    for (let i = at; i < at + size; i += 1) sum += samples[i] * samples[i];
    loud.push(Math.sqrt(sum / size));
  }
  const limit = 0.07 * ([...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.9)] ?? 0);
  const pauses = [];
  let from = null;
  loud.concat(Infinity).forEach((value, i) => {
    if (value <= limit) from ??= i;
    else if (from !== null) {
      if ((i - from) * FRAME_S >= PAUSE_S || i === loud.length) pauses.push({ from: from * FRAME_S, to: i * FRAME_S });
      from = null;
    }
  });
  return pauses;
}

/** Digits are read as whole words, so they take longer than letters. */
const weightOf = (word) => 1.2 + [...word].reduce((sum, char) => sum + (/\p{N}/u.test(char) ? 4 : 1), 0);

/** Pauses → gap between words (index of the word after it), in order; a pause may belong to no gap. */
function matchPauses(pauses, gaps) {
  let best = [{ cost: 0, chosen: [] }];
  // best[g]: cheapest matching of the pauses so far that uses gaps before g only.
  for (let g = 1; g <= gaps.length; g += 1) best[g] = best[0];
  for (const pause of pauses) {
    const next = [{ cost: best[0].cost + SKIP_COST, chosen: [...best[0].chosen, null] }];
    for (let g = 1; g <= gaps.length; g += 1) {
      const gap = gaps[g - 1];
      const use = best[g - 1].cost + Math.abs(gap.expected - pause.spoken) + (gap.punctuation ? 0 : NO_PUNCTUATION_COST);
      const skip = best[g].cost + SKIP_COST;
      const options = [next[g - 1]];
      if (use <= skip) options.push({ cost: use, chosen: [...best[g - 1].chosen, g - 1] });
      else options.push({ cost: skip, chosen: [...best[g].chosen, null] });
      next[g] = options.reduce((a, b) => (b.cost < a.cost ? b : a));
    }
    best = next;
  }
  return best[gaps.length].chosen;
}

/** @returns {Array<{ charIndex, charLength, start }>} words of `text` with their start in seconds */
export function wordTimes({ samples, rate }, text) {
  const words = [...text.matchAll(WORD_RE)].map((match) => ({ charIndex: match.index, charLength: match[0].length, weight: weightOf(match[0]) }));
  if (!words.length) return [];
  const duration = samples.length / rate;
  const all = findPauses(samples, rate);
  const lead = all[0]?.from === 0 ? all[0].to : 0;
  const end = all.at(-1)?.to >= duration - 0.02 ? all.at(-1).from : duration;
  let silent = 0;
  const pauses = all
    .filter((pause) => pause.from > lead && pause.to < end)
    .map((pause) => {
      const spoken = pause.from - lead - silent;
      silent += pause.to - pause.from;
      return { ...pause, spoken };
    });
  const speech = Math.max(0.01, end - lead - silent);
  const total = words.reduce((sum, word) => sum + word.weight, 0);
  let passed = 0;
  for (const word of words) {
    word.expected = (passed / total) * speech;
    passed += word.weight;
  }
  const gaps = words.slice(1).map((word, i) => {
    const before = words[i];
    return { expected: word.expected, punctuation: /[,;:.!?()–—-]/.test(text.slice(before.charIndex + before.charLength, word.charIndex)) };
  });
  // Between two known points the words share the time by their length.
  const anchors = [{ word: 0, at: lead, resume: lead }];
  matchPauses(pauses, gaps).forEach((gap, i) => {
    if (gap !== null) anchors.push({ word: gap + 1, at: pauses[i].from, resume: pauses[i].to });
  });
  anchors.push({ word: words.length, at: end, resume: end });
  const weightBefore = (index) => words.slice(0, index).reduce((sum, word) => sum + word.weight, 0);
  return words.map(({ charIndex, charLength }, index) => {
    const a = anchors.findLastIndex((anchor) => anchor.word <= index);
    const [from, to] = [anchors[a], anchors[a + 1]];
    const share = (weightBefore(index) - weightBefore(from.word)) / (weightBefore(to.word) - weightBefore(from.word));
    return { charIndex, charLength, start: from.resume + share * (to.at - from.resume) };
  });
}

/** WAV blob → word times; an empty list when the sound cannot be read. */
export async function timeWords(blob, text) {
  const sound = readWav(await blob.arrayBuffer());
  return sound ? wordTimes(sound, text) : [];
}
