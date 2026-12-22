import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCardDrafts,
  mcqCardText,
  normalizeKey,
  openCardText,
  packFingerprint,
  questionKey,
  termKey,
} from '../../src/services/flashcards/sources.js';
import { fileStem, toAnkiField, toAnkiTag, toAnkiText, toCsvCell, toCsvText } from '../../src/services/flashcards/export.js';

const topics = [
  {
    _id: 't2',
    order: 1,
    title: 'Motivation theories',
    keyTerms: [{ term: 'Hygiene factors', definition: 'Conditions that prevent dissatisfaction.' }],
  },
  {
    _id: 't1',
    order: 0,
    title: 'Organisational culture',
    keyTerms: [
      { term: 'Culture', definition: 'Shared values and beliefs.' },
      { term: '  culture! ', definition: 'Duplicate in another form.' },
    ],
  },
];
const questions = [
  {
    _id: 'q1',
    topic: 't1',
    type: 'mcq',
    prompt: 'Which term means shared values?',
    options: ['Culture.', 'Structure', 'Power'],
    correctOptionIndex: 0,
    explanation: 'Culture is about shared values.',
  },
  { _id: 'q2', topic: 't2', type: 'open', prompt: 'Explain Herzberg’s theory.', modelAnswer: 'Two factors…' },
  { _id: 'q3', topic: 'gone', type: 'open', prompt: 'Orphan question?', modelAnswer: 'Answer' },
  { _id: 'q4', topic: 't2', type: 'open', prompt: 'No answer here', modelAnswer: '', explanation: '' },
];

describe('flashcard sources', () => {
  it('normalises keys so cosmetic changes keep the same card', () => {
    assert.equal(normalizeKey('  Culture! '), 'culture');
    assert.equal(termKey('Hygiene  Factors'), termKey('hygiene factors.'));
    assert.equal(questionKey({ type: 'open', prompt: 'Explain X.' }), questionKey({ type: 'open', prompt: 'explain x' }));
    assert.notEqual(questionKey({ type: 'open', prompt: 'Explain X' }), questionKey({ type: 'mcq', prompt: 'Explain X' }));
  });

  it('builds term and question cards in course order, deduplicated', () => {
    const drafts = buildCardDrafts(topics, questions);
    assert.deepEqual(
      drafts.map((d) => d.front.split('\n')[0]),
      ['Culture', 'Hygiene factors', 'Which term means shared values?', 'Explain Herzberg’s theory.', 'Orphan question?'],
    );
    const sorted = [...drafts].sort((a, b) => a.position - b.position);
    assert.ok(sorted[0].position < sorted[1].position);
    const culture = drafts.find((d) => d.front === 'Culture');
    assert.equal(culture.back, 'Shared values and beliefs.');
    assert.equal(culture.topicTitle, 'Organisational culture');
    assert.equal(culture.kind, 'term');
    const orphan = drafts.find((d) => d.front === 'Orphan question?');
    assert.equal(orphan.topic, null);
    assert.equal(orphan.topicTitle, '');
    assert.ok(!drafts.some((d) => d.front === 'No answer here'), 'cards need a back');
  });

  it('orders a topic’s terms before its questions and topics by their order', () => {
    const sorted = buildCardDrafts(topics, questions).sort((a, b) => a.position - b.position);
    assert.deepEqual(
      sorted.map((d) => `${d.topicTitle}:${d.kind}`),
      [
        'Organisational culture:term',
        'Organisational culture:question',
        'Motivation theories:term',
        'Motivation theories:question',
        ':question',
      ],
    );
  });

  it('formats MCQ and open question cards', () => {
    assert.deepEqual(mcqCardText(questions[0]), {
      front: 'Which term means shared values?\n\nA) Culture.\nB) Structure\nC) Power',
      back: 'A) Culture\n\nCulture is about shared values.',
    });
    assert.deepEqual(openCardText(questions[1]), { front: 'Explain Herzberg’s theory.', back: 'Two factors…' });
    assert.equal(openCardText({ prompt: 'Q', modelAnswer: '', explanation: 'Because' }).back, 'Because');
  });

  it('fingerprint changes when content is replaced or edited, not when order of rows changes', () => {
    const a = [{ _id: 'a', updatedAt: new Date(1) }];
    const q = [{ _id: 'x', updatedAt: new Date(2) }, { _id: 'y', updatedAt: new Date(3) }];
    assert.equal(packFingerprint(a, q), packFingerprint(a, [...q].reverse()));
    assert.notEqual(packFingerprint(a, q), packFingerprint([{ _id: 'b', updatedAt: new Date(1) }], q));
    assert.notEqual(packFingerprint(a, q), packFingerprint([{ _id: 'a', updatedAt: new Date(5) }], q));
    assert.notEqual(packFingerprint(a, q), packFingerprint(a, q.slice(1)));
  });
});

describe('flashcard export', () => {
  const cards = [
    {
      front: 'What is <culture> & "values"?',
      back: 'Line one\nLine\ttwo',
      topicTitle: 'Organisational culture',
      source: { kind: 'term' },
    },
    { front: 'Q?', back: 'A', topicTitle: '', source: { kind: 'question' }, questionType: 'mcq', leech: true },
  ];

  it('escapes HTML and converts line breaks for Anki', () => {
    assert.equal(toAnkiField('a < b & "c"\nd\te'), 'a &lt; b &amp; &quot;c&quot;<br>d e');
  });

  it('makes tags without spaces', () => {
    assert.equal(toAnkiTag('  Business Design: Methodology (BDM) '), 'Business_Design_Methodology_BDM');
    assert.equal(toAnkiTag('İşletmə   idarəetməsi'), 'İşletmə_idarəetməsi');
    assert.equal(toAnkiTag('a::b'), 'a_b');
  });

  it('writes an Anki-importable file with headers', () => {
    const text = toAnkiText(cards, { deckName: 'PrepMate', subjectName: 'Org Behaviour' });
    const lines = text.trimEnd().split('\n');
    assert.deepEqual(lines.slice(0, 5), [
      '#separator:tab',
      '#html:true',
      '#columns:Front\tBack\tTags',
      '#tags column:3',
      '#deck:PrepMate::Org Behaviour',
    ]);
    const [front, back, tags] = lines[5].split('\t');
    assert.equal(front, 'What is &lt;culture&gt; &amp; &quot;values&quot;?');
    assert.equal(back, 'Line one<br>Line two<br><br><small>Organisational culture</small>');
    assert.equal(tags, 'PrepMate PrepMate::Org_Behaviour PrepMate::Org_Behaviour::Organisational_culture key-term');
    assert.equal(lines[6].split('\t')[2], 'PrepMate PrepMate::Org_Behaviour mcq leech');
    assert.equal(lines.length, 7);
    for (const line of lines.slice(5)) assert.equal(line.split('\t').length, 3);
  });

  it('can put every subject in its own sub-deck', () => {
    const text = toAnkiText(
      cards.map((c, i) => ({ ...c, subjectName: i ? 'Banking::Intl' : 'Org' })),
      { deckName: 'PrepMate', deckColumn: true },
    );
    const lines = text.trimEnd().split('\n');
    assert.equal(lines[2], '#columns:Front\tBack\tTags\tDeck');
    assert.equal(lines[4], '#deck column:4');
    assert.equal(lines[5].split('\t')[3], 'PrepMate::Org');
    assert.equal(lines[6].split('\t')[3], 'PrepMate::Banking:Intl');
  });

  it('writes RFC 4180 CSV with a BOM and guards against formula injection', () => {
    assert.equal(toCsvCell('plain'), 'plain');
    assert.equal(toCsvCell('a,b'), '"a,b"');
    assert.equal(toCsvCell('say "hi"'), '"say ""hi"""');
    assert.equal(toCsvCell('=SUM(A1)'), "'=SUM(A1)");
    assert.equal(toCsvCell('-5'), "'-5");
    assert.equal(toCsvCell(null), '');
    const text = toCsvText(cards, { subjectName: 'Org' });
    assert.ok(text.startsWith('\uFEFFfront,back,subject,topic,type,state,due,interval_days,ease,reviews,lapses,suspended\r\n'));
    assert.ok(text.includes('"Line one\nLine\ttwo"'));
    assert.ok(text.includes(',Org,Organisational culture,key-term,new,,0,,0,0,no\r\n'));
  });

  it('builds safe file names', () => {
    assert.equal(fileStem('Işletmə / Banking: 2026'), 'Isletm-Banking-2026');
    assert.equal(fileStem('???'), 'flashcards');
  });
});
