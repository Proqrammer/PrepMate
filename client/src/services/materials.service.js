import api from './api';

export async function listMaterials(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/materials`, { signal });
  return data.materials;
}

/**
 * Upload files as multipart field `files`. `onProgress` receives 0..100.
 * Resolves to the created materials (each `status: 'ready' | 'failed'`).
 */
export async function uploadMaterials(subjectId, files, { onProgress, signal } = {}) {
  const form = new FormData();
  files.forEach((file) => form.append('files', file, file.name));
  const { data } = await api.post(`/subjects/${subjectId}/materials`, form, {
    signal,
    // Text extraction happens during the request, so large uploads need more time.
    timeout: 5 * 60_000,
    onUploadProgress: (event) => {
      if (onProgress && event.total) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    },
  });
  return data.materials;
}

/** Picture of one slide or page (WebP blob). */
export async function getPageImage(materialId, number) {
  const { data } = await api.get(`/materials/${materialId}/pages/${number}`, { responseType: 'blob' });
  return data;
}

export async function deleteMaterial(materialId) {
  await api.delete(`/materials/${materialId}`);
}
