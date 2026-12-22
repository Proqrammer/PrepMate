/** Finding the slides that answer a question. All texts here are invented. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { matchExamQuestions, matchExamQuestionsByMeaning } from '../../src/services/examQuestions/engine.js';
import { normalizeTerms } from '../../src/services/examQuestions/lexicon.js';
import { buildPassages } from '../../src/services/examQuestions/passages.js';
import { planList } from '../../src/services/examQuestions/relist.js';
import { fuseRankings } from '../../src/services/examQuestions/retrieval.js';
import { runExamMatching } from '../../src/services/examQuestions/runner.js';
import { modelInstalled } from '../../src/services/matching/model.js';
import { passageText, similarities, trimVectors } from '../../src/services/matching/semantic.js';

const deck = (slides) => slides.map((s, i) => `--- Slide ${i + 1} ---\n${s}`).join('\n\n');
const file = (id, originalName, slides) => ({ id: id.repeat(24), originalName, text: deck(slides) });
const slidesOf = (r) => r.outline.points.map((p) => Number(/slide (\d+)$/.exec(p.source)?.[1]));
const match = (materials, ...questions) =>
  matchExamQuestions({ topics: [], materials, questions: questions.map((q) => (typeof q === 'string' ? { text: q, parts: [] } : q)) });

const BEES = file('a', 'bees.pptx', [
  'Beekeeping\nAn introduction to keeping honey bees',
  'What is beekeeping?\n- Beekeeping is the care of honey bee colonies by people.\n- Beekeeping needs calm hands and a sheltered place.',
  'Life in the hive\n- Worker bees clean the cells, feed the brood and guard the entrance.\n- The queen lays up to two thousand eggs a day in early summer.\n- Drones leave the hive only to mate.',
  'The Marlow Hive Model\n- Movable frames let the keeper inspect the brood without breaking the comb.\n- A narrow entrance keeps wasps out during late summer.\n- The roof space holds a feeder for cold weeks.',
  'Swarming\n- A crowded hive prepares to swarm when the queen has no room to lay.\n- Keepers prevent swarming by adding frames early in spring.\n- A swarm without a nest site survives only a few days.',
  'Varroa mites\n- Varroa mites weaken the brood and carry viruses between colonies.\n- Keepers count fallen mites on a board before they choose a treatment.',
  'Honey harvest\n- Honey is ready when most of the cells are closed with wax.\n- Warm frames release honey faster in the extractor.',
  'Brood chamber\n- A brood chamber is the lowest box of the hive, where the queen lays her eggs.\n- Keepers open the brood chamber only on warm days.',
  'Discussion\n- Discuss in pairs how swarming could be prevented.\n- Which hive would you choose?',
]);

const AZ = file('b', 'cay.pptx', [
  'Çayçılıq\nÇay bitkisinin becərilməsi haqqında mühazirə',
  'Çay kolunun əkilməsi\n- Çay kolu turş və rütubətli torpaqda daha yaxşı böyüyür.\n- Şitillər yazın əvvəlində cərgələrlə əkilir və kölgədə saxlanılır.',
  'Yarpaqların qurudulması\n- Yarpaqların qurudulması isti hava axını ilə aparılır və ətri qoruyur.\n- Qurudulma zamanı yarpağın rütubəti üç faizə qədər azalır.\n- Çox isti hava yarpağın dadını acı edir.',
  'Məhsulun saxlanılması\n- Hazır çay quru və qaranlıq anbarda taxta qutularda saxlanılır.',
]);

const LT = file('c', 'duona.pptx', [
  'Duonos kepimas\nPaskaita apie ruginės duonos gamybą',
  'Raugo paruošimas\n- Raugas ruošiamas iš ruginių miltų ir šilto vandens per tris paras.\n- Raugas suteikia duonai rūgštų skonį ir ilgesnį šviežumą.\n- Per šaltas raugas rūgsta lėtai ir duona lieka tanki.',
  'Kepimo temperatūra\n- Krosnis pirmiausia įkaitinama iki aukštos temperatūros, kad susidarytų pluta.\n- Vėliau temperatūra mažinama ir duona kepama dar valandą.',
  'Duonos laikymas\n- Iškepta duona laikoma medinėje dėžėje ir uždengiama linine drobe.',
]);

describe('exam questions: finding the right slides', () => {
  it('goes to the slide of the thing the question names', () => {
    const [model, mites, swarm] = match(
      [BEES],
      'How does the Marlow Hive Model help the keeper?',
      'Why are varroa mites dangerous for a colony?',
      'How can keepers prevent swarming?',
    );
    assert.equal(slidesOf(model)[0], 4);
    assert.equal(slidesOf(mites)[0], 6);
    assert.equal(slidesOf(swarm)[0], 5);
    for (const r of [model, mites, swarm]) assert.notEqual(r.matchStrength, 'none');
    assert.equal(model.matchStrength, 'strong');
    assert.ok(model.outline.points.length >= 3 && model.outline.points.length <= 7);
  });

  it('gives no outline when the slides do not cover the question', () => {
    const results = match([BEES], 'Explain the Hartley theory of monetary inflation.', 'What is photosynthesis and which pigments take part in it?');
    for (const r of results) {
      assert.equal(r.matchStrength, 'none');
      assert.deepEqual(r.outline, { keyTerms: [], points: [], sources: [] });
    }
  });

  it('defines only what the question asks to define', () => {
    const [asked, other] = match([BEES], 'What is a brood chamber?', 'How can keepers prevent swarming?');
    assert.ok(asked.outline.points.some((p) => p.kind === 'definition' && /lowest box of the hive/.test(p.text)));
    assert.ok(!other.outline.points.some((p) => p.kind === 'definition'));
  });

  it('never uses tasks and questions from the slides as ideas, and no idea twice', () => {
    const twice = { ...BEES, id: 'd'.repeat(24), originalName: 'bees-copy.pptx' };
    const [r] = match([BEES, twice], 'How can keepers prevent swarming?');
    assert.ok(r.outline.points.every((p) => !/Discuss|\?/.test(p.text)));
    assert.equal(new Set(r.outline.points.map((p) => p.text)).size, r.outline.points.length);
  });

  it('uses the tasks under a heading', () => {
    const [r] = match([BEES], { text: 'Life in the hive', parts: ['Describe the work of worker bees.', 'Explain the role of drones.'] });
    assert.ok(r.outline.points.some((p) => /Worker bees/.test(p.text)));
    assert.ok(r.outline.points.some((p) => /Drones/.test(p.text)));
  });

  it('works in Azerbaijani', () => {
    const [dry, none] = match([AZ], 'Çay yarpaqlarının qurudulması necə aparılır?', 'Bank sistemində faiz dərəcəsi necə müəyyən edilir?');
    assert.equal(slidesOf(dry)[0], 3);
    assert.notEqual(dry.matchStrength, 'none');
    assert.equal(none.matchStrength, 'none');
    assert.equal(none.outline.points.length, 0);
  });

  it('works in Lithuanian', () => {
    const [sour, none] = match([LT], 'Kaip ruošiamas raugas ir ką jis suteikia duonai?', 'Paaiškinkite infliacijos priežastis ir pinigų politiką.');
    assert.equal(slidesOf(sour)[0], 2);
    assert.notEqual(sour.matchStrength, 'none');
    assert.equal(none.matchStrength, 'none');
    assert.equal(none.outline.points.length, 0);
  });

  it('keeps the letter of "Theory X" and "“Y” theory"', () => {
    assert.equal(normalizeTerms('Theory X'), 'Theory letterxq');
    assert.equal(normalizeTerms('“Y” theory'), 'letteryq theory');
    assert.equal(normalizeTerms('Type A people'), 'Type letteraq people');
    assert.equal(normalizeTerms('A theory of bees'), 'A theory of bees');
  });
});

describe('exam questions: the optional search model', () => {
  const input = { topics: [], materials: [BEES], practiceQuestions: [], questions: [{ text: 'How can keepers prevent swarming?', parts: [] }] };
  /** A stand-in for the model: texts about the same word get the same direction. */
  const words = ['swarm', 'mite', 'honey', 'frame'];
  const embed = async (texts) =>
    texts.map((t) => {
      const v = Float32Array.from([0.01, ...words.map((w) => (t.toLowerCase().includes(w) ? 1 : 0))]);
      const length = Math.hypot(...v);
      return v.map((x) => x / length);
    });

  it('joins both rankings by place', () => {
    const [both, wordsOnly, meaningOnly, last] = fuseRankings([3, 2, 0, 0], [0.9, 0.1, 0.8, 0]);
    assert.equal(both, 1);
    assert.ok(both > wordsOnly && wordsOnly > last && meaningOnly > last);
  });

  it('is used when it answers and ignored when it fails or takes too long', async () => {
    const alone = matchExamQuestions(input);
    const calls = [];
    const together = await matchExamQuestionsByMeaning(input, (passages, questions) => {
      calls.push(passages.length);
      return similarities({ passages, questions, embed });
    });
    assert.equal(calls.length, 1);
    assert.equal(slidesOf(together[0])[0], 5);
    assert.deepEqual(await matchExamQuestionsByMeaning(input, async () => null), alone);
    assert.deepEqual(await matchExamQuestionsByMeaning(input, async () => Promise.reject(new Error('no model'))), alone);
  });

  it('stops at the time limit and does not read a slide twice', async () => {
    const passages = buildPassages([BEES], 'en');
    const { questions } = input;
    let clock = 0;
    assert.equal(await similarities({ passages, questions, embed, timeLimitMs: 5, now: () => (clock += 10) }), null);
    const vectors = new Map();
    await similarities({ passages, questions, embed, vectors });
    const again = await similarities({ passages, questions, vectors, embed: async () => assert.fail('already known') });
    assert.equal(again[0].length, passages.length);
    assert.match(passageText(passages[4]), /^passage: Swarming/);
    trimVectors(vectors, 3);
    assert.equal(vectors.size, 3);
  });

  it('works without the model files', async () => {
    assert.equal(modelInstalled(path.join('no', 'such', 'folder')), false);
    const before = process.env.MODELS_DIR;
    process.env.MODELS_DIR = path.join('no', 'such', 'folder');
    try {
      assert.deepEqual(await runExamMatching(input, { semantic: true }), matchExamQuestions(input));
    } finally {
      if (before === undefined) delete process.env.MODELS_DIR;
      else process.env.MODELS_DIR = before;
    }
  });
});

describe('exam questions: reading a list again', () => {
  const stored = [
    { _id: 'q1', text: 'What is a swarm?', parts: [], recall: { state: 'once' }, origin: 'own' },
    { _id: 'q2', text: 'What do drones do?', parts: [] },
  ];

  it('keeps the record of a question with the same text, so its progress and attempts stay linked', () => {
    const { items, gone, added } = planList([{ text: 'What is honey?', parts: [] }, { text: 'What is a  swarm?', parts: [] }], { previous: stored });
    assert.deepEqual(items.map((x) => x.same?._id ?? null), [null, 'q1']);
    assert.equal(items[1].same, stored[0]);
    assert.deepEqual(gone.map((q) => q._id), ['q2']);
    assert.equal(added, 1);
  });

  it('takes the question over when the same list is uploaded as a new file', () => {
    const { items, gone, added } = planList([{ text: 'What do drones do?', parts: [] }], { elsewhere: stored });
    assert.equal(items[0].same._id, 'q2');
    assert.deepEqual(gone, []);
    assert.equal(added, 0);
  });

  it('uses a stored question only once', () => {
    const twice = [{ text: 'What is a swarm?', parts: [] }, { text: 'What is a swarm?', parts: [] }];
    const { items } = planList(twice, { previous: stored });
    assert.deepEqual(items.map((x) => x.same?._id ?? null), ['q1', null]);
  });
});
