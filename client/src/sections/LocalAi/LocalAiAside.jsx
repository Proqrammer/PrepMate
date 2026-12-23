import { useLocalAi } from '@/hooks/useLocalAi';
import { LocalAiSubjectPanel } from './LocalAiSubjectPanel';

/**
 * R3-C: local-AI row under the study pack. Reloads when the generation job changes
 * status, so "Translating with local AI (3/15)" appears right after the pack is ready.
 */
export function LocalAiAside({ subjectId, jobStatus }) {
  const localAi = useLocalAi(subjectId, { refreshKey: jobStatus });
  return <LocalAiSubjectPanel localAi={localAi} collapsible />;
}
