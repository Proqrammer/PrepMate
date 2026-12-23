import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/funnel-display/wght.css';
import '@fontsource-variable/funnel-sans/wght.css';
import '@/styles/global.scss';
import { Root } from '@/Root';
import { initLanguage } from '@/i18n/language';
import { registerServiceWorker } from '@/pwa/register';
import { initInstallPrompt } from '@/pwa/install';
import { initNetworkStatus } from '@/pwa/networkStatus';
import { endSplash } from '@/utils/splash';

initNetworkStatus();
initInstallPrompt();
registerServiceWorker();

const render = () =>
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );

// R3-D: the texts of the active language are one small chunk; render when they are there.
initLanguage().then(render, render).then(endSplash);
