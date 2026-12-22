/**
 * Is there anything written on a photographed page? A small model invents text for an empty sheet, so this counts
 * the pen strokes without it: dark marks of the size of letters. The lines of the paper are longer and do not count.
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';

const SIDE = 1000;
const AROUND = 14; // px: a stroke is darker than its surroundings, whatever the light is
const MIN_STROKES = 4;

/** { width, height } of a JPEG from its header, or null. Read before decoding: a small file can hold a huge picture. */
export function jpegSize(bytes) {
  if (bytes.readUInt16BE(0) !== 0xffd8) return null;
  for (let at = 2; at + 9 < bytes.length; ) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) at += 1;
    else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    else at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}

const greyPixels = (image) => {
  const scale = Math.min(1, SIDE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const context = createCanvas(width, height).getContext('2d');
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const grey = new Float32Array(width * height);
  for (let i = 0; i < grey.length; i += 1) grey[i] = 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];
  return { grey, width, height };
};

/** 1 where a pixel is clearly darker than the mean of the square around it. */
const darkPixels = ({ grey, width, height }) => {
  const row = width + 1;
  const sums = new Float64Array(row * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let line = 0;
    for (let x = 0; x < width; x += 1) {
      line += grey[y * width + x];
      sums[(y + 1) * row + x + 1] = sums[y * row + x + 1] + line;
    }
  }
  const dark = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const [top, bottom] = [Math.max(0, y - AROUND), Math.min(height, y + AROUND + 1)];
    for (let x = 0; x < width; x += 1) {
      const [left, right] = [Math.max(0, x - AROUND), Math.min(width, x + AROUND + 1)];
      const sum = sums[bottom * row + right] - sums[top * row + right] - sums[bottom * row + left] + sums[top * row + left];
      if (grey[y * width + x] < (sum / ((right - left) * (bottom - top))) * 0.82 - 4) dark[y * width + x] = 1;
    }
  }
  return dark;
};

/** Number of connected dark marks that are neither dust nor lines. */
const countStrokes = (dark, width, height) => {
  const open = [];
  let strokes = 0;
  for (let start = 0; start < dark.length; start += 1) {
    if (!dark[start]) continue;
    dark[start] = 0;
    open.push(start);
    let size = 0;
    let [left, right, top, bottom] = [width, 0, height, 0];
    while (open.length) {
      const at = open.pop();
      const x = at % width;
      const y = (at - x) / width;
      size += 1;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny += 1) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx += 1) {
          const next = ny * width + nx;
          if (!dark[next]) continue;
          dark[next] = 0;
          open.push(next);
        }
      }
    }
    const [wide, high] = [right - left + 1, bottom - top + 1];
    if (size >= 12 && wide >= 3 && wide < width * 0.6 && high >= 6 && high < height * 0.25) strokes += 1;
  }
  return strokes;
};

export async function hasWriting(jpeg) {
  const pixels = greyPixels(await loadImage(jpeg));
  return countStrokes(darkPixels(pixels), pixels.width, pixels.height) >= MIN_STROKES;
}
