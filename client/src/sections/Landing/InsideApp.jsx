import { useState } from 'react';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { usePreferences } from '@/hooks/usePreferences';
import { useLanguage, useT } from '@/i18n';
import styles from './InsideApp.module.scss';
import page from './Landing.module.scss';

// Pictures of the running app with sample subjects: <screen>-<language>-<theme>[-phone].webp.
const FILES = import.meta.glob('@/assets/screens/*.webp', { eager: true, query: '?url', import: 'default' });
const fileUrl = (name) => FILES[`/src/assets/screens/${name}.webp`];

const SCREENS = [
  { value: 'subjects', label: 'header.subjects' },
  { value: 'answer', label: 'header.dailyQuestions' },
  { value: 'progress', label: 'common.progress' },
];

/** What a student sees after logging in: three real screens side by side in one window, in the visitor's language and theme. */
export function InsideApp() {
  const t = useT();
  const language = useLanguage();
  const { resolvedTheme } = usePreferences();
  const [screen, setScreen] = useState('subjects');
  // The other two are loaded after the first one, so that they are there when their button is pressed.
  const [loadAll, setLoadAll] = useState(false);
  const options = SCREENS.map(({ value, label }) => ({ value, label: t(label) }));
  const index = options.findIndex((option) => option.value === screen);

  const show = (value) => {
    setLoadAll(true);
    setScreen(value);
  };

  return (
    <section className={styles.section} aria-labelledby="inside-title">
      <header className={styles.head} data-reveal="up">
        <div>
          <h2 id="inside-title" className={page.title}>
            {t('landing.inside.title')}
          </h2>
          <p className={page.lead}>{t('landing.inside.text')}</p>
        </div>
        <SegmentedControl className={styles.switch} legend={t('landing.inside.sample')} options={options} value={screen} onChange={show} />
      </header>

      <div className={styles.window} data-reveal="up">
        <div className={styles.row} style={{ '--shown': index }}>
          {options.map(({ value, label }) => {
            const name = `${value}-${language}-${resolvedTheme}`;
            const shown = value === screen;
            return (
              <picture key={value} className={styles.screen} aria-hidden={!shown}>
                {(shown || loadAll) && (
                  <>
                    <source media="(max-width: 599.98px)" srcSet={fileUrl(`${name}-phone`)} width="660" height="1083" />
                    <img
                      key={name}
                      src={fileUrl(name)}
                      alt={t('landing.inside.alt', { page: label })}
                      width="1600"
                      height="981"
                      loading={loadAll ? 'eager' : 'lazy'}
                      decoding="async"
                      onLoad={() => setLoadAll(true)}
                    />
                  </>
                )}
              </picture>
            );
          })}
        </div>
      </div>
    </section>
  );
}
