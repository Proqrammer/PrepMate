/** A photo for the card of a subject: cut to the shape of the card and made small before it goes to the PrepMate server. */
const RATIO = 5 / 2;
const WIDTH = 1200;

/** The part of a `width` x `height` picture that is kept. `focus` 0…100: from the top (or left) to the bottom (or right). */
export function cropBox(width, height, focus = 50) {
  const w = Math.min(width, height * RATIO);
  const h = Math.min(height, width / RATIO);
  return { x: ((width - w) * focus) / 100, y: ((height - h) * focus) / 100, width: w, height: h };
}

/** True when enough is cut off for the student to choose which part stays. */
export const canMove = ({ width, height }) => {
  const box = cropBox(width, height);
  return (box.width * box.height) / (width * height) < 0.97;
};

const open = (file) => createImageBitmap(file, { imageOrientation: 'from-image' });

/** { width, height }; rejects when the file is not a picture this browser can read. */
export async function photoSize(file) {
  const bitmap = await open(file);
  const { width, height } = bitmap;
  bitmap.close();
  return { width, height };
}

/** Drawing it again also drops the place and time stored in a photo. */
export async function cropPhoto(file, focus) {
  const bitmap = await open(file);
  try {
    const box = cropBox(bitmap.width, bitmap.height, focus);
    const width = Math.max(1, Math.round(Math.min(WIDTH, box.width)));
    const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.max(1, Math.round(width / RATIO)) });
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; // behind transparent pictures
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, box.x, box.y, box.width, box.height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new Error('The picture could not be converted');
    return blob;
  } finally {
    bitmap.close();
  }
}
