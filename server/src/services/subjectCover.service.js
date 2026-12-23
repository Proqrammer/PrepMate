/** The student's own picture of a subject. The ready-made ones are drawn by the page (client: components/SubjectCover). */
import { randomBytes } from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Subject, SubjectCover } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { jpegSize } from './recall/ink.js';

const MAX_SIDE = 1600; // the page sends 1200 x 480

const subjectNotFound = () => ApiError.notFound('Subject not found');
const notAPicture = () => new ApiError(415, 'This picture cannot be read. Try a JPG or PNG.', 'NOT_A_PICTURE');

/** Draws the picture again, so that only a picture is stored, whatever else the file held. */
async function toWebp(bytes) {
  const size = bytes?.length > 12 ? jpegSize(bytes) : null;
  if (!size?.width || !size.height || Math.max(size.width, size.height) > MAX_SIDE) throw notAPicture();
  try {
    const image = await loadImage(bytes);
    const canvas = createCanvas(image.width, image.height);
    canvas.getContext('2d').drawImage(image, 0, 0);
    return await canvas.encode('webp', 82);
  } catch {
    throw notAPicture();
  }
}

export async function saveCover(userId, subjectId, bytes) {
  if (!(await Subject.exists({ _id: subjectId, owner: userId }))) throw subjectNotFound();
  const image = await toWebp(bytes);
  await SubjectCover.findOneAndUpdate({ subject: subjectId, owner: userId }, { $set: { image } }, { upsert: true });
  // A new name each time: browsers keep the picture of a name.
  const subject = await Subject.findOneAndUpdate(
    { _id: subjectId, owner: userId },
    { $set: { cover: `own-${randomBytes(6).toString('hex')}` } },
    { returnDocument: 'after' },
  );
  if (subject) return subject;
  await SubjectCover.deleteOne({ subject: subjectId, owner: userId }); // deleted meanwhile
  throw subjectNotFound();
}

export async function getCover(userId, subjectId) {
  const cover = await SubjectCover.findOne({ subject: subjectId, owner: userId });
  if (!cover) throw ApiError.notFound('Picture not found');
  return cover.image;
}
