/**
 * Builds a Markdown study-notes document for a subject (feature #9a, "Download as Markdown").
 * Pure: receives plain objects, returns a string. Hidden items are not exported (topics already
 * hold only the visible lists); the student's own items, notes and highlights are.
 */
const LETTERS = 'ABCDEFGHIJ';

/** One line of plain text: no line breaks, no leading Markdown block syntax. */
const inline = (text) =>
  String(text ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .trim();

const heading = (level, text) => `${'#'.repeat(level)} ${inline(text).replace(/^#+\s*/, '')}`;
const quote = (text) =>
  String(text ?? '')
    .trim()
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n');

/** Topic Markdown sits under "## n. Topic": its own headings move down two levels. */
const demoteHeadings = (markdown) =>
  String(markdown ?? '').replace(/^(#{1,6})(?=\s)/gm, (hashes) => '#'.repeat(Math.min(6, hashes.length + 2)));

const formatDate = (date) => (date ? new Date(date).toISOString().slice(0, 10) : null);

/**
 * @param {{ subject: { name, examDate? }, topics: object[], notesByTopic?: Map<string, { body, highlights }>,
 *   questionsByTopic?: Map<string, object[]>, examQuestions?: object[], options: { glossary, questions, answers,
 *   examQuestions, personal }, generatedAt?: Date }} input
 */
export function buildSubjectMarkdown({ subject, topics, notesByTopic = new Map(), questionsByTopic = new Map(), examQuestions = [], options, generatedAt = new Date() }) {
  const out = [];
  out.push(heading(1, subject.name));
  const meta = [`Study notes exported from PrepMate on ${formatDate(generatedAt)}`];
  if (subject.examDate) meta.push(`exam date ${formatDate(subject.examDate)}`);
  out.push(`_${meta.join(' · ')}_`);
  out.push('');
  if (topics.length > 1) {
    out.push(heading(2, 'Contents'));
    topics.forEach((topic, i) => out.push(`${i + 1}. ${inline(topic.title)}`));
    out.push('');
  }

  topics.forEach((topic, i) => {
    const id = String(topic._id ?? topic.id);
    out.push('---', '');
    out.push(heading(2, `${i + 1}. ${topic.title}`));
    if (topic.summary) out.push('', `**${inline(topic.summary)}**`);
    if (topic.isSupplementary || topic.missingInfo) {
      out.push('', quote(`**Note:** ${topic.isSupplementary ? 'Most of this topic was not found in your materials. ' : ''}${inline(topic.missingInfo)}`));
    }
    if (topic.explanation) out.push('', demoteHeadings(topic.explanation.trim()));
    if (topic.keyPoints?.length) {
      out.push('', heading(3, 'Key points'), '');
      topic.keyPoints.forEach((p) => out.push(`- ${inline(p)}`));
    }
    if (topic.examples?.length) {
      out.push('', heading(3, 'Examples'), '');
      topic.examples.forEach((e) => out.push(`- ${inline(e)}`));
    }
    if (topic.keyTerms?.length) {
      out.push('', heading(3, 'Key terms'), '');
      topic.keyTerms.forEach((t) => out.push(`- **${inline(t.term)}** — ${inline(t.definition)}`));
    }
    const note = options.personal ? notesByTopic.get(id) : null;
    if (note && (note.body?.trim() || note.highlights?.length)) {
      out.push('', heading(3, 'My notes'));
      if (note.body?.trim()) out.push('', demoteHeadings(note.body.trim()));
      if (note.highlights?.length) {
        out.push('', '**My highlights**', '');
        note.highlights.forEach((h) => out.push(`- “${inline(h.exact)}”`));
      }
    }
    const questions = options.questions ? questionsByTopic.get(id) ?? [] : [];
    if (questions.length) {
      out.push('', heading(3, 'Practice questions'), '');
      questions.forEach((q, qi) => {
        out.push(`${qi + 1}. ${inline(q.prompt)}`);
        if (q.type === 'mcq') {
          q.options.forEach((option, oi) => out.push(`   - ${LETTERS[oi] ?? oi + 1}) ${inline(option)}`));
          if (options.answers && Number.isInteger(q.correctOptionIndex)) {
            out.push(`   - **Answer:** ${LETTERS[q.correctOptionIndex]}) ${inline(q.options[q.correctOptionIndex])}`);
          }
        } else if (options.answers && q.modelAnswer) {
          out.push(`   - **Model answer:** ${inline(q.modelAnswer)}`);
        }
      });
    }
    out.push('');
  });

  if (options.glossary) {
    const terms = new Map();
    for (const topic of topics) {
      for (const t of topic.keyTerms ?? []) {
        const key = inline(t.term).toLowerCase();
        if (key && !terms.has(key)) terms.set(key, t);
      }
    }
    if (terms.size) {
      out.push('---', '', heading(2, 'Glossary'), '');
      [...terms.values()]
        .sort((a, b) => a.term.localeCompare(b.term))
        .forEach((t) => out.push(`- **${inline(t.term)}** — ${inline(t.definition)}`));
      out.push('');
    }
  }

  if (options.examQuestions && examQuestions.length) {
    out.push('---', '', heading(2, 'Exam questions — answer outlines'), '');
    examQuestions.forEach((q, i) => {
      out.push(heading(3, `${i + 1}. ${q.text}`));
      (q.parts ?? []).forEach((part) => out.push(`- ${inline(part)}`));
      const outline = q.outline ?? {};
      if (outline.keyTerms?.length) {
        out.push('', '**Key terms**', '');
        outline.keyTerms.forEach((t) => out.push(`- **${inline(t.term)}** — ${inline(t.definition)}`));
      }
      if (outline.points?.length) {
        out.push('', '**Outline**', '');
        outline.points.forEach((p) => out.push(`- ${inline(p.text)}${p.source ? ` _(${inline(p.source)})_` : ''}`));
      }
      if (!outline.points?.length && !outline.keyTerms?.length) out.push('', '_No strong match in your materials._');
      out.push('');
    });
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
