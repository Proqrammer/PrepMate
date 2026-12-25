import { Link } from 'react-router-dom';
import { useSiteInfo } from '@/hooks/useSiteInfo';
import { LegalPage } from './LegalPage';
import { Trans, useT } from '@/i18n';

/** R3-B: /terms */
export default function Terms() {
  const t = useT();
  const site = useSiteInfo();
  const { operator, legal } = site;
  const mail = <a href={`mailto:${operator.email}`}>{operator.email}</a>;

  const sections = [
    {
      id: 'about',
      title: t('legal.terms.about.title'),
      body: (
        <>
          <p>
            <Trans k="legal.terms.about.agreement" values={{ name: operator.name }} components={{ link: <Link to="/privacy" /> }} />
          </p>
          <p>
            {t('legal.terms.about.independent')}
          </p>
        </>
      ),
    },
    {
      id: 'account',
      title: t('legal.terms.account.title'),
      body: (
        <ul>
          <li>{t('legal.terms.account.age', { age: legal.minimumAge })}</li>
          <li>{t('legal.terms.account.email')}</li>
          <li>{t('legal.terms.account.password')}</li>
          <li>{t('legal.terms.account.responsible')}</li>
        </ul>
      ),
    },
    {
      id: 'service',
      title: t('legal.terms.service.title'),
      body: (
        <>
          <p>
            {t('legal.terms.service.free')}
          </p>
          <p>
            {t('legal.terms.service.availability')}
          </p>
        </>
      ),
    },
    {
      id: 'materials',
      title: t('legal.terms.materials.title'),
      body: (
        <>
          <p>
            {t('legal.terms.materials.allowed')}
          </p>
          <p>
            {t('legal.terms.materials.rights')}
          </p>
          <p>
            {t('legal.terms.materials.sharing')}
          </p>
          <p>
            <Trans k="legal.terms.materials.report" values={{ mail }} />
          </p>
        </>
      ),
    },
    {
      id: 'use',
      title: t('legal.terms.use.title'),
      body: (
        <>
          <p>{t('legal.terms.use.intro')}</p>
          <ul>
            <li>{t('legal.terms.use.illegal')}</li>
            <li>{t('legal.terms.use.malware')}</li>
            <li>{t('legal.terms.use.access')}</li>
            <li>{t('legal.terms.use.harass')}</li>
            <li>{t('legal.terms.use.generatedUse')}</li>
            <li>{t('legal.terms.use.cheat')}</li>
            <li>{t('legal.terms.use.resell')}</li>
          </ul>
          <p>
            {t('legal.terms.use.consequences')}
          </p>
        </>
      ),
    },
    {
      id: 'accuracy',
      title: t('legal.terms.content.title'),
      body: (
        <>
          <p>
            {t('legal.terms.content.automatic')}
          </p>
          <p>
            {t('legal.terms.content.check')}
          </p>
        </>
      ),
    },
    {
      id: 'ending',
      title: t('legal.terms.ending.title'),
      body: (
        <p>
          <Trans k="legal.terms.ending.text" components={{ link: <Link to="/account" /> }} />
        </p>
      ),
    },
    {
      id: 'liability',
      title: t('legal.terms.liability.title'),
      body: (
        <>
          <p>
            {t('legal.terms.liability.asIs')}
          </p>
          <p>
            {t('legal.terms.liability.law')}
          </p>
        </>
      ),
    },
    {
      id: 'changes',
      title: t('legal.terms.changes.title'),
      body: (
        <p>
          {t('legal.terms.changes.text')}
        </p>
      ),
    },
    {
      id: 'law',
      title: t('legal.terms.law.title'),
      body: (
        <p>
          {t('legal.terms.law.text')}
        </p>
      ),
    },
    {
      id: 'contact',
      title: t('legal.terms.contact.title'),
      body: (
        <p>
          {operator.name}, {mail}
        </p>
      ),
    },
  ];

  return (
    <LegalPage
      title={t('common.termsOfUse')}
      site={site}
      other={{ to: '/privacy', label: t('legal.terms.readPrivacy') }}
      intro={<p>{t('legal.terms.intro')}</p>}
      sections={sections}
    />
  );
}
