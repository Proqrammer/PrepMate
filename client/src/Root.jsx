import { BrowserRouter } from 'react-router-dom';
import App from '@/App';
import { AuthProvider } from '@/context/AuthProvider';
import { ToastProvider } from '@/components/Toast/ToastProvider';
// W2-B: preferences/theme, Pomodoro timer, reminders, PWA (offline + updates).
import { PreferencesProvider } from '@/context/PreferencesProvider';
import { PomodoroProvider } from '@/context/PomodoroProvider';
import { ReadAloudProvider } from '@/context/ReadAloudProvider'; // R3-B
import { StudyReminders } from '@/components/StudyReminders/StudyReminders';
import { TooltipHost } from '@/components/Tooltip/TooltipHost';
import { AppStatus } from '@/components/AppStatus/AppStatus';
import { useT } from '@/i18n';

/**
 * R3-D: the whole tree. It subscribes to the UI language, so a language change renders everything again
 * (also components that only use helpers such as formatDate) without losing any state.
 */
export function Root() {
  useT();
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <PreferencesProvider>
            <PomodoroProvider>
              <ReadAloudProvider>
                <App />
              </ReadAloudProvider>
              <StudyReminders />
              <AppStatus />
              <TooltipHost />
            </PomodoroProvider>
          </PreferencesProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
