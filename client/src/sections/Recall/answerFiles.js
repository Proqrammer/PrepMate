/** Recording and photo of an answer, before they go to the PrepMate server. */

export const MAX_RECORDING_S = 10 * 60;
const PHOTO_SIDE = 2000;

export const canRecord = () => Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

/** 75 → "1:15" */
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The answer with the new text below what is there already. */
export const joinAnswer = (before, added) => (before.trim() ? `${before.trimEnd()}\n${added}` : added);

/** Size of a picture whose longer side is at most `max`. */
export const fitInside = (width, height, max = PHOTO_SIDE) => {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

/** A smaller JPEG, turned the right way up. Drawing it again also drops the place and time stored in a photo. */
export async function shrinkPhoto(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const canvas = Object.assign(document.createElement('canvas'), fitInside(bitmap.width, bitmap.height));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The picture could not be converted');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob) throw new Error('The picture could not be converted');
    return blob;
  } finally {
    bitmap.close();
  }
}
