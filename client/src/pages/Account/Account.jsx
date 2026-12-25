import { useLocation, useSearchParams } from 'react-router-dom';
import { Database, Palette, Target, UserRound, Volume2 } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { Tabs, TabPanel } from '@/components/Tabs/Tabs';
import { DataSettings, ProfileSettings } from '@/sections/AccountSettings/AccountSettings';
import { StudyPreferences } from '@/sections/StudyPreferences/StudyPreferences';
import { ReadAloudCard } from '@/sections/ReadAloudSettings/ReadAloudSettings'; // R3-B
import { LocalAiSettings } from '@/sections/LocalAi/LocalAiSettings'; // R3-C
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHashScroll } from '@/hooks/useHashScroll';
import { useT } from '@/i18n';
import styles from './Account.module.scss';

// One part of the settings at a time; the ids are the anchors other pages link to (/account#daily-goal).
const SECTIONS = [
  { id: 'profile', icon: UserRound, anchors: ['email'] },
  { id: 'study', icon: Target, anchors: ['daily-goal', 'reminders', 'focus-timer'] },
  { id: 'look', icon: Palette, anchors: ['language', 'appearance', 'install'] },
  { id: 'voice', icon: Volume2, anchors: ['read-aloud', 'local-ai'] },
  { id: 'data', icon: Database, anchors: [] },
];

export default function Account() {
  const t = useT();
  const { hash } = useLocation();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin'; // the local AI belongs to the server, so only its operator sees that card
  const [searchParams, setSearchParams] = useSearchParams();
  const wanted = searchParams.get('section');
  const active = SECTIONS.find((section) => section.id === wanted) ?? SECTIONS.find((section) => section.anchors.includes(hash.slice(1))) ?? SECTIONS[0];
  const labels = {
    profile: t('account.profile'),
    study: t('account.sections.study'),
    look: t('account.sections.look'),
    voice: isAdmin ? t('account.sections.voice') : t('account.sections.voiceOnly'),
    data: t('account.sections.data'),
  };
  useDocumentTitle(t('common.accountPage'));
  useHashScroll();
  return (
    <div className={styles.page}>
      <PageHeader title={t('account.title')} />
      <div>
        <Tabs
          variant="pills"
          tabs={SECTIONS.map(({ id, icon }) => ({ id, icon, label: labels[id] }))}
          activeId={active.id}
          onChange={(section) => setSearchParams({ section }, { replace: true })}
          idPrefix="account"
          label={t('account.settings')}
          className={styles.tabs}
        />
        <TabPanel idPrefix="account" id={active.id} key={active.id}>
          <div className={styles.cards}>
            {active.id === 'profile' && <ProfileSettings />}
            {(active.id === 'study' || active.id === 'look') && <StudyPreferences only={active.anchors} />}
            {active.id === 'voice' && (
              <>
                <ReadAloudCard />
                {isAdmin && <LocalAiSettings />}
              </>
            )}
            {active.id === 'data' && <DataSettings />}
          </div>
        </TabPanel>
      </div>
    </div>
  );
}
