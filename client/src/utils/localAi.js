/** R3-C helpers for the optional local AI (pure, unit-tested). */
import { t } from '../i18n/core.js';


export const ACTIVE_RUN_STATUSES = ['queued', 'running'];
export const isRunActive = (run) => Boolean(run && ACTIVE_RUN_STATUSES.includes(run.status));

/** Index translations by topic id. */
export const translationMap = (translations = []) => new Map(translations.map((t) => [t.topicId, t]));

/** "təchizat zənciri (supply chain)" — the English term stays in parentheses. */
export const termLabel = ({ term, translatedTerm }) => (translatedTerm ? `${translatedTerm} (${term})` : term);

/**
 * The topic as shown in the "Translated" view: translated text where the local AI wrote it,
 * the original where it did not (or when a list no longer matches, e.g. after an edit).
 * Returns the topic unchanged when there is nothing translated.
 */
export function applyTranslation(topic, translation) {
  if (!translation || (!translation.has?.text && !translation.has?.terms)) return topic;
  const shown = { ...topic, translated: true, translationStale: Boolean(translation.stale?.text || translation.stale?.terms) };
  if (translation.has?.text) {
    shown.title = translation.title || topic.title;
    shown.summary = translation.summary || topic.summary;
    shown.explanation = translation.explanation || topic.explanation;
    if (translation.keyPoints?.length === (topic.keyPoints?.length ?? 0)) shown.keyPoints = translation.keyPoints;
  }
  if (translation.has?.terms && translation.keyTerms?.length) {
    const byTerm = new Map(translation.keyTerms.map((t) => [t.term.toLocaleLowerCase(), t]));
    shown.keyTerms = (topic.keyTerms ?? []).map((kt) => {
      const tr = byTerm.get(kt.term.toLocaleLowerCase());
      return tr ? { term: termLabel(tr), definition: tr.definition || kt.definition } : kt;
    });
  }
  return shown;
}

/** Progress (0–100) of a run, null when unknown (queued). */
export const runPercent = (run) => (run && run.total ? Math.round((Math.min(run.done, run.total) / run.total) * 100) : null);

const STATE_TEXT = {
  get ready() { return t('localAi.state.ready'); },
  get not_reachable() { return t('localAi.state.notReachable'); },
  get model_missing() { return t('localAi.state.modelMissing'); },
  get off() { return t('localAi.state.off'); },
};
export const stateText = (state) => STATE_TEXT[state] ?? state;

export const formatBytes = (bytes) => (Number.isFinite(bytes) ? t('units.gb', { count: Number((bytes / 1024 ** 3).toFixed(1)) }) : '');
