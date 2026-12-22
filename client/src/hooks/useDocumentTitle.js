import { useEffect } from 'react';
import { t } from '../i18n/core.js';

const APP_NAME = 'PrepMate';

export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : t('app.defaultTitle');
  }, [title]);
}
