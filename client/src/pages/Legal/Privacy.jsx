import { Link } from 'react-router-dom';
import { useSiteInfo } from '@/hooks/useSiteInfo';
import { LegalPage } from './LegalPage';
import { Trans, useT } from '@/i18n';
import styles from './Legal.module.scss';

function EngineStatus({ ai }) {
  const t = useT();
  if (ai.external) {
    return (
      <p className={styles.status}>
        <Trans k={ai.externalLocation ? 'legal.privacy.engineExternalIn' : 'legal.privacy.engineExternal'} values={{ company: ai.externalName, location: ai.externalLocation }} />
      </p>
    );
  }
  if (ai.answers) {
    const { name: company, location, freePlan } = ai.answers;
    return (
      <p className={styles.status}>
        {t('legal.privacy.engineAnswers', { company, location })} {freePlan && t('legal.privacy.engineFreePlan', { company })}
      </p>
    );
  }
  return (
    <p className={styles.status}>
      {t(ai.ollama ? 'legal.privacy.engineOllama' : 'legal.privacy.engineLocal')}
    </p>
  );
}

/** R3-B: /privacy */
export default function Privacy() {
  const t = useT();
  const site = useSiteInfo();
  const { operator, dataLocation, ai, legal } = site;
  const mail = <a href={`mailto:${operator.email}`}>{operator.email}</a>;

  const sections = [
    {
      id: 'who',
      title: t('legal.privacy.who.title'),
      body: (
        <>
          <p>
            <Trans k="legal.privacy.who.controller" values={{ name: operator.name, mail }} />
          </p>
          <p>{t('legal.privacy.who.independent')}</p>
        </>
      ),
    },
    {
      id: 'short',
      title: t('legal.privacy.short.title'),
      body: (
        <ul>
          <li>{t('legal.privacy.short.collect')}</li>
          <li>{t('legal.privacy.short.files')}</li>
          <li>{t('legal.privacy.short.noSelling')}</li>
          <li>{t('legal.privacy.short.noAi')}</li>
          <li>{t('legal.privacy.short.delete')}</li>
        </ul>
      ),
    },
    {
      id: 'collect',
      title: t('legal.privacy.collect.title'),
      body: (
        <>
          <h3>{t('legal.privacy.collect.account.title')}</h3>
          <p>
            {t('legal.privacy.collect.account.text')}
          </p>
          <h3>{t('legal.privacy.collect.signIn.title')}</h3>
          <p>
            {t('legal.privacy.collect.signIn.text')}
          </p>
          <h3>{t('legal.privacy.collect.materials.title')}</h3>
          <p>
            {t('legal.privacy.collect.materials.text')}
          </p>
          <h3>{t('legal.privacy.collect.generated.title')}</h3>
          <p>
            {t('legal.privacy.collect.generated.text')}
          </p>
          <h3>{t('legal.privacy.collect.activity.title')}</h3>
          <p>
            {t('legal.privacy.collect.activity.text')}
          </p>
          <h3>{t('legal.privacy.collect.settings.title')}</h3>
          <p>{t('legal.privacy.collect.settings.text')}</p>
          <h3>{t('legal.privacy.collect.groups.title')}</h3>
          <p>
            {t('legal.privacy.collect.groups.text')}
          </p>
          <h3>{t('legal.privacy.collect.calendar.title')}</h3>
          <p>
            {t('legal.privacy.collect.calendar.text')}
          </p>
          <h3>{t('legal.privacy.collect.emails.title')}</h3>
          <p>
            {t('legal.privacy.collect.emails.text')}
          </p>
          <h3>{t('legal.privacy.collect.admin.title')}</h3>
          <p>
            {t('legal.privacy.collect.admin.text')}
          </p>
          <h3>{t('legal.privacy.collect.logs.title')}</h3>
          <p>
            {t('legal.privacy.collect.logs.text')}
          </p>
        </>
      ),
    },
    {
      id: 'not',
      title: t('legal.privacy.notDo.title'),
      body: (
        <ul>
          <li>{t('legal.privacy.notDo.selling')}</li>
          <li>{t('legal.privacy.notDo.tracking')}</li>
          <li>{t('legal.privacy.notDo.automated')}</li>
          <li>{t('legal.privacy.notDo.training')}</li>
        </ul>
      ),
    },
    {
      id: 'ai',
      title: t('legal.privacy.ai.title'),
      body: (
        <>
          <p>
            {t('legal.privacy.ai.own')}
          </p>
          <p>
            {t('legal.privacy.ai.paid')}
          </p>
          <EngineStatus ai={ai} />
        </>
      ),
    },
    {
      id: 'read-aloud',
      title: t('legal.privacy.readAloud.title'),
      body: (
        <p>
          {t('legal.privacy.readAloud.text')}
        </p>
      ),
    },
    {
      id: 'where',
      title: t('legal.privacy.storage.title'),
      body: (
        <>
          <p>
            {t('legal.privacy.storage.where', { location: dataLocation })}
          </p>
          <ul>
            <li>{t('legal.privacy.storage.database')}</li>
            <li>{t('legal.privacy.storage.hosting')}</li>
            <li>{t('legal.privacy.storage.email')}</li>
            <li>{t('legal.privacy.storage.ai')}</li>
          </ul>
          <p>
            {t('legal.privacy.storage.transfers')}
          </p>
        </>
      ),
    },
    {
      id: 'retention',
      title: t('legal.privacy.retention.title'),
      body: (
        <ul>
          <li>{t('legal.privacy.retention.account')}</li>
          <li>{t('legal.privacy.retention.subject')}</li>
          <li>
            {t('legal.privacy.retention.everything')}
          </li>
          <li>{t('legal.privacy.retention.links')}</li>
          <li>{t('legal.privacy.retention.backups')}</li>
        </ul>
      ),
    },
    {
      id: 'rights',
      title: t('legal.privacy.rights.title'),
      body: (
        <>
          <p>{t('legal.privacy.rights.intro')}</p>
          <ul>
            <li>{t('legal.privacy.rights.access')}</li>
            <li>{t('legal.privacy.rights.correct')}</li>
            <li>{t('legal.privacy.rights.delete')}</li>
            <li>{t('legal.privacy.rights.object')}</li>
            <li>{t('legal.privacy.rights.portability')}</li>
            <li>{t('legal.privacy.rights.complain')}</li>
          </ul>
          <p>
            <Trans k="legal.privacy.rights.how" values={{ mail }} components={{ link: <Link to="/account" /> }} />
          </p>
          <p>
            {t('legal.privacy.rights.authority')}
          </p>
        </>
      ),
    },
    {
      id: 'cookies',
      title: t('legal.privacy.cookies.title'),
      body: (
        <>
          <p>{t('legal.privacy.cookies.intro')}</p>
          <ul>
            <li>
              <Trans k="legal.privacy.cookies.refresh" />
            </li>
            <li>
              {t('legal.privacy.cookies.local')}
            </li>
            <li>
              {t('legal.privacy.cookies.offline')}
            </li>
          </ul>
          <p>
            {t('legal.privacy.cookies.noBanner')}
          </p>
        </>
      ),
    },
    {
      id: 'children',
      title: t('legal.privacy.age.title'),
      body: (
        <p>
          <Trans k="legal.privacy.age.text" values={{ age: legal.minimumAge, mail }} />
        </p>
      ),
    },
    {
      id: 'security',
      title: t('legal.privacy.security.title'),
      body: (
        <p>
          {t('legal.privacy.security.text')}
        </p>
      ),
    },
    {
      id: 'changes',
      title: t('legal.privacy.changes.title'),
      body: (
        <p>
          {t('legal.privacy.changes.text')}
        </p>
      ),
    },
  ];

  return (
    <LegalPage
      title={t('common.privacyPolicy')}
      site={site}
      other={{ to: '/terms', label: t('legal.privacy.readTerms') }}
      intro={<p>{t('legal.privacy.intro')}</p>}
      sections={sections}
    />
  );
}
