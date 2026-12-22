/**
 * The local engine's synchronous entry point (runs inside a worker thread in production).
 * No network, no AI: classic NLP/IR over the student's own materials.
 */
import { analyzeCorpus } from './analyze.js';
import { normalizeLanguage } from '../ai/languages.js';
import { buildTopicNotes } from './notes.js';
import { buildTopicQuestions } from './questions.js';

/**
 * @param {{ materials: Array<{ id, originalName, text }>, language?: string,
 *           parts?: { notes?: boolean, questions?: boolean }, maxTopics?: number,
 *           existingTopics?: Array<object>|null, onProgress?: (phase: string, fraction: number) => void }} input
 * @returns {{ topics: Array<object>, questionsByTopicIndex: Array<Array<object>>, language: string }}
 */
export function generatePackSync({ materials, language = 'en', parts = { notes: true, questions: true }, maxTopics = 15, existingTopics = null, onProgress = () => {} }) {
  const lang = normalizeLanguage(language);
  const usable = (materials ?? []).filter((m) => m && typeof m.text === 'string' && m.text.trim());
  if (!usable.length) return { topics: [], questionsByTopicIndex: [], language: lang };
  const reuse = !parts.notes && Array.isArray(existingTopics) && existingTopics.length ? existingTopics : null;
  const analysis = analyzeCorpus(usable, { maxTopics: Math.max(1, maxTopics), existingTopics: reuse, onProgress });

  const topics = [];
  const notesByTopic = [];
  analysis.topics.forEach((topic, i) => {
    const notes = buildTopicNotes(topic, analysis, lang);
    notesByTopic.push(notes);
    if (!reuse) {
      topics.push({
        title: notes.title,
        summary: notes.summary,
        explanation: notes.explanation,
        keyPoints: notes.keyPoints,
        keyTerms: notes.keyTerms,
        examples: notes.examples,
        isSupplementary: false,
        missingInfo: notes.missingInfo,
        sources: notes.sources,
        sourceMaterials: [...new Set(topic.materialIndexes.map((mi) => String(usable[mi]?.id ?? '')).filter(Boolean))],
      });
    }
    onProgress('notes', (i + 1) / analysis.topics.length);
  });

  analysis.keyTermPool = notesByTopic.flatMap((n, ti) => n.keyTermsDetailed.map((k) => ({ ...k, topic: ti })));
  analysis.globalPhrases = [...analysis.phraseIndex.values()]
    .filter((e) => e.valid && (e.words >= 2 || e.acronymOf || e.properNoun))
    .sort((a, b) => b.globalScore - a.globalScore)
    .slice(0, 60);

  const questionsByTopicIndex = [];
  if (parts.questions) {
    analysis.topics.forEach((topic, i) => {
      questionsByTopicIndex.push(buildTopicQuestions(topic, notesByTopic[i], analysis, lang));
      onProgress('questions', (i + 1) / analysis.topics.length);
    });
  }
  return { topics, questionsByTopicIndex, language: lang, existingIds: reuse ? analysis.topics.map((t) => t.existingId) : null };
}
