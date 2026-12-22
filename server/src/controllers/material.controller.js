import { getPageImage } from '../services/pageImages.service.js';
import * as materialService from '../services/material.service.js';
import { assertSubjectOwned } from '../services/subject.service.js';
import { removeUploadedFiles } from '../middlewares/upload.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Runs before multer so files are never written for a subject the user does not own, or for a
 * subject that is already full (the exact count is checked again once the files are known).
 */
export const ensureSubjectOwned = async (req, _res, next) => {
  await assertSubjectOwned(req.user.id, req.validated.params.subjectId);
  if (req.method === 'POST') await materialService.assertMaterialCapacity(req.user.id, req.validated.params.subjectId, 1);
  next();
};

export const listMaterials = async (req, res) => {
  res.json({ materials: await materialService.listMaterials(req.user.id, req.validated.params.subjectId) });
};

export const uploadMaterials = async (req, res) => {
  const files = req.files ?? [];
  let materials;
  try {
    if (!files.length) throw ApiError.badRequest('Choose at least one file to upload (field "files")');
    materials = await materialService.createMaterialsFromUploads(req.user.id, req.validated.params.subjectId, files);
  } finally {
    // Privacy: original files never outlive the request (deleted before responding); only the
    // extracted text is kept.
    await removeUploadedFiles(files);
  }
  res.status(201).json({ materials });
};

export const deleteMaterial = async (req, res) => {
  await materialService.deleteMaterial(req.user.id, req.validated.params.materialId);
  res.status(204).end();
};

/** One picture of a slide or page (WebP). It never changes, so the browser may keep it. */
export const getPage = async (req, res) => {
  const { materialId, number } = req.validated.params;
  const file = await getPageImage(req.user.id, materialId, number);
  res.set('Cache-Control', 'private, max-age=604800, immutable');
  res.sendFile(file, { cacheControl: false });
};
