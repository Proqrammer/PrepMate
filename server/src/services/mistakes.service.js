import { MockExam, Question, QuestionAttempt, Topic } from '../models/index.js';
import { assertSubjectOwned } from './subject.service.js';

const MISTAKE_THRESHOLD = 6;
const RESOLVED_THRESHOLD = 8;

const promptKey = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const correctTextOf = (item) => {
  if (item.type === 'mcq' && Array.isArray(item.options) && item.correctOptionIndex != null) {
    return item.options[item.correctOptionIndex] ?? item.modelAnswer ?? '';
  }
  return item.modelAnswer ?? '';
};

const studentAnswerOf = (item) => {
  if (item.type === 'mcq' && Array.isArray(item.options) && item.selectedOptionIndex != null) {
    return item.options[item.selectedOptionIndex] ?? '';
  }
  return item.answer ?? '';
};

/**
 * Unresolved mistakes of one subject across completed mock exams and Question Bank self-checks.
 * A question enters the bank when answered below 6/10 and leaves once its latest attempt reaches 8+/10.
 */
export async function getSubjectMistakes(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  const scope = { owner: userId, subject: subjectId };
  const [mocks, attempts, bank, topics] = await Promise.all([
    MockExam.find({ ...scope, status: 'completed' }, { items: 1, completedAt: 1, updatedAt: 1 }).lean(),
    QuestionAttempt.find(scope, { question: 1, topic: 1, topicTitle: 1, type: 1, score: 1, createdAt: 1 }).lean(),
    Question.find(scope, { topic: 1, type: 1, prompt: 1, options: 1, correctOptionIndex: 1, modelAnswer: 1, explanation: 1 }).lean(),
    Topic.find(scope, { title: 1 }).lean(),
  ]);

  const bankById = new Map(bank.map((q) => [String(q._id), q]));
  const topicTitles = new Map(topics.map((t) => [String(t._id), t.title]));

  // Chronological stream of all graded answers so we know both missedCount and whether the latest attempt resolved it.
  const events = [];
  for (const mock of mocks) {
    const fallbackAt = mock.completedAt ?? mock.updatedAt ?? new Date(0);
    for (const item of mock.items ?? []) {
      if (item.score == null) continue;
      const at = item.answeredAt ?? fallbackAt;
      const qId = item.question ? String(item.question) : null;
      const key = qId ? `id:${qId}` : `p:${promptKey(item.prompt)}`;
      events.push({
        key,
        at: new Date(at).getTime(),
        score: item.score,
        questionId: qId,
        topicId: item.topic ? String(item.topic) : null,
        topicTitle: item.topicTitle || '',
        type: item.type,
        prompt: item.prompt,
        modelAnswer: correctTextOf(item),
        explanation: item.explanation || '',
        lastAnswer: studentAnswerOf(item),
      });
    }
  }

  for (const attempt of attempts) {
    const qId = attempt.question ? String(attempt.question) : null;
    if (!qId) continue;
    const q = bankById.get(qId);
    if (!q) continue;
    events.push({
      key: `id:${qId}`,
      at: new Date(attempt.createdAt ?? 0).getTime(),
      score: attempt.score,
      questionId: qId,
      topicId: q.topic ? String(q.topic) : attempt.topic ? String(attempt.topic) : null,
      topicTitle: (q.topic && topicTitles.get(String(q.topic))) || attempt.topicTitle || '',
      type: q.type,
      prompt: q.prompt,
      modelAnswer: correctTextOf(q),
      explanation: q.explanation || '',
      lastAnswer: '',
    });
  }

  events.sort((a, b) => a.at - b.at);

  const byKey = new Map();
  for (const ev of events) {
    const entry = byKey.get(ev.key) ?? {
      id: ev.questionId ?? ev.key,
      questionId: ev.questionId,
      topicId: ev.topicId,
      topicTitle: ev.topicTitle,
      type: ev.type,
      prompt: ev.prompt,
      modelAnswer: ev.modelAnswer,
      explanation: ev.explanation,
      lastAnswer: '',
      lastScore: ev.score,
      latestAt: ev.at,
      missedCount: 0,
      lastMissedAt: null,
    };

    entry.lastScore = ev.score;
    entry.latestAt = ev.at;
    if (ev.prompt) entry.prompt = ev.prompt;
    if (ev.modelAnswer) entry.modelAnswer = ev.modelAnswer;
    if (ev.explanation) entry.explanation = ev.explanation;
    if (ev.topicId) entry.topicId = ev.topicId;
    if (ev.topicTitle) entry.topicTitle = ev.topicTitle;

    if (ev.score < MISTAKE_THRESHOLD) {
      entry.missedCount += 1;
      entry.lastMissedAt = new Date(ev.at).toISOString();
      if (ev.lastAnswer) entry.lastAnswer = ev.lastAnswer;
    }
    byKey.set(ev.key, entry);
  }

  const mistakes = [...byKey.values()]
    .filter((entry) => entry.missedCount > 0 && entry.lastScore < RESOLVED_THRESHOLD)
    .map((entry) => {
      const currentQ = entry.questionId ? bankById.get(entry.questionId) : null;
      const resolvedTopicId = currentQ?.topic ? String(currentQ.topic) : entry.topicId;
      return {
        id: entry.id,
        questionId: currentQ ? String(currentQ._id) : null,
        inBank: Boolean(currentQ),
        topicId: resolvedTopicId,
        topicTitle: (resolvedTopicId && topicTitles.get(resolvedTopicId)) || entry.topicTitle,
        type: entry.type,
        prompt: currentQ?.prompt ?? entry.prompt,
        modelAnswer: currentQ ? correctTextOf(currentQ) : entry.modelAnswer,
        explanation: currentQ?.explanation || entry.explanation,
        lastAnswer: entry.lastAnswer,
        lastScore: Math.round(entry.lastScore * 10) / 10,
        missedCount: entry.missedCount,
        lastMissedAt: entry.lastMissedAt,
      };
    })
    .sort((a, b) => b.missedCount - a.missedCount || a.lastScore - b.lastScore || (b.lastMissedAt ?? '').localeCompare(a.lastMissedAt ?? ''));

  const inBankCount = mistakes.filter((m) => m.inBank).length;
  return { mistakes, total: mistakes.length, inBankCount };
}

/** Set of current Question IDs (strings) with unresolved mistakes for a subject. */
export async function getMistakeQuestionIds(userId, subjectId) {
  const { mistakes } = await getSubjectMistakes(userId, subjectId);
  return new Set(mistakes.filter((m) => m.inBank && m.questionId).map((m) => m.questionId));
}
