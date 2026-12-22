import { useEffect, useRef } from 'react';
import { listMaterials } from '@/services/materials.service';
import { useToast } from '@/hooks/useToast';
import { t } from '../i18n/core.js';
import { serverText } from '../i18n/serverText.js';

const POLL_MS = 2500;

/**
 * While any material is being read with OCR (status 'processing', feature #6), polls the material
 * list and passes every changed material to `onChanged`. Announces finished files with a toast.
 */
export function useOcrPolling(subjectId, materials, onChanged) {
  const toast = useToast();
  const processing = materials.filter((m) => m.status === 'processing').map((m) => m.id);
  const key = processing.join(',');
  const latest = useRef(onChanged);
  useEffect(() => {
    latest.current = onChanged;
  });

  useEffect(() => {
    if (!key) return undefined;
    const ids = new Set(key.split(','));
    const controller = new AbortController();
    let timer = null;
    const poll = async () => {
      try {
        const list = await listMaterials(subjectId, { signal: controller.signal });
        for (const material of list) {
          if (!ids.has(material.id)) continue;
          latest.current(material);
          if (material.status === 'ready') toast.success(t(material.kind === 'audio' ? 'ocr.audioToast' : 'ocr.readToast', { name: material.originalName }));
          if (material.status === 'failed') toast.error(t('ocr.failedToast', { name: material.originalName, error: material.error ? serverText(material.error) : t('common.unknownError') }));
        }
        if (list.some((m) => ids.has(m.id) && m.status === 'processing')) timer = setTimeout(poll, POLL_MS);
      } catch {
        if (!controller.signal.aborted) timer = setTimeout(poll, POLL_MS * 2);
      }
    };
    timer = setTimeout(poll, POLL_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [key, subjectId, toast]);
}
