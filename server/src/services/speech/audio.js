/** Samples (Float32, mono) → WAV with an even loudness and short, regular pauses. Pure functions. */

const TARGET_RMS = 0.1; // about -20 dBFS, comfortable for speech
const MAX_PEAK = 0.95;
const SILENCE = 0.01;
const LEAD_S = 0.05;
const TAIL_S = 0.28; // the pause between two sentences

/** Cuts the silence the model adds around the speech and leaves a fixed pause after it. */
export function trimSilence(samples, rate) {
  let first = 0;
  let last = samples.length - 1;
  while (first < samples.length && Math.abs(samples[first]) < SILENCE) first += 1;
  while (last > first && Math.abs(samples[last]) < SILENCE) last -= 1;
  if (first >= samples.length) return new Float32Array(0);
  const speech = samples.subarray(Math.max(0, first - Math.round(LEAD_S * rate)), last + 1);
  const out = new Float32Array(speech.length + Math.round(TAIL_S * rate));
  out.set(speech);
  return out;
}

/** Both models and all voices sound equally loud. */
export function levelVolume(samples) {
  let sum = 0;
  let peak = 0;
  let counted = 0;
  for (const value of samples) {
    const size = Math.abs(value);
    if (size > peak) peak = size;
    if (size >= SILENCE) {
      sum += value * value;
      counted += 1;
    }
  }
  if (!counted) return samples;
  const gain = Math.min(TARGET_RMS / Math.sqrt(sum / counted), MAX_PEAK / peak);
  return samples.map((value) => value * gain);
}

/** 16-bit PCM WAV. */
export function toWav(samples, rate) {
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i += 1) {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  }
  return wav;
}

export const finishAudio = (samples, rate) => toWav(levelVolume(trimSilence(samples, rate)), rate);
