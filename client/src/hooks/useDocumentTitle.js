import { useEffect } from 'react';
import { t, useLanguage } from '../i18n/index.js';

const APP_NAME = 'PrepMate';

export function useDocumentTitle(title) {
  const language = useLanguage();
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : t('app.defaultTitle');
  }, [title, language]);
}
