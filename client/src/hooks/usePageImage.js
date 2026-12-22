import { useEffect, useState } from 'react';
import { getPageImage } from '@/services/materials.service';

const images = new Map(); // "<material>:<number>" → Promise<object URL>; kept while the app is open

function load(materialId, number) {
  const key = `${materialId}:${number}`;
  if (!images.has(key)) {
    const promise = getPageImage(materialId, number).then((blob) => URL.createObjectURL(blob));
    promise.catch(() => images.delete(key));
    images.set(key, promise);
  }
  return images.get(key);
}

/** Picture of a slide or page as an object URL (the API needs the login, so <img src> cannot load it). */
export function usePageImage(materialId, number) {
  const key = `${materialId}:${number}`;
  const [state, setState] = useState({ key: null, url: null, failed: false });
  useEffect(() => {
    let active = true;
    load(materialId, number).then(
      (url) => active && setState({ key, url, failed: false }),
      () => active && setState({ key, url: null, failed: true }),
    );
    return () => {
      active = false;
    };
  }, [key, materialId, number]);
  return state.key === key ? state : { url: null, failed: false };
}
