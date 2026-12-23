import { useEffect, useState } from 'react';
import { getPageImage } from '@/services/materials.service';
import { getSubjectCover } from '@/services/subjects.service';
import { createUrlCache } from '@/utils/urlCache';

const cacheOf = (load, max) =>
  createUrlCache({ load, max, createUrl: (blob) => URL.createObjectURL(blob), revokeUrl: (url) => URL.revokeObjectURL(url) });

const pages = cacheOf(getPageImage, 60);
const covers = cacheOf(getSubjectCover, 20);

/** On sign-out: the pictures belong to the student who signed in. */
export const clearImages = () => {
  pages.clear();
  covers.clear();
};

/** A picture as an object URL (the API needs the login, so <img src> cannot load it). Without `id` nothing is loaded. */
function useImage(cache, id, version) {
  const key = id ? `${id}:${version}` : null;
  const [state, setState] = useState({ key: null, url: null, failed: false });
  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    const { url: loading, release } = cache.take(key, id, version);
    loading.then(
      (url) => active && setState({ key, url, failed: false }),
      () => active && setState({ key, url: null, failed: true }),
    );
    return () => {
      active = false;
      release();
    };
  }, [cache, key, id, version]);
  return key && state.key === key ? state : { url: null, failed: false };
}

/** Picture of a slide or page. */
export const usePageImage = (materialId, number) => useImage(pages, materialId, number);

/** The picture a student uploaded for a subject; `cover` is `subject.cover` ('own-…'). */
export const useCoverImage = (subjectId, cover) => useImage(covers, subjectId, cover);
