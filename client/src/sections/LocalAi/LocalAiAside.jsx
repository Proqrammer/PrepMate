import { useLocalAi } from '@/hooks/useLocalAi';
import { LocalAiSubjectPanel } from './LocalAiSubjectPanel';
import styles from './LocalAi.module.scss';

/**
 * R3-C: compact local-AI card under the study-pack panel. Reloads when the generation job changes
 * status, so "Translating with local AI (3/15)" appears right after the pack is ready.
 */
export function LocalAiAside({ subjectId, jobStatus }) {
  const localAi = useLocalAi(subjectId, { refreshKey: jobStatus });
  return <LocalAiSubjectPanel localAi={localAi} compact className={styles.asideGap} />;
}
