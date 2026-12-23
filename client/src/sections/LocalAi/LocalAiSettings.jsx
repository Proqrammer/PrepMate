import { useCallback, useState } from 'react';
import { CircleCheck, Cpu, FlaskConical, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Select } from '@/components/Select/Select';
import { Spinner } from '@/components/Spinner/Spinner';
import { SettingBlock, SettingsCard } from '@/sections/AccountSettings/SettingsCard';
import { useAuth } from '@/hooks/useAuth';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { getLocalAiStatus, testLocalAi } from '@/services/localAi.service';
import { getErrorMessage } from '@/utils/errors';
import { languageOptions } from '@/utils/languages';
import { formatBytes, stateText } from '@/utils/localAi';
import { formatNumber, t, Trans, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import styles from './LocalAi.module.scss';

const STATE_TONE = { ready: 'success', not_reachable: 'warning', model_missing: 'warning' };
const MODE_TEXT = {
  get local() { return t('localAi.modes.off'); },
  get hybrid() { return t('localAi.modes.hybrid'); },
  get ollama() { return t('localAi.modes.full'); },
};
const SPEED = {
  get fast() { return t('localAi.speed.fast'); },
  get medium() { return t('localAi.speed.medium'); },
  get slow() { return t('localAi.speed.slow'); },
};

function StatusDetails({ status }) {
  const t = useT();
  const rows = [
    [t('localAi.rows.mode'), MODE_TEXT[status.mode] ?? status.mode],
    [t('localAi.rows.address'), `${status.url}${status.local ? ` ${t('localAi.thisComputer')}` : ` ${t('localAi.notThisComputer')}`}`],
    [t('localAi.rows.version'), status.reachable ? status.version || t('localAi.unknownVersion') : '—'],
    [t('localAi.rows.model'), status.configured.smart === status.configured.fast ? status.configured.smart : t('localAi.rows.twoModels', { smart: status.configured.smart, fast: status.configured.fast })],
    [t('localAi.rows.installed'), status.models.length ? status.models.map((m) => `${m.name}${m.sizeBytes ? ` (${formatBytes(m.sizeBytes)})` : ''}`).join(', ') : status.reachable ? t('localAi.rows.noneYet') : '—'],
  ];
  return (
    <dl className={styles.dl}>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function TestBox({ ready, defaultLanguage }) {
  const t = useT();
  const [language, setLanguage] = useState(defaultLanguage === 'en' ? 'az' : defaultLanguage || 'az');
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const run = async () => {
    setRunning(true);
    setResult(null);
    try {
      setResult(await testLocalAi(language));
    } catch (error) {
      setResult({ ok: false, error: getErrorMessage(error) });
    } finally {
      setRunning(false);
    }
  };
  return (
    <div className={styles.testBox}>
      <div className={styles.testRow}>
        <Select
          label={t('localAi.test.label')}
          name="local-ai-test-language"
          value={language}
          onChange={(event) => setLanguage(event.target.value)}
          options={languageOptions().filter((o) => o.value !== 'en')}
        />
        <Button variant="secondary" icon={FlaskConical} loading={running} disabled={!ready} onClick={run}>
          {t('localAi.test.button')}
        </Button>
      </div>
      {running && <p className={styles.hint}>{t('localAi.test.firstAnswer')}</p>}
      {result && (
        <div className={styles.output} aria-live="polite">
          <p className={styles.muted}>“{result.input ?? 'Supply chain management…'}”</p>
          {result.ok ? (
            <>
              <p>{result.output}</p>
              <p className={styles.ok}>
                <CircleCheck aria-hidden="true" size={16} /> {t('localAi.test.works', { model: result.model, count: Number((result.ms / 1000).toFixed(1)) })}
              </p>
            </>
          ) : (
            <p className={styles.stale}>{result.error ?? t('localAi.test.notReady', { state: stateText(result.state) })}</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * R3-C: Account → "Local AI (free)": Ollama status, Windows setup steps, recommended models,
 * test translation. Nothing is downloaded or installed by PrepMate.
 */
export function LocalAiSettings() {
  const t = useT();
  const { user } = useAuth();
  const toast = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const fetcher = useCallback((signal) => getLocalAiStatus({ signal }), []);
  const { data: status, error, initialLoading, setData } = useFetch(fetcher);

  const refresh = async () => {
    setRefreshing(true);
    try {
      setData(await getLocalAiStatus({ refresh: true }));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setRefreshing(false);
    }
  };

  const model = status?.configured?.smart ?? 'gemma3:4b';
  const recommended = status?.recommended ?? [];

  return (
    <SettingsCard id="local-ai" titleId="local-ai-settings-title" icon={Cpu} title={t('localAi.title')} text={t('localAi.intro')}>
      <SettingBlock className={styles.card}>
        {initialLoading && <Spinner showLabel label={t('localAi.checking')} />}
        {error && !status && <Callout tone="danger">{getErrorMessage(error)}</Callout>}

        {status && (
          <>
            <div className={styles.statusRow}>
              <Badge tone={STATE_TONE[status.state] ?? 'neutral'}>{stateText(status.state)}</Badge>
              {status.state === 'ready' && status.mode === 'local' && <Badge tone="neutral">{t('localAi.installedOff')}</Badge>}
              <Button variant="ghost" size="sm" icon={RefreshCw} loading={refreshing} onClick={refresh}>
                {t('generate.checkAgain')}
              </Button>
            </div>
            {status.state === 'not_reachable' && (
              <Callout tone="info" title={t('localAi.notInstalledTitle')}>
                <p>{t('localAi.notInstalledText')}</p>
              </Callout>
            )}
            {status.state === 'model_missing' && (
              <Callout tone="warning" title={t('localAi.modelMissingTitle')}>
                <p>
                  <Trans k="localAi.modelMissingText" values={{ command: `ollama pull ${status.missing[0]}` }} />
                </p>
              </Callout>
            )}
            {status.state === 'ready' && status.mode === 'local' && (
              <Callout tone="info" title={t('localAi.readyTitle')}>
                <p>
                  <Trans k="localAi.readyText" />
                </p>
              </Callout>
            )}
            <StatusDetails status={status} />

            <div className={styles.block}>
              <h3 className={styles.subTitle}>{t('localAi.setup.title')}</h3>
              <ol className={styles.steps}>
                <li>
                  <Trans k="localAi.setup.download" />
                </li>
                <li>
                  <Trans k="localAi.setup.pull" values={{ size: formatNumber(recommended[0]?.downloadGb ?? 3.3), command: `ollama pull ${model}` }} components={{ command: <code className={styles.command} /> }} />
                </li>
                <li>
                  <Trans k="localAi.setup.check" values={{ model }} />
                </li>
                <li>
                  <Trans k="localAi.setup.env" />
                </li>
                <li><Trans k="localAi.setup.press" /></li>
              </ol>
              <p className={styles.hint}>
                <Trans k="localAi.setup.neverDownloads" />
              </p>
            </div>

            <div className={styles.block}>
              <h3 className={styles.subTitle}>{t('localAi.table.caption')}</h3>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">{t('localAi.table.model')}</th>
                      <th scope="col">{t('localAi.table.download')}</th>
                      <th scope="col">{t('localAi.table.ram')}</th>
                      <th scope="col">{t('localAi.table.speed')}</th>
                      <th scope="col">{t('localAi.table.notes')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recommended.map((m) => (
                      <tr key={m.name}>
                        <td>
                          <code>{m.name}</code>
                          {m.recommended && (
                            <>
                              {' '}
                              <Badge size="sm" tone="success">
                                {t('localAi.table.default')}
                              </Badge>
                            </>
                          )}
                          <div className={styles.muted}>{m.label}</div>
                        </td>
                        <td>{t('units.gb', { count: m.downloadGb })}</td>
                        <td>~{t('units.gb', { count: m.ramGb })}</td>
                        <td>{SPEED[m.speed] ?? m.speed}</td>
                        <td>{serverText(m.note)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className={styles.hint}>
                {t('localAi.table.slowNote')}
              </p>
            </div>

            <TestBox ready={status.state === 'ready'} defaultLanguage={user?.preferredLanguage} />
          </>
        )}
      </SettingBlock>
    </SettingsCard>
  );
}
