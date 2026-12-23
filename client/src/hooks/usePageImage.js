import { useEffect, useState } from 'react';
import { getPageImage } from '@/services/materials.service';
import { createUrlCache } from '@/utils/urlCache';

const images = createUrlCache({
  load: getPageImage,
  createUrl: (blob) => URL.createObjectURL(blob),
  revokeUrl: (url) => URL.revokeObjectURL(url),
  max: 60,
});

/** On sign-out: the pictures belong to the student who signed in. */
export const clearPageImages = () => images.clear();

/** Picture of a slide or page as an object URL (the API needs the login, so <img src> cannot load it). */
export function usePageImage(materialId, number) {
  const key = `${materialId}:${number}`;
  const [state, setState] = useState({ key: null, url: null, failed: false });
  useEffect(() => {
    let active = true;
    const { url: loading, release } = images.take(key, materialId, number);
    loading.then(
      (url) => active && setState({ key, url, failed: false }),
      () => active && setState({ key, url: null, failed: true }),
    );
    return () => {
      active = false;
      release();
    };
  }, [key, materialId, number]);
  return state.key === key ? state : { url: null, failed: false };
}
