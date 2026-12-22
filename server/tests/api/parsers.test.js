import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import '../helpers/setup.js';
import JSZip from 'jszip';
import { buildDocx, buildPdf, buildPptx, buildZipBomb } from '../helpers/documents.js';

// Parser tests need no database.
const { extractText, SUPPORTED_TYPES } = await import('../../src/services/parsers/index.js');
const { normalizeText } = await import('../../src/services/parsers/normalize.js');
const { extractDrawingText } = await import('../../src/services/parsers/pptx.js');
const { runParserInWorker } = await import('../../src/services/parsers/runner.js');

let dir;
const writeTemp = async (name, content) => {
  const filePath = path.join(dir, name);
  await fs.writeFile(filePath, content);
  return filePath;
};

const rejectsWithCode = (promise, statusCode, code) =>
  assert.rejects(promise, (err) => {
    assert.equal(err.statusCode, statusCode);
    assert.equal(err.code, code);
    return true;
  });

describe('parsers: extractText', () => {
  before(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'prepmate-parsers-'));
  });
  after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('exposes the supported extensions from the contract', () => {
    const recordings = Object.fromEntries(['.mp3', '.m4a', '.wav', '.ogg', '.opus', '.aac', '.flac'].map((extension) => [extension, 'audio']));
    assert.deepEqual(SUPPORTED_TYPES, { '.pdf': 'pdf', '.docx': 'docx', '.pptx': 'pptx', '.txt': 'text', '.md': 'text', ...recordings });
  });

  it('reads .txt as UTF-8, strips BOM and null bytes, normalises whitespace', async () => {
    const file = await writeTemp('notes.txt', '\uFEFFMotivasiya   nəzəriyyələri\u0000\r\n\r\n\r\n\r\nMaslow\t\tHerzberg  \n');
    const result = await extractText(file, 'Notes.TXT');
    assert.equal(result.kind, 'text');
    assert.equal(result.pageCount, null);
    assert.equal(result.text, 'Motivasiya nəzəriyyələri\n\nMaslow Herzberg');
  });

  it('reads .md files as text', async () => {
    const file = await writeTemp('a.md', '# Title\n\n- point one\n- point two\n');
    const result = await extractText(file, 'a.md');
    assert.equal(result.kind, 'text');
    assert.match(result.text, /# Title\n\n- point one\n- point two/);
  });

  it('extracts paragraphs from .docx', async () => {
    const file = await writeTemp('a.docx', await buildDocx(['Resource-Based View', 'VRIN & VRIO <framework>', 'Ağ şəhər']));
    const result = await extractText(file, 'lecture.docx');
    assert.equal(result.kind, 'docx');
    assert.equal(result.pageCount, null);
    assert.match(result.text, /Resource-Based View/);
    assert.match(result.text, /VRIN & VRIO <framework>/);
    assert.match(result.text, /Ağ şəhər/);
  });

  it('extracts slides of .pptx in numeric order with notes and slide markers', async () => {
    const buffer = await buildPptx([
      { number: 10, lines: ['Third slide'] },
      { number: 2, lines: ['Second slide', 'Bullet &amp; more'], notes: ['Remember this'] },
      { number: 1, lines: ['First slide'] },
    ]);
    const result = await extractText(await writeTemp('deck.pptx', buffer), 'deck.pptx');
    assert.equal(result.kind, 'pptx');
    assert.equal(result.pageCount, 3);
    const first = result.text.indexOf('--- Slide 1 ---\nFirst slide');
    const second = result.text.indexOf('--- Slide 2 ---\nSecond slide');
    const third = result.text.indexOf('--- Slide 3 ---\nThird slide');
    assert.ok(first === 0 && second > first && third > second, result.text);
    assert.match(result.text, /Notes:\nRemember this/);
    assert.match(result.text, /Bullet &amp; more/); // text "&amp;" was escaped once more when built
    assert.doesNotMatch(result.text, /99/, 'slide number fields are skipped');
  });

  it('extracts text and page count from .pdf', async () => {
    const buffer = buildPdf([['Chapter 1: Motivation', 'Maslow hierarchy'], ['Chapter 2: Leadership']]);
    const result = await extractText(await writeTemp('book.pdf', buffer), 'book.pdf');
    assert.equal(result.kind, 'pdf');
    assert.equal(result.pageCount, 2);
    assert.match(result.text, /--- Page 1 ---\s+Chapter 1: Motivation\s+Maslow hierarchy/);
    assert.match(result.text, /Chapter 2: Leadership/);
  });

  it('rejects unsupported extensions with 415', async () => {
    const file = await writeTemp('virus.exe', 'MZ');
    await rejectsWithCode(extractText(file, 'virus.exe'), 415, 'UNSUPPORTED_FILE_TYPE');
  });

  it('rejects files without readable text with 422 EMPTY_TEXT', async () => {
    const file = await writeTemp('empty.txt', ' \n\t\u0000 \n');
    await rejectsWithCode(extractText(file, 'empty.txt'), 422, 'EMPTY_TEXT');
    const pdf = await writeTemp('blank.pdf', buildPdf([[]]));
    await rejectsWithCode(extractText(pdf, 'blank.pdf'), 422, 'EMPTY_TEXT');
    const pptx = await writeTemp('blank.pptx', await buildPptx([{ number: 1, lines: [] }]));
    await rejectsWithCode(extractText(pptx, 'blank.pptx'), 422, 'EMPTY_TEXT');
  });

  it('reports corrupt office/pdf files as 422 PARSE_FAILED', async () => {
    const docx = await writeTemp('fake.docx', 'this is not a zip file');
    await rejectsWithCode(extractText(docx, 'fake.docx'), 422, 'PARSE_FAILED');
    const pptx = await writeTemp('fake.pptx', 'not a zip either');
    await rejectsWithCode(extractText(pptx, 'fake.pptx'), 422, 'PARSE_FAILED');
  });
});

describe('parsers: helpers', () => {
  it('normalizeText truncates to the given limit', () => {
    assert.equal(normalizeText('abcdef ghij', 6), 'abcdef');
    assert.equal(normalizeText('a\n\n\n\n\nb'), 'a\n\nb');
  });

  it('normalizeText never leaves a broken surrogate pair at the cut', () => {
    const text = normalizeText('ab😀cd', 3);
    assert.equal(text, 'ab');
  });

  it('extractDrawingText decodes entities and handles line breaks', () => {
    const xml =
      '<a:p><a:r><a:t>Tom &amp; Jerry &#x2014; &lt;b&gt; &#252;</a:t></a:r><a:br/><a:r><a:t>next</a:t></a:r></a:p>' +
      '<a:p><a:r><a:t xml:space="preserve">  spaced  </a:t></a:r></a:p><a:p></a:p>';
    assert.equal(extractDrawingText(xml), 'Tom & Jerry \u2014 <b> \u00fc\nnext\nspaced');
  });
});

describe('parsers: denial-of-service protection', () => {
  const MB = 1024 * 1024;
  let bombDir;
  const writeBomb = async (name, content) => {
    const filePath = path.join(bombDir, name);
    await fs.writeFile(filePath, content);
    return filePath;
  };
  const slideXml = (body) =>
    '<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree>${body}</p:spTree></p:cSld></p:sld>`;

  before(async () => {
    bombDir = await fs.mkdtemp(path.join(os.tmpdir(), 'prepmate-dos-'));
  });
  after(async () => {
    await fs.rm(bombDir, { recursive: true, force: true });
  });

  it('extractDrawingText stays linear on unclosed or unbalanced tags', () => {
    for (const hostile of ['<a:p>x', '<a:fld>x', '<a:p><a:t>x', '<a:t>x</a:p>', '<a:p x', '<a:p><a:br']) {
      const started = Date.now();
      extractDrawingText(hostile.repeat(100_000));
      assert.ok(Date.now() - started < 1000, `"${hostile}" x 100000 took ${Date.now() - started} ms`);
    }
  });

  it('parses a pptx with 100000 unclosed paragraphs in under 2 s and keeps the readable slides', async () => {
    const zip = new JSZip();
    zip.file('ppt/slides/slide1.xml', slideXml('<a:p>x'.repeat(100_000)));
    zip.file('ppt/slides/slide2.xml', slideXml('<p:sp><p:txBody><a:p><a:r><a:t>Real content</a:t></a:r></a:p></p:txBody></p:sp>'));
    zip.file('ppt/slides/_rels/slide1.xml.rels', '<Relationships><Relationship Type="x'.repeat(50_000));
    const file = await writeBomb('unclosed.pptx', await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
    const started = Date.now();
    const result = await extractText(file, 'unclosed.pptx');
    assert.ok(Date.now() - started < 2000, `took ${Date.now() - started} ms`);
    assert.equal(result.pageCount, 2);
    assert.match(result.text, /--- Slide 2 ---\nReal content/);
  });

  it('rejects a pptx zip bomb (200 MB slide) with 422 FILE_TOO_COMPLEX before inflating it', async () => {
    const file = await writeBomb('bomb.pptx', await buildZipBomb({ name: 'ppt/slides/slide1.xml', size: 200 * MB }));
    assert.ok((await fs.stat(file)).size < 2 * MB, 'the bomb itself is small');
    const rssBefore = process.memoryUsage().rss;
    const started = Date.now();
    await rejectsWithCode(extractText(file, 'bomb.pptx'), 422, 'FILE_TOO_COMPLEX');
    assert.ok(Date.now() - started < 5000, `took ${Date.now() - started} ms`);
    const growthMb = (process.memoryUsage().rss - rssBefore) / MB;
    assert.ok(growthMb < 150, `memory grew by ${growthMb.toFixed(0)} MB`);
  });

  it('rejects a zip bomb that lies about its size while inflating, without large memory growth', async () => {
    const buffer = await buildZipBomb({ name: 'ppt/slides/slide1.xml', size: 200 * MB, declaredSize: 1000 });
    const file = await writeBomb('liar.pptx', buffer);
    const rssBefore = process.memoryUsage().rss;
    await rejectsWithCode(extractText(file, 'liar.pptx'), 422, 'FILE_TOO_COMPLEX');
    const growthMb = (process.memoryUsage().rss - rssBefore) / MB;
    assert.ok(growthMb < 250, `memory grew by ${growthMb.toFixed(0)} MB`);
  });

  it('rejects a docx zip bomb with 422 FILE_TOO_COMPLEX before mammoth runs', async () => {
    const file = await writeBomb('bomb.docx', await buildZipBomb({ name: 'word/document.xml', size: 200 * MB }));
    await rejectsWithCode(extractText(file, 'bomb.docx'), 422, 'FILE_TOO_COMPLEX');
  });

  it('terminates a parser that exceeds its time limit with 422 FILE_TOO_COMPLEX', async () => {
    const file = await writeBomb('slow.txt', 'some text');
    await rejectsWithCode(runParserInWorker('text', file, { timeoutMs: 1 }), 422, 'FILE_TOO_COMPLEX');
  });

  it('reports a parser that runs out of memory as 422 FILE_TOO_COMPLEX', async () => {
    const file = await writeBomb('huge.txt', 'word '.repeat(8 * MB));
    await rejectsWithCode(runParserInWorker('text', file, { maxMemoryMb: 8 }), 422, 'FILE_TOO_COMPLEX');
  });
});
