# PrepMate — Architecture Contract (source of truth for all agents)

PrepMate lets university students (first target: Klaipėda University) upload their course
materials (PDF, DOCX, PPTX, TXT, MD) per subject. The app extracts the text and generates an
exam-prep pack. By default this is done by PrepMate's own **free local engine** (classic text
analysis on the server: no AI service, no API key, no costs). Claude, OpenAI or Gemini can be
used instead only when `AI_PROVIDER` is set to them explicitly (paid APIs, the owner's own key):

- topic-by-topic study notes in simple language (chosen explanation language, English academic
  terms kept in parentheses), key points, key terms (glossary), examples
- clear marking of content that is NOT in the uploaded materials (`isSupplementary`, `missingInfo`)
- predicted exam questions (MCQ + open) with model answers and likelihood
- a day-by-day study plan up to the exam date (deterministic algorithm)
- interactive mock exams, one question at a time, each answer scored out of 10 with feedback

Privacy/copyright stance: uploaded files are deleted right after text extraction; only extracted
text is stored, visible only to its owner, never shared. Users can delete their account and all data.

## Repository layout

```
exam-prep-app/
├── CONTRACT.md            (this file)
├── README.md              (written at integration)
├── package.json           (root scripts: dev runs server + client with concurrently)
├── server/                (Node 22.13+, ESM, Express 5, Mongoose 9)
└── client/                (React 18 + Vite, react-router-dom, SCSS Modules, axios)
```

### server/ (ownership in brackets: F = foundation (already written, do not rewrite, you may
add fields only if essential and you must mention it in your report), A = backend-core agent,
B = AI agent)

```
server/
├── package.json                         [F]  (A and B may add deps with npm install)
├── .env.example                         [F]
├── src/
│   ├── server.js                        [A]  connects DB, initQueue(), starts HTTP
│   ├── app.js                           [A]  express app (exported, no listen) for tests
│   ├── config/env.js                    [F]
│   ├── config/db.js                     [A]
│   ├── models/*.js                      [F]  User, Subject, Material, Topic, Question,
│   │                                         MockExam, StudyPlan, Job
│   ├── utils/ApiError.js                [F]
│   ├── utils/asyncHandler.js            [F]
│   ├── utils/logger.js                  [F]
│   ├── routes/                          [A]
│   ├── controllers/                     [A]
│   ├── validations/                     [A]  zod schemas
│   ├── middlewares/                     [A]  auth, validate, upload (multer), errorHandler,
│   │                                         notFound, rateLimiters
│   ├── services/                        [A]  auth, subject, material, content, mockExam,
│   │                                         usage, account services
│   ├── services/parsers/                [A]  extractText()
│   ├── services/ai/                     [B]  providers + prompts + chunker + json utils
│   ├── services/generation/             [B]  pipeline.js, grading.js, studyPlan.js
│   └── jobs/queue.js                    [B]
└── tests/                               [A] api tests, [B] unit tests (node:test)
```

## Environment (server/src/config/env.js exports `env`)

See `server/src/config/env.js` for the exact keys. Important ones:
`PORT`, `NODE_ENV`, `MONGODB_URI`, `CLIENT_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`,
`JWT_ACCESS_TTL` (default `15m`), `JWT_REFRESH_TTL_DAYS` (default 7), `UPLOAD_DIR`,
`MAX_FILE_SIZE_MB` (25), `MAX_FILES_PER_UPLOAD` (10), `DAILY_GENERATION_LIMIT` (20),
`DAILY_GRADING_LIMIT` (500), `AI_PROVIDER` (`local|anthropic|openai|gemini|mock`, default
`local` — a key in the environment never switches to a paid provider by itself),
`LOCAL_ENGINE_TIMEOUT_MS` (120000), `LOCAL_ENGINE_MAX_MEMORY_MB` (1024), provider keys and model
names, `AI_CHUNK_CHARS` (12000), `AI_MAX_TOPICS` (15, also used by the local engine),
`AI_CONCURRENCY` (2).

## HTTP API (base path `/api/v1`, JSON, errors always `{ error: { message, code, details? } }`)

Auth: access token in `Authorization: Bearer <token>`; refresh token in httpOnly cookie
`refreshToken` (path `/api/v1/auth`, sameSite `lax`, secure in production). Refresh tokens are
stored hashed (sha256) on the user and rotated on every refresh. A rotated token presented again
within 30 s (e.g. two tabs refreshing at once) gets a new session; presented later it is treated
as stolen: all of the user's refresh tokens are revoked and 401 is returned.

`user` objects returned to client: `{ id, name, email, preferredLanguage, createdAt }`.

| Method | Path | Body / query | Success |
|---|---|---|---|
| POST | /auth/register | `{ name, email, password }` (password ≥ 8, a capital letter, a digit, no spaces; only new passwords: an older one still logs in) | 201 `{ user, accessToken }` + cookie |
| POST | /auth/login | `{ email, password }` | 200 `{ user, accessToken }` + cookie |
| POST | /auth/refresh | cookie | 200 `{ user, accessToken }` + rotated cookie |
| POST | /auth/logout | cookie | 204, cookie cleared, token revoked |
| GET | /auth/me | — | 200 `{ user }` |
| PATCH | /auth/me | `{ name?, preferredLanguage? }` | 200 `{ user }` |
| POST | /auth/me/password | `{ currentPassword, newPassword }` (auth) | 200 `{ user, accessToken }` + new cookie; every other device is logged out, notice by email; 403 `INVALID_PASSWORD` |
| DELETE | /auth/me | `{ password }` | 204 — deletes user and ALL their data |
| GET | /subjects | — | 200 `{ subjects: [Subject & { materialCount, topicCount, questionCount }] }` |
| POST | /subjects | `{ name, description?, examDate?, language? }` | 201 `{ subject }` |
| GET | /subjects/:subjectId | — | 200 `{ subject, materials, stats: { topicCount, questionCount, mockExamCount, bestScore } , latestJob }` |
| PATCH | /subjects/:subjectId | same fields as POST and `cover` (name of a ready-made picture), all optional | 200 `{ subject }` |
| POST | /subjects/:subjectId/cover | multipart `file`: JPEG, longest side ≤ 1600 px, ≤ 2 MB | 200 `{ subject }`, `cover` = `own-…` (model `SubjectCover`, in the backups) |
| GET | /subjects/:subjectId/cover | — | 200 WebP of the owner |
| DELETE | /subjects/:subjectId | — | 204 (cascade: materials, topics, questions, mocks, plan, jobs) |
| GET | /subjects/:subjectId/materials | — | 200 `{ materials }` (never includes `text`) |
| POST | /subjects/:subjectId/materials | multipart, field `files` (1..MAX_FILES_PER_UPLOAD) | 201 `{ materials }` (each `status: ready|failed`, `error?`; a file whose text cannot be read, e.g. 422 `EMPTY_TEXT`/`PARSE_FAILED`/`FILE_TOO_COMPLEX`, is stored as `failed` with that message and does not fail the batch). 415 `UNSUPPORTED_FILE_TYPE` rejects the WHOLE request (nothing stored) if any file has an unsupported extension; 413 if a file exceeds MAX_FILE_SIZE_MB; 400 if no files; 409 `MATERIAL_LIMIT_REACHED` if the subject would exceed MAX_MATERIALS_PER_SUBJECT (default 50) |
| DELETE | /materials/:materialId | — | 204 |
| POST | /subjects/:subjectId/generate | `{ parts?: ['notes','questions','plan'] }` (default all) | 202 `{ job }`; 409 `JOB_IN_PROGRESS` if a job is queued/running for this subject (pre-check + partial unique index on `Job.active`); 400 if no ready materials; 429 if daily limit. A job that fails with `AI_PROVIDER_ERROR` gives the daily generation back. Local engine: a subject too large to analyse within `LOCAL_ENGINE_TIMEOUT_MS` fails the job with 422 `MATERIALS_TOO_COMPLEX`; questions-only with too little text fails with 422 `NO_QUESTIONS` |
| GET | /jobs/:jobId | — | 200 `{ job }` |
| GET | /subjects/:subjectId/topics | — | 200 `{ topics }` sorted by `order` |
| GET | /topics/:topicId | — | 200 `{ topic }` |
| GET | /subjects/:subjectId/questions | `?topicId=&type=mcq|open&likelihood=high|medium|low` | 200 `{ questions }` |
| GET | /subjects/:subjectId/plan | — | 200 `{ plan }` (`plan` may be `null`) |
| POST | /subjects/:subjectId/mock-exams | `{ questionCount: 3..30 (default 10), topicIds?: [] }` | 201 `{ mockExam }`; 409 if no questions yet |
| GET | /subjects/:subjectId/mock-exams | — | 200 `{ mockExams }` (summary: id, status, totalScore, itemCount, answeredCount, startedAt, completedAt) |
| GET | /mock-exams/:mockExamId | — | 200 `{ mockExam }` — for unanswered items hide `correctOptionIndex` and `modelAnswer` |
| POST | /mock-exams/:mockExamId/answers | `{ index, answer?: string, selectedOptionIndex?: number }` | 200 `{ item, mockExam }` (graded; MCQ: 10 or 0 locally; open: 0..10 — local keyword/concept grader by default (milliseconds), AI grading ≤ ~95 s when a paid provider is configured); 409 `ALREADY_ANSWERED` if answered or currently being graded |
| POST | /mock-exams/:mockExamId/finish | — | 200 `{ mockExam }` (status completed, totalScore = average of answered item scores, 1 decimal; unanswered count as 0) |
| GET | /health | — | 200 `{ status: 'ok' }` (mounted at `/api/v1/health`) |

All `:id` params validated as ObjectId (400 on invalid). Every resource lookup filters by
`owner: req.user.id` (404 if not found or not owned — never 403, to avoid leaking existence).
Responses use `toJSON` of models (which maps `_id` → `id` and removes `__v`).

Status codes: 400 validation (`code: 'VALIDATION_ERROR'`, `details` = zod issues), 401
`UNAUTHORIZED`, 404 `NOT_FOUND`, 409 `CONFLICT`, 413 `FILE_TOO_LARGE`, 415
`UNSUPPORTED_FILE_TYPE`, 429 `RATE_LIMITED` / `DAILY_LIMIT_REACHED`, 500 `INTERNAL_ERROR`
(message hidden in production).

## Cross-agent interfaces (exact signatures)

### Parsers [A] — `server/src/services/parsers/index.js`
```js
export const SUPPORTED_TYPES; // { '.pdf': 'pdf', '.docx': 'docx', '.pptx': 'pptx', '.txt': 'text', '.md': 'text' }
export async function extractText(filePath, originalName) // → { text, pageCount|null, kind }
// throws ApiError(415) for unsupported, ApiError(422,'EMPTY_TEXT') if no extractable text,
// ApiError(422,'PARSE_FAILED') for damaged files, ApiError(422,'FILE_TOO_COMPLEX') when the
// worker-thread parser hits PARSER_TIMEOUT_MS / PARSER_MAX_MEMORY_MB or the zip-bomb guard
// (ZIP_MAX_ENTRY_MB / ZIP_MAX_TOTAL_MB on the XML parts of .docx/.pptx)
```

### Usage limits [A] — `server/src/services/usage.service.js`
```js
export async function consumeQuota(userId, kind /* 'generations' | 'gradings' */) // throws ApiError(429,'DAILY_LIMIT_REACHED')
```

### Queue [B] — `server/src/jobs/queue.js`
```js
export async function initQueue()  // call once on startup after DB connect: marks 'running' jobs without a
                                    // sign of life for 60 s (jobs/lease.js) as 'failed' ('Server restarted')
                                    // and starts the worker loop, which also takes waiting jobs
export async function enqueueGenerationJob({ userId, subjectId, parts }) // → Job document (status 'queued')
// in-process queue, concurrency env.AI_CONCURRENCY jobs? -> no: ONE generation job at a time
// per process; AI calls inside a job may run with concurrency env.AI_CONCURRENCY.
export async function stopQueue()  // for tests / graceful shutdown
```
Controller A checks for an existing queued/running job for the subject (409) and calls
`consumeQuota(userId,'generations')` BEFORE `enqueueGenerationJob`.

### Pipeline [B] — `server/src/services/generation/pipeline.js`
```js
export async function runGeneration(job) // updates job.progress/step; on success replaces the
// subject's Topic/Question/StudyPlan docs for the requested parts and sets subject.lastGeneratedAt
```
`parts` semantics: `notes` → topics; `questions` → questions (requires topics: if topics do not
exist yet and `notes` not requested, generate topics anyway); `plan` → study plan (requires topics).

### Grading [B] — `server/src/services/generation/grading.js`
```js
export async function gradeOpenAnswer({ question, answer, language })
// question: { prompt, modelAnswer, explanation } ; language: code e.g. 'az'
// → { score: 0..10 integer, feedback: string, modelAnswer: string }
```
Controller A calls `consumeQuota(userId,'gradings')` before it.

### AI providers [B] — `server/src/services/ai/index.js`
```js
export async function generateJSON({ task, system, prompt, tier = 'smart', maxTokens = 4096 }, { timeoutMs?, maxRetries? } = {})
// overrides default to env.AI_REQUEST_TIMEOUT_MS / MAX_RETRIES; grading uses 45 s and 1 retry
// task: 'extract_outline'|'merge_topics'|'topic_notes'|'topic_questions'|'grade_answer'
// tier: 'fast' | 'smart'  → model from env per provider
// returns parsed JS object; retries (max 2) on invalid JSON / 429 / 5xx with backoff
export const LANGUAGES // { en: 'English', az: 'Azerbaijani', lt: 'Lithuanian', tr: 'Turkish', ru: 'Russian', de: 'German', fr: 'French', es: 'Spanish', uk: 'Ukrainian', pl: 'Polish', ar: 'Arabic', hi: 'Hindi', zh: 'Chinese' }
```
Provider `mock` returns deterministic, schema-valid data for every task without network; it is
kept for tests of the AI path only (refused in production). With `AI_PROVIDER=local` (default)
`generateJSON` is never called.

### Local engine [B] — `server/src/services/local/index.js`
```js
export function generateLocalPack({ materials, language, parts: { notes, questions }, maxTopics,
  existingTopics?, onProgress?(phase, fraction), shouldStop?(), stopError?(), timeoutMs?, maxMemoryMb? })
// → { topics: [Topic fields + sourceMaterials: [materialId]], questionsByTopicIndex: [[question]],
//     existingIds } — runs in a worker thread (time + heap limit); 422 MATERIALS_TOO_COMPLEX on timeout.
//     With existingTopics (questions-only regeneration) the material text is assigned to those
//     topics by TF-IDF similarity and questions are returned per existing topic (existingIds).
export function gradeOpenAnswerLocal({ question, answer, language }) // → { score, feedback, modelAnswer, details } (sync)
```
Modules: `text.js` (normalisation, sentence splitting, tokens, stopwords for en/lt/ru/uk/tr/az/de/
fr/es/pl, language detection, Porter stemmer in `stemmer.js`), `structure.js` (material/slide
markers, headings, bullets, PDF line-break repair, page furniture), `segment.js` (topics from the
author's headings; TextTiling for unstructured text; similarity-based merging to `AI_MAX_TOPICS`),
`keyphrases.js` (RAKE/C-value candidates, TF-IDF across topics, acronym expansion),
`definitions.js`, `summarize.js` (TextRank + MMR), `wordseg.js` (separates words glued by PDF
extraction; English only; word list from the `wordsninja` package), `titles.js` (topic title cleaning,
scoring, casing and choice), `analyze.js`, `notes.js`, `questions.js`,
`grading.js`, `i18n.js` (fixed texts in all 13 languages), `engine.js` + `worker.js`.
Limitation: notes are extractive — sentences stay in the language of the materials; headings, tips,
question explanations and grading feedback are shown in the language of the interface; question
templates follow the language of the materials. The client sends `Accept-Language`; `middlewares/interfaceLanguage.js` +
`local/translateFixed.js` translate the engine's own stored sentences in every JSON answer (the database keeps them as they
were written). A subject language that the interface does not have (de, ru, …) is left as it is.

## Data models (already implemented in server/src/models — read them)

User, Subject, Material, Topic, Question, MockExam, StudyPlan, Job. Read the files for exact
fields. All have `owner` (ref User) except User itself; all have timestamps.

## Client ↔ server conventions

- Vite dev server on 5173 proxies `/api` → `http://localhost:5000`.
- axios instance `withCredentials: true`, attaches access token from memory (not localStorage),
  on 401 calls `/auth/refresh` once (single in-flight promise), then retries; on refresh failure
  logs out. On app load, call `/auth/refresh` to restore the session.
- UI language: English. Explanation language per subject (`subject.language`, default
  `user.preferredLanguage`): explanations and feedback; the four interface languages follow the interface instead (`feedbackLanguage`).
- Topic `explanation` is Markdown.

## Feature: Exam questions (#1) and Search (#7) — agent W1-A

### Data
- `Material.role`: `'material' | 'exam_questions'` (default `'material'`; old documents have none).
  Materials with role `exam_questions` never reach generation: `filters.readyMaterials` in
  `generation/pipeline.js` (used by `loadMaterialTexts`) and the `NO_MATERIALS` pre-check in
  `content.service.js` exclude them.
- `ExamQuestion` (`models/ExamQuestion.js`): `owner, subject, order, text, parts[], group,
  sourceMaterial (Material|null), sourceName, matchedTopics[{ topic, title, score }],
  matchStrength ('pending'|'strong'|'weak'|'none'), outline { keyTerms[{ term, definition }],
  points[{ text, kind: definition|explanation|example|list, source }], sources[{ material, slides,
  topic, topicTitle }] }, relatedQuestions[Question], matchKey (private), matchedAt, userAnswer,
  confidence ('not_ready'|'almost'|'ready'|null), practice { attempts, lastScore, bestScore,
  lastPracticedAt }`. Deleted with the subject / account (cascade).
- Matches are recomputed lazily: `matchKey` is a fingerprint of the subject's regular ready
  materials, topics (id + updatedAt) and practice questions; any read (list, grade) recomputes
  questions whose key differs. So regeneration, note edits (W2-A: keep `updatedAt` changing) and
  uploads are picked up without hooks in the pipeline.

### HTTP API (all owner-scoped, 404 when not owned)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | /subjects/:subjectId/exam-questions | — | 200 `{ examQuestions, sources: [{ material, name, materialExists, count }] }` |
| POST | /subjects/:subjectId/exam-questions | `{ text }` (3..100 000 chars) | 201 `{ examQuestions }` (appended, matched); 422 `NO_QUESTIONS_FOUND`; 409 `EXAM_QUESTION_LIMIT` (500/subject) |
| POST | /subjects/:subjectId/exam-questions/preview | `{ text }` | 200 `{ questions: [{ text, parts, group }] }` (nothing stored) |
| POST | /subjects/:subjectId/exam-questions/upload | multipart `files` | 201 `{ materials, examQuestions, found: [{ material, count }] }` (each file stored as a material with role `exam_questions`; a lecture gets role `material`, count 0) |
| POST | /subjects/:subjectId/exam-questions/rematch | — | 200 same as GET (forced recompute) |
| DELETE | /subjects/:subjectId/exam-questions | `?source=<materialId>|pasted` (optional) | 204 |
| GET / PATCH / DELETE | /exam-questions/:examQuestionId | PATCH `{ userAnswer?, confidence?, text?, parts?, group? }` (strict) | 200 `{ examQuestion }` / 204 |
| POST | /exam-questions/:examQuestionId/grade | `{ answer, saveAnswer? }` | 200 `{ result: { score, feedback, modelAnswer }, examQuestion }` — graded for free against the outline (local AI when it runs, else by words), consumes a `gradings` quota; 422 `NO_OUTLINE` when the materials do not cover the question |
| PATCH | /materials/:materialId/role | `{ role, keepQuestions? }` | 200 `{ material, examQuestionCount }` — to `exam_questions` parses the file (422 `NO_QUESTIONS_FOUND` / `MATERIAL_NOT_READY`; answers survive a re-parse); back to `material` deletes its exam questions, with `keepQuestions` only those of a lecture without answers |
| GET | /search | `?q=` (2..100 chars) `&subjectId=&limit=` (≤50, default 30) | 200 `{ query, total, groups: [{ subject: { id, name }, results: [{ type: topic|question|exam_question, id, subjectId, title, titleHighlights, snippet, snippetHighlights, field, score, topicId?, questionType?, order? }] }] }` — highlights are `[start, end]` character ranges |

### Engine (`services/examQuestions/`, no AI)
`parse.js` `parseExamQuestions(text) → { questions: [{ text, parts, group }], mode }`;
`engine.js` `matchExamQuestions({ topics, materials, practiceQuestions, questions })` (TF-IDF over
topic notes + material sentences, MMR selection, definition patterns); `runner.js` runs it in a
worker thread above 40 000 characters of material (LOCAL_ENGINE_TIMEOUT_MS / _MAX_MEMORY_MB).
Search: `services/search.service.js` — escaped regex candidates (MongoDB and FerretDB), ranking in
memory; several words → results containing all words when there are any.

### Client
Subject tab `exam-questions` (`pages/Subject/ExamQuestionsTab.jsx`, `sections/ExamQuestions/`);
deep links `?tab=exam-questions&q=<id>`, `?tab=questions&question=<id>` (QuestionCard `<li id="question-<id>">`),
`?tab=notes&topic=<id>`. Header `components/SearchBox`, page `/search` (`pages/Search`),
`components/Highlight`, `hooks/useFocusElement.js` (scroll + `data-focused` flash, style in global.scss).

## Flashcards with spaced repetition + Anki/CSV export (features #2, #9b — W1-B)

### Data models
- `Flashcard` — `owner, subject, topic (nullable), topicTitle, source: { kind: term|question|custom, ref, key }`,
  `questionType (mcq|open|null), front, back, position` (order of new cards) and SM-2 state
  `state (new|learning|review|relearning), step, ease, intervalDays, repetitions, reviewCount, lapses, due,
  lastReviewedAt, suspended, leech, orphaned`. Unique index `{ owner, subject, source.key }`. `source.key`
  is never sent to the client.
- `FlashcardReview` — review log (one per answer): `owner, subject, card, topic, rating 1..4, kind (state
  before the answer), intervalBefore, intervalAfter, easeAfter, durationMs, reviewedAt, previous` (state before,
  used by undo). Drives daily limits, retention, streak — usable by progress features (W1-C).
- `FlashcardDeck` — per subject: `settings` (partial, defaults in `services/flashcards/scheduler.js`
  `DEFAULT_SETTINGS`), `sourceFingerprint`, `syncedAt`.
- Subject and account deletion cascade to all three.

### Sync with the study pack (lazy, no pipeline hook)
Every flashcard read (list, queue, stats, export, overview) compares a fingerprint of the subject's topic
and question ids + `updatedAt`; when it changed, cards are upserted by stable key: key terms
`term:<normalised term>`, questions `q:<sha1(type|normalised prompt)>`. Matching cards keep their review
history (text/topic updated); cards whose source disappeared are hidden (`orphaned`, history kept, they return
if the source comes back) or deleted when never reviewed. Custom cards are re-linked to a topic with the same
title (or `topic: null`). Card text: term → definition (+ topic); MCQ → prompt + "A) …" options / "B) answer"
+ explanation; open → prompt / model answer.

### Scheduler (`services/flashcards/scheduler.js`, pure; clock and random injected)
Anki SM-2: learning steps 1 m, 10 m; graduating interval 1 d; easy interval 4 d; starting ease 2.5 (min 1.3);
Hard ×1.2 (ease −0.15), Good ×ease (+ half the days late), Easy ×ease×1.3 (ease +0.15), Hard < Good < Easy
guaranteed; lapse → relearning step 10 m, ease −0.2, new interval 0 % (min 1 d); Anki fuzz; max interval
36 500 d; leech at 8 lapses (and every 4 after) → suspended. Daily limits per subject: 20 new / 200 reviews
(counted from the review log in the student's local day, `tzOffset` = `Date#getTimezoneOffset()`).
Queue: due learning cards first, then reviews and new cards interleaved; learning cards due within 20 min are
shown early when nothing else is left.

### HTTP API (`routes/flashcard.routes.js`, all owner-scoped, 404 when not owned)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | /subjects/:subjectId/flashcards | `?topicId=&kind=term|question|custom&state=new|learning|review|young|mature|due|suspended|leech&q=&tzOffset=` | 200 `{ cards, total }` (card + `bucket`, `editable`) |
| POST | /subjects/:subjectId/flashcards | `{ front, back, topicId? }` | 201 `{ card }` (custom card) |
| GET | /subjects/:subjectId/flashcards/queue | `?tzOffset=&limit=` (≤200, default 50) | 200 `{ cards (each with preview: { again|hard|good|easy: { due, label, state } }, subjectName), counts: { new, learning, review, total }, laterToday, nextDueAt, doneToday, overLimit }` |
| GET | /flashcards/queue | same | same, all subjects mixed |
| GET | /subjects/:subjectId/flashcards/stats | `?tzOffset=` | 200 `{ stats: { counts: { total, new, learning, young, mature, suspended, leeches }, byKind, due, overLimit, today: { reviewed, again, newStudied, timeMs }, retention: { days: 30, reviews, rate|null }, forecast: [7 × { date, count }], streak, settings } }` |
| GET | /flashcards/overview | `?tzOffset=` | 200 `{ subjects: [{ subjectId, name, due: { new, learning, review, total } }], totals, cardCount }` |
| POST | /flashcards/:cardId/answer | `{ rating: 1..4 | 'again'|'hard'|'good'|'easy', durationMs? }` | 200 `{ card, leech }`; 409 `CARD_SUSPENDED`, `CARD_CHANGED` (answered concurrently) |
| POST | /flashcards/:cardId/undo | — | 200 `{ card }` (latest answer of the card, within 1 h); 409 `NOTHING_TO_UNDO` |
| PATCH | /flashcards/:cardId | `{ front?, back?, topicId?, suspended?, reset?: true }` | 200 `{ card }`; text/topic only for custom cards (409 `CARD_NOT_EDITABLE`) |
| DELETE | /flashcards/:cardId | — | 204 (custom cards only, else 409 `CARD_NOT_EDITABLE`) |
| GET / PATCH | /subjects/:subjectId/flashcards/settings | PATCH: `{ newPerDay, reviewsPerDay, learningSteps, relearningSteps, graduatingInterval, easyInterval, maximumInterval, startingEase, easyBonus, leechThreshold }` (any, strict) | 200 `{ settings, defaults }` |
| POST | /subjects/:subjectId/flashcards/sync | — | 200 `{ sync: { changed, added, updated, orphaned, removed } }` (forced) |
| GET | /subjects/:subjectId/flashcards/export | `?format=anki|csv&includeSuspended=true|false` | file: Anki = tab-separated, HTML fields, headers `#separator:tab #html:true #columns: #tags column:3 #deck:PrepMate::<subject>`; CSV = UTF-8 BOM, RFC 4180, formula-injection guard |
| GET | /flashcards/export | same | all subjects; Anki file uses `#deck column:4` (one sub-deck per subject) |

### Client
Subject tab `flashcards` (`pages/Subject/FlashcardsTab.jsx`, `sections/Flashcards/`: `FlashcardOverview`,
`ReviewSession` (keyboard: Space/Enter reveal → Good, 1–4 grade, U undo), `CardBrowser`, `CardFormModal`,
`DeckSettingsModal`), page `/review` (`pages/Review`, all subjects), Dashboard `sections/DueCardsBanner`,
service `services/flashcards.service.js`.

## Feature: Weak-topic tracking (#3), timed exams (#4), progress dashboard (#8) — agent W1-C

### Data
- `MockExam` (additive): `mode: 'practice'|'exam'` (default practice), `focus: 'all'|'topics'|'weak'`,
  `focusTopics: [Topic]`, `timeLimitSec`, `deadline`, `autoSubmitted`, `finishingAt` (internal claim, never returned);
  items: `topicTitle` (snapshot, re-links evidence by title after regeneration), `savedAt` (exam mode: saved, not graded).
- `QuestionAttempt` { owner, subject, question, topic, topicTitle, type, score 0..10, selfAssessment, retry } — Questions-tab self-checks.
- `PlanProgress` { owner, subject (unique per owner+subject), planVersion (= StudyPlan.generatedAt ISO), done: Map<"day:task", Date|null> }.
- Deleting a subject / account deletes both new collections.

### HTTP API (owner-scoped, 404 when not owned)
| Method | Path | Body / query | Success |
|---|---|---|---|
| POST | /subjects/:subjectId/mock-exams | + `mode?: 'practice'|'exam'`, `timeLimitMinutes?: 1..300` (exam only; default ceil(1.5·MCQ + 6·open)), `focus?: 'all'|'weak'` (not with `topicIds`) | 201 `{ mockExam }` (+ `mode, focus, focusTopics, timeLimitSec, deadline, serverNow, timeUsedSec`) |
| POST | /mock-exams/:id/answers | exam mode: saves/replaces the response, no grading (`answer: ''` clears); 409 `TIME_UP` after deadline + 10 s grace (the attempt is then submitted); 409 `MOCK_EXAM_COMPLETED` | 200 `{ item, mockExam }` |
| POST | /mock-exams/:id/finish | exam mode: grades every saved response (MCQ exact, open answers for free: by the local AI when it runs, at most 40 s together, else by words; no quota); `autoSubmitted` when at/after the deadline | 200 `{ mockExam }` |
| GET | /mock-exams/:id, /subjects/:id/mock-exams | expired timed attempts are submitted lazily first; list items gain `mode, focus, timeLimitSec, deadline, timeUsedSec, autoSubmitted` | 200 |
| GET | /subjects/:subjectId/mastery | — | 200 `{ topics: [{ topicId, title, order, level, mastery 0..1|null, confidence 0..1, answered, averageScore, lastPracticedAt }], summary }` (course order) |
| GET | /subjects/:subjectId/progress | `?tz=<IANA>` (invalid → UTC) | 200 `{ progress: { daysToExam, readiness: { score, components, pace }, mastery (weakest first), mocks: { points, direction, completed, best }, plan, activity: { days[30], activeDays, streak, total }, recommendations[≤5] } }` |
| GET | /progress/overview | `?tz=` | 200 `{ subjects: [{ id, name, examDate, daysToExam, readiness, pace, levels, topicCount, weakestTopic, nextStep, … }] }` nearest exam first |
| POST | /questions/:questionId/attempts | `{ selectedOptionIndex }` (MCQ, checked on the server) xor `{ selfAssessment: 'knew'|'partly'|'missed' }` (open, 10/5/0) | 201 `{ attempt: { …, correct } }` |
| GET | /subjects/:subjectId/plan/progress | — | 200 `{ progress: { planId, planVersion, done: { key: iso|null }, completed, total } }` |
| POST | /subjects/:subjectId/plan/progress | `{ planVersion, key: "d:t", done }` | 200 `{ progress }`; 409 `PLAN_CHANGED` for a stale version; 400 unknown task |
| POST | /subjects/:subjectId/plan/progress/import | `{ planVersion, keys[] }` (one-time import of browser ticks, adds only) | 200 `{ progress }` |

### Formulas (`server/src/services/progress/`)
- Mastery per topic: weight `w = source · 0.5^(ageDays/10)` (source: exam 1.2, mock 1, practice 0.7, retry within 10 min 0.2);
  `mastery = (Σ w·s/10 + 0.5) / (Σ w + 1)`; `confidence = 1 − e^(−Σw/3)`. Levels: not_started (no answers), weak (< 0.5),
  strong (≥ 0.8 and confidence ≥ 0.5), developing (otherwise). Evidence maps to a topic by id, else by title, else dropped.
- Weak mock: ~70 % from weak + never-practised topics (fallback developing, then weakest third), round-robin weakest
  first; ~30 % from other topics, least recently practised first; recently-correct questions last.
- Readiness 0–100 = weighted mean over components with a value: mastery 0.5 (mean over all topics of
  mastery·(0.6+0.4·confidence), not started = 0), mocks 0.3 (recency-weighted last 5 scores, timed ×1.25, 0 if none),
  plan 0.2 (ticked share of tasks due by today; excluded without plan/due tasks), flashcards 0.15 (share of
  FlashcardReview entries of the last 30 days rated ≥ 2; excluded below 5 reviews). Flashcard reviews also appear in
  the activity heat-map (kind `flashcards`). Further components plug in via
  `buildSubjectProgress({ extraComponents, extraEvents })` in `progress.service.js`.
  Pace: points/day needed to reach 80 by the exam → on_track ≤ 3, behind ≤ 6, at_risk otherwise (ready ≥ 80).

### Client
Tab `progress` (`pages/Subject/ProgressTab.jsx`; sections `ProgressDashboard`, `ReadinessCard`, `NextSteps`,
`ScoreTrendChart`, `ActivityHeatmap`, `MasteryChart`), Dashboard `sections/ProgressOverview`, timed runner
`sections/ExamModeRunner`, `services/progress.service.js`, `hooks/usePlanProgress.js` (plan ticks on the server,
localStorage ticks imported once). Deep links: `?tab=mocks&focus=weak`, `?tab=mocks&mode=exam`.

## Feature: Notes editing (#5), print / Markdown export (#9a), OCR for scanned PDFs (#6) — agent W2-A

### Data
- `Topic` (additive): `editedByUser`, `editedFields: [title|summary|explanation|keyPoints|keyTerms|examples]`,
  `hidden: { keyPoints[], keyTerms[{term,definition}], examples[] }` (generated items the student hid, restorable),
  `own: { keyPoints[], keyTerms[term] }` (the student's items; they ARE in `keyPoints`/`keyTerms`),
  `original: { title?, summary?, explanation? }` (generated text of edited fields), `orderedByUser`, `keptFromPrevious`.
  `keyPoints/keyTerms/examples` always hold the visible lists, so flashcards, search, exam matching, mocks and export
  read the student's version. Every edit saves the topic → `updatedAt` changes → lazy re-syncs pick it up.
- `TopicNote` (`models/TopicNote.js`): `owner, subject, topic (null = from an earlier version), topicTitle,
  generatedTitle, body (Markdown ≤ 20 000), highlights[{ id, exact ≤ 2000, prefix ≤ 64, suffix ≤ 64,
  color: yellow|green|blue|pink, createdAt }]` (≤ 300 per topic, W3C-style text-quote anchors). Cascade on subject/account delete.
- `Material` (additive): `status` may be `'processing'` (OCR running in the background), `ocr: Boolean`,
  `ocrInfo: { done, total, ocrPages, skippedPages, confidence 0..100|null, languages[] }`.
- `Job` (additive): `keepEdits` (default true).

### HTTP API (owner-scoped, 404 when not owned, zod `.strict()`)
| Method | Path | Body / query | Success |
|---|---|---|---|
| PATCH | /topics/:topicId | `{ title? 1..300, summary? ≤2000, explanation? ≤60 000, keyPoints? ≤60×1000, keyTerms? ≤80, examples? ≤30×3000, reset?: ['title'|'summary'|'explanation'], baseUpdatedAt? }` — lists are the full visible lists; own/hidden are derived on the server | 200 `{ topic }`; 409 `TOPIC_CHANGED` (stale `baseUpdatedAt`) |
| PUT | /subjects/:subjectId/topics/order | `{ topicIds }` (every topic exactly once) | 200 `{ topics }`; 409 `TOPICS_CHANGED` |
| GET | /subjects/:subjectId/topic-notes | — | 200 `{ notes }` (incl. `topic: null` notes) |
| PUT | /topics/:topicId/note | `{ body }` (≤ 20 000; empty + no highlights deletes) | 200 `{ note \| null }` |
| POST | /topics/:topicId/highlights | `{ exact, prefix?, suffix?, color? }` | 201 `{ note, highlight }`; 409 `HIGHLIGHT_LIMIT` |
| PATCH / DELETE | /topics/:topicId/highlights/:highlightId | `{ color }` / — | 200 `{ note \| null }` |
| DELETE | /topic-notes/:noteId | — | 204 |
| GET | /subjects/:subjectId/export/markdown | `?topicIds=a,b&glossary=&questions=&answers=&examQuestions=&personal=` (true/false) | `text/markdown` attachment |
| POST | /subjects/:subjectId/generate | + `keepEdits?: boolean` (default true) | 202 `{ job }` |
| POST | /subjects/:subjectId/materials | a PDF whose text layer is (almost) empty (< 25 non-space chars/page) is stored with `status: 'processing'` and read with OCR in the background; poll GET materials | 201 |

### Regeneration (`services/notes/merge.js` `planTopicMerge`, called from `generation/pipeline.js`)
- "Keep my edits" (default): new topics are matched to old ones by title (Dice on content-word stems, also the
  generated title of renamed topics; key-term overlap helps; one-to-one, threshold 0.5). A match of an old topic that
  was edited or has a personal note/highlight keeps the OLD topic id and gets the edits re-applied (edited text fields
  kept, hidden items stay hidden, own items appended, new generated items appear). Untouched matches become new
  documents (as before). Edited/annotated topics without a match are kept (`keptFromPrevious`). If the student
  reordered topics, their order wins and new topics follow their generated predecessor.
- "Replace everything" (`keepEdits: false`): old behaviour; personal notes are kept.
- After every notes regeneration `relinkTopicNotes` re-links notes by id, else by title / generated title, else
  `topic: null` (UI: "Notes from earlier versions").

### OCR (`services/parsers/ocr.js`, `services/ocr.service.js`)
pdf.js (`pdfjs-dist` legacy build) renders pages onto `@napi-rs/canvas` (prebuilt binaries incl. win32-x64), tesseract.js
(WASM) recognises them with `eng`/`lit`/`rus` data from `@tesseract.js-data/*` (copied once to `os.tmpdir()/prepmate-
tessdata-4.0.0_best_int`; no network). Page 1 runs with all three languages, the rest with the detected set. Runs in the
parser worker (`runOcrInWorker`, one file at a time, `OCR_TIMEOUT_MS`, `OCR_MAX_MEMORY_MB` heap + RSS watchdog), at most
`OCR_MAX_PAGES` (60) pages at `OCR_DPI` (200, ≤ 12 MP per page). Pages with a text layer keep it. Nothing recognised →
`failed` with "No readable text found, even with text recognition (OCR)…". Exam-question lists are parsed after OCR.
On startup, materials left `processing` are marked failed and `UPLOAD_DIR/ocr` is emptied.

### Client
Notes tab (`pages/Subject/NotesTab.jsx` → `sections/TopicNotes` with edit mode `sections/NotesEditor/TopicEditForm`,
`MarkdownEditor` (textarea + live preview with the app's Markdown component), `HighlightedExplanation` (selection
toolbar, rehype plugin `utils/textQuote.js#rehypeHighlights`), `PersonalNote`, `OrphanNotes`), reorder (drag or up/down
buttons, aria-live), `hooks/useTopicNotes.js`, `services/notes.service.js`. Print view route `/subjects/:id/print`
(`pages/Print`, `sections/PrintView/PrintDocument`): options in the URL (`topics, glossary, personal, questions, answers,
examQuestions` = 1/0), A4 `@page` with subject name header and page numbers, one topic per page, light tokens on the paper.
`components/Markdown` accepts `rehypePlugins`. Materials: `sections/OcrStatus/MaterialOcrStatus`, `hooks/useOcrPolling.js`.
GeneratePanel's regenerate dialog: "Keep my edits" / "Replace everything".

## Dark mode (#12a), Pomodoro (#12b), daily goal + reminders (#11), PWA (#10) — agent W2-B

### Data
- `User.preferences` (additive, no defaults stored; `services/preferences.service.js` `PREFERENCE_DEFAULTS` are merged on
  read): `{ theme: 'system'|'light'|'dark', dailyGoal: { flashcards 0..1000 (20), questions 0..500 (10), minutes 0..720 (25),
  mode: 'all'|'any' ('any') }, reminder: { enabled (false), time 'HH:MM' ('19:00'), days [0..6] (all; 0 = Sunday) },
  pomodoro: { focusMin 1..120 (25), shortBreakMin 1..60 (5), longBreakMin 1..90 (15), longBreakEvery 2..12 (4), sound (true),
  notify (false), autoStart (false) } }`. Not part of the public `user` object (unchanged contract).
- `StudySession` { owner, subject (nullable), clientId (unique per owner, idempotency key), kind 'focus', startedAt,
  durationMin 1..180 }. Deleted with the subject / account.

### HTTP API (owner-scoped)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | /preferences | — | 200 `{ preferences }` (defaults merged) |
| PATCH | /preferences | any subset of the groups above (strict; groups merge key by key) | 200 `{ preferences }`; 400 when every goal target would be 0 |
| POST | /study-sessions | `{ clientId (8..64, [A-Za-z0-9_-]), subjectId?: id|null, startedAt: ISO, durationMin: 1..180 }` | 201 `{ session, duplicate: false }`; repeated clientId → 200 `{ session, duplicate: true }`; 404 foreign subject; 400 ends in the future (> 5 min skew) or older than 7 days |
| GET | /study-sessions | `?days=1..90 (7)&subjectId=` | 200 `{ sessions: [{ id, subjectId, kind, startedAt, durationMin, createdAt }], totals: { count, minutes } }` |
| DELETE | /study-sessions/:sessionId | — | 204 |
| GET | /today | `?tz=<IANA>` | 200 `{ today: { date, timeZone, goal, done: { flashcards, questions, minutes }, goalMet, percent, targets: [{ id, target, done, ratio, met }], streak, bestStreak, week: [7 × { date, flashcards, questions, minutes, met, percent }], plan: [{ subjectId, subjectName, planVersion, today: { dayIndex, title, kind, minutes, tasks: [{ key, text, done }] } | null, overdue }], weakTopics: [≤5 { subjectId, subjectName, daysToExam, id, title, mastery }], reminder } }` |

Goal counts per local day: flashcards = FlashcardReview entries, questions = QuestionAttempt entries + answered mock items,
minutes = StudySession minutes. Streak = consecutive days with the goal met (today not met yet does not break it; 90-day
window). Progress: focus sessions of a subject are passed to `buildSubjectProgress` as `extraEvents` (kind `focus`) in
`getSubjectProgress` and `getProgressOverview` — heat-map and activity streak only, readiness weights unchanged.

### Client
- Theme tokens: `styles/_theme.scss` (`$light-tokens`, `$dark-tokens`) emitted by `global.scss` as `--pm-*` custom properties
  (`:root` light, `[data-theme='dark']` dark, `@media print` always light); `styles/_variables.scss` colour variables are
  `var(--pm-…)`. New tokens: `$ink-surface`/`$ink-surface-hover` (the dark "ink" panels; `$ink-800` is now text/heading colour
  that turns light in dark mode), `$on-accent`, `$on-solid`, `$on-dark-primary|success|danger`, `$btn-primary-bg|fg|hover`,
  `$header-bg`, `$overlay-hover`, `$backdrop`, `$code-bg`, `$brand-mark`. Inline theme bootstrap in `index.html`
  (localStorage `prepmate:theme`), CSP hash in `server/src/config/inlineScripts.js`.
- Providers in `main.jsx`: `context/PreferencesProvider` (`usePreferences`), `context/PomodoroProvider` (`usePomodoro`),
  `components/StudyReminders`, `components/AppStatus` (offline banner + update prompt). Header `components/PomodoroTimer`,
  footer/Account `components/ThemeToggle`, Dashboard `sections/TodayCard`, Account `sections/StudyPreferences`
  (`#appearance`, `#daily-goal`, `#reminders`, `#focus-timer`, `#install`).
- PWA: `client/public/manifest.webmanifest`, `client/public/icons/*`, `client/pwa/sw.js` + `client/pwa/vite-plugin-sw.js`
  (precache of every built file, version = content hash), `src/pwa/*` (register/update, install prompt, notifications,
  per-user offline cache helpers, network status, focus-session queue, reminder scheduling). GET requests carry
  `X-PrepMate-Scope: <userId>` (same-origin API only); the worker caches the read-only endpoints listed in
  `CACHEABLE_API` (network-first) in `prepmate-data-<userId>`; `/auth/*`, non-GET and other endpoints are never cached.

## Study groups (#13) and admin panel (#14) — agent W3

### Data
- `User` (additive): `role: 'user'|'admin'` (default user; derived from `ADMIN_EMAILS` at register, login, refresh and
  startup — listed emails become admins, every other admin is demoted; no API sets it), `disabled`, `disabledAt`,
  `lastActiveAt` (written at most once per hour on login/register/refresh). Public `user` object gains `role`.
- `UserActivityDay` { user, day 'YYYY-MM-DD' (UTC) } unique per user+day, written with `lastActiveAt` (admin "active users").
- `AdminAuditLog` { actor, actorEmail, action 'user.disable'|'user.enable', target { kind, id, email }, details, createdAt }.
- `StudyGroup` { name, description, owner, members[{ user, role owner|member, joinedAt, leaderboardOptIn (false) }] (≤ 50),
  memberLimit (50), invite { code (12 symbols, no 0/O/1/I/L), createdAt, expiresAt|null } | null, rev (optimistic concurrency) }.
- `SharedSet` { group, sharedBy, sharedByName, title, description, sourceSubject (null after the subject is deleted),
  sourceSubjectName, language, items[{ kind mcq|open|outline, topicTitle, prompt, options, correctOptionIndex, modelAnswer,
  explanation, parts, keyTerms, points[{ text, kind }] }] (≤ 100), counts }. A snapshot copy: never materials, extracted text,
  personal notes, highlights, the sharer's own answers/confidence/practice stats, or outline file/slide sources.
- `SetAttempt` { owner, group, set, setTitle, language, status, items (copied content + answer, selectedOptionIndex,
  selfAssessment, score, feedback, answeredAt), totalScore, startedAt, completedAt }.
- `QuizRoom` { group, set, setTitle, host, hostName, status lobby|question|reveal|finished, questions (MCQ copies),
  timePerQuestionSec 5..120, currentIndex, questionStartedAt, questionEndsAt, revealedAt, participants[{ user, name, joinedAt }]
  (≤ 50), version, startedAt, finishedAt }; `QuizAnswer` { room, user, index, optionIndex, correct, points, elapsedMs } unique
  per room+user+index.
- `Question` (additive): `origin { kind: 'shared_set', set, setTitle, sharedByName, topicTitle }` for questions copied from a
  shared set: excluded from regeneration's stale-question delete and re-linked to a topic by title afterwards
  (`relinkCopiedQuestions`, called from `generation/pipeline.js`).
- Cascades: account deletion → owned groups go to the oldest remaining member (deleted when empty), memberships, practice
  runs, quiz answers, hosted rooms, the user's shared sets (and others' runs of them) and activity days are removed; audit
  entries keep the action but the email becomes "(deleted user)". Subject deletion → shared snapshots stay,
  `sourceSubject` is set to null. Group deletion → its sets, runs, rooms and answers. Leaving/removal → that member's runs
  in the group.

### HTTP API — groups (member-scoped: non-members get 404; members get 403 `NOT_GROUP_OWNER` for owner actions)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET / POST | /groups | POST `{ name 2..80, description? ≤500 }` | 200 `{ groups: [{ id, name, description, role, memberCount, memberLimit, setCount, openRoomCount, ownerName, createdAt, updatedAt }] }` / 201 `{ group }`; 409 `GROUP_LIMIT_REACHED` (20 owned / 50 memberships) |
| GET / PATCH / DELETE | /groups/:groupId | PATCH `{ name?, description? }` (owner) | `{ group: { id, name, description, memberLimit, memberCount, setCount, openRoomCount, owner { id, name }, me { role, isOwner, leaderboardOptIn, joinedAt }, members [{ userId, name, role, joinedAt, isYou }], invite? (owner only) } }` / 204 |
| POST / DELETE | /groups/:groupId/invite | POST `{ expiresInDays?: 1..30 \| null }` (owner; replaces the code) | 201 `{ invite: { code 'XXXX-XXXX-XXXX', createdAt, expiresAt, expired } }` / 204 (revoked) |
| GET | /invites/:code | — (dashes/case ignored) | 200 `{ group: { name, description, memberCount, memberLimit, ownerName, full, id? (members only) }, alreadyMember }`; 404 `INVITE_INVALID`; 429 `RATE_LIMITED` after 10 invalid codes per user / 15 min (+ 60 requests / 15 min per IP) |
| POST | /invites/:code/join | — | 201 `{ group, joined: true }` / 200 `{ joined: false }` (already a member); 409 `GROUP_FULL`, `GROUP_LIMIT_REACHED` |
| POST | /groups/:groupId/leave | — | 200 `{ deleted }`; owner with other members: 409 `OWNER_CANNOT_LEAVE` (a sole owner's group is deleted) |
| DELETE | /groups/:groupId/members/:userId | owner | 200 `{ group }` |
| POST | /groups/:groupId/transfer | `{ userId }` (owner → member) | 200 `{ group }` |
| PATCH | /groups/:groupId/me | `{ leaderboardOptIn }` | 200 `{ group }` |
| GET | /groups/:groupId/leaderboard | — | 200 `{ leaderboard: { days: 7, since, optedIn, optedInCount, memberCount, entries: [{ userId, name, isYou, rank, practiced, averageScore 0..10\|null, cardsReviewed }] } }` — opted-in members only; practiced = self-checks + answered mock items + shared-set answers of the last 7 days |
| GET / POST | /groups/:groupId/sets | POST `{ subjectId, title 2..120, description?, questionIds[], examQuestionIds[] (1..100 total), confirmRights: true }` — own subject and its own questions only (404 / 400) | 200 `{ sets: [summary + myAttempts { count, best, last }, canDelete] }` / 201 `{ set }`; 409 `SET_LIMIT_REACHED` (200/group) |
| GET / DELETE | /shared-sets/:setId | DELETE: sharer or group owner (403 otherwise) | 200 `{ set: summary + items }` / 204 |
| POST | /shared-sets/:setId/copy | `{ subjectId, mode: 'questions'\|'flashcards', indexes? }` | 200 `{ copied: { questions, flashcards, skipped } }` — questions mode: MCQ/open → `Question` with `origin` (they also become flashcards via the normal sync), outlines → custom flashcards; already-copied prompts are skipped |
| GET / POST | /shared-sets/:setId/attempts | POST `{ kinds?: [mcq\|open\|outline], questionCount?: 1..100, shuffle? }` | 200 `{ attempts }` (own, ≤ 20) / 201 `{ attempt }` |
| GET | /set-attempts/:attemptId | — (owner only) | 200 `{ attempt }` — unanswered items hide `correctOptionIndex`, `modelAnswer`, `explanation`, `points` |
| POST | /set-attempts/:attemptId/answers | exactly one of `{ selectedOptionIndex }` (MCQ), `{ answer }` (open: local grader, consumes a `gradings` quota), `{ selfAssessment: knew\|partly\|missed }` (outline or open: 10/5/0) + `index` | 200 `{ attempt }`; 409 `ALREADY_ANSWERED`, `ATTEMPT_COMPLETED` |
| POST | /set-attempts/:attemptId/finish | — | 200 `{ attempt }` (totalScore = average over all items, unanswered = 0) |

### HTTP API — quiz rooms (live, polled; never cached)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET / POST | /groups/:groupId/rooms | POST `{ setId, timePerQuestionSec?: 5..120 (20), questionCount?: 1..30 (10) }` | 200 `{ open, recent (≤5 finished) }` / 201 `{ room }`; 409 `NO_MCQ_QUESTIONS`, `ROOM_LIMIT_REACHED` (3 open per group) |
| GET | /rooms/:roomId | `?since=<version>` | 200 `{ room: { unchanged: true, version, status, serverNow } }` when nothing changed, else the full state `{ id, groupId, setId, setTitle, host, status, version, questionCount, currentIndex, timePerQuestionSec, question { index, topicTitle, prompt, options, startedAt, endsAt, + correctOptionIndex, explanation, distribution (reveal only) }, autoAdvanceAt, answeredCount, participantCount, maxParticipants, scoreboard [{ userId, name, score, correct, rank, answeredCurrent, lastPoints, lastCorrect }], serverNow, you { userId, joined, isHost, answer { index, optionIndex, correct?, points? } } }`; `Cache-Control: no-store` |
| POST | /rooms/:roomId/join | — | 200 `{ room }`; 409 `ROOM_FINISHED`, `ROOM_FULL` (50) |
| POST | /rooms/:roomId/start | host | 200 `{ room }`; 403 `NOT_ROOM_HOST`; 409 `ROOM_STARTED` |
| POST | /rooms/:roomId/answer | `{ index, optionIndex }` | 200 `{ room }`; 409 `QUESTION_CLOSED` (not the running question or after `endsAt` + 1.5 s), `ALREADY_ANSWERED`, `NOT_JOINED` |
| POST | /rooms/:roomId/next | `{ from?: { status, index } }` (host; stale clicks are ignored) | question → reveal (close early); reveal → next question or finished |
| POST | /rooms/:roomId/close | host | 200 `{ room }` (finished) |

Timing is server-authoritative: points = 500 + up to 500 by speed (elapsed server time / limit), 0 when wrong; a question
closes when every participant answered or at `endsAt` (+ 1.5 s grace, applied lazily on the next request); a revealed
question advances automatically after 30 s if the host does nothing; unfinished rooms older than 6 h count as finished.
`GET /rooms/:id` is exempt from the per-IP API limiter and has its own per-user limit (120/min).

### HTTP API — admin (`/admin/*`: 401 without a session, 403 `FORBIDDEN` unless role admin, email in `ADMIN_EMAILS` and not disabled)
| Method | Path | Query | Success |
|---|---|---|---|
| GET | /admin/overview | — | 200 `{ overview: { users { total, newThisWeek, activeLast7Days, disabled, admins }, subjects, materials { total, failed, ocr }, generations { today { total, failed }, last7Days {…}, inProgress }, mockExams, flashcardReviews, groups { total, sharedSets, quizRooms } }, series: { days: 30, from, to, points: [{ date, signups, generations, failedGenerations, activeUsers, materials, mockExams, flashcardReviews }] } }` (UTC days) |
| GET | /admin/failures | — | 200 `{ failures: { jobs: [{ id, ownerEmail, error, step, parts, createdAt, finishedAt }], materials: [{ id, ownerEmail, kind, size, pageCount, ocr, ocrPages, role, error, createdAt }] } }` — no text, no file names |
| GET | /admin/users | `q` (name/email, literal), `page`, `limit ≤100`, `sort createdAt\|lastActiveAt\|name\|email`, `dir` | 200 `{ total, page, limit, pages, users: [{ id, name, email, role, disabled, disabledAt, createdAt, lastActiveAt, subjectCount }] }` |
| POST | /admin/users/:userId/disable, /enable | — | 200 `{ user }`; 409 `CANNOT_CHANGE_SELF`, `CANNOT_CHANGE_ADMIN`; disabling revokes all refresh tokens, login → 403 `ACCOUNT_DISABLED` (only after a correct password), refresh → 401, existing access tokens → 401 (in-process cache) |
| GET | /admin/system | — | 200 `{ system: { version, node, environment, aiProvider, ocrEnabled, uptimeSec, startedAt, memoryMb, adminEmailCount, database { state, counts {…} } } }` |
| GET | /admin/audit-log | `page`, `limit` | 200 `{ total, page, limit, pages, entries: [{ id, actorEmail, action, target { kind, id, email }, details, createdAt }] }` |

### Client
Pages `/groups` (`pages/Groups`), `/groups/:groupId` (`pages/Group`, tabs `sets|quizzes|members|leaderboard` via `?tab=`),
`/groups/:groupId/sets/:setId` (`pages/SharedSet`), `/practice/:attemptId` (`pages/SetPractice`), `/rooms/:roomId`
(`pages/QuizRoom`, `hooks/useRoomPolling.js`: 2 s polling with `since`, 6 s in background tabs, server clock offset),
`/join/:code` (`pages/JoinGroup`; logged-out visitors go through /login and come back), `/admin` (`pages/Admin`, lazy,
NotFound for non-admins; tabs `overview|users|failures|system|audit`). Sections `sections/Groups/*`, `sections/QuizRoom/*`,
`sections/Admin/*` (`Overview` with live figures; `DailyBarChart` with tooltip + table view). Services `services/groups.service.js`,
`services/admin.service.js`; helpers `utils/groups.js`. Header: Groups link, Admin link for admins only.

## Calendar export (R3-1), cheat sheet (R3-3), concept map (R3-4) — agent R3-A

### Data
- `CalendarFeed` (`models/CalendarFeed.js`): `owner, subject (null = all subjects), tokenHash (sha256, unique, private),
  tokenHint (first 4 chars), lastUsedAt (written at most every 10 min), useCount`. One link per scope (creating a new one
  deletes the old). Deleted with the subject / account (cascade; `cascade.test.js` creates two).
- No other model changes. Cheat sheet and concept map are computed on every request from Topic (visible lists = hidden
  items removed, renamed titles), Question, ExamQuestion (matches refreshed via `refreshMatches`), mastery and TopicNote highlights.

### HTTP API (owner-scoped, 404 when not owned)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | /subjects/:subjectId/calendar.ics | `?tz=` (IANA) | `text/calendar; charset=utf-8` attachment (`X-Event-Count`) |
| GET | /calendar.ics | `?tz=` | same, every subject of the user |
| GET | /calendar/feeds | `?subjectId=` | 200 `{ feeds: [{ id, scope: all\|subject, subjectId, subjectName, tokenHint, createdAt, lastUsedAt, useCount }] }` (never the token) |
| POST | /calendar/feeds | `{ subjectId?: id\|null, tz? }` (strict) | 201 `{ feed, token, path: '/api/v1/calendar/<token>.ics' }` — token shown only here; replaces the scope's previous link |
| DELETE | /calendar/feeds/:feedId | — | 204 |
| GET | /calendar/:token.ics | **no auth**; token `[A-Za-z0-9_-]{32}` (24 random bytes, base64url) | `text/calendar`, `Cache-Control: private, max-age=300`, `X-Robots-Tag: noindex`; 404 for unknown/revoked tokens, deleted subjects, disabled accounts; 429 after 60 req/15 min per IP or 20 req/15 min per token |
| GET | /subjects/:subjectId/cheatsheet | — | 200 `{ cheatSheet: { subject { id, name, examDate }, generatedAt, topics: [{ id, title, order, level, mastery, examQuestionCount, isSupplementary, priority, items: [{ id, kind: term\|framework\|formula\|list\|point, term?, text, items? (list entries), score, rank (1..N over the subject), quality, defaultOff, reasons[exam\|questions\|weak\|developing\|highlight\|own\|frequent], signals { emphasis, questions, exam } }] }] (weak → developing → not started → strong, then priority), stats } }` |
| GET | /subjects/:subjectId/concept-map | — | 200 `{ conceptMap: { subject, generatedAt, nodes: [{ id 'topic:<id>'\|'term:<n>-<slug>', type, label, topicId, topicIds, weight 0..1, (topic) order, colorIndex, level, summary, (term) definition, frequency, questionCount, examCount }], edges: [{ source, target, kind: contains\|mentions\|definition\|narrower\|cooccurs\|exam\|shared, weight }], topics, stats { topicCount, termCount, totalTerms, edgeCount, truncated } } }` — ≤ 300 nodes, ≤ 1500 edges |
Cheat sheet and concept map are in `CACHEABLE_API` (offline reading); the calendar endpoints are not.

### ICS (`services/calendar/ics.js`, `events.js`)
RFC 5545: CRLF, lines folded at 75 octets on code-point boundaries, TEXT escaping (`\\ \; \, \n`), UTF-8. `PRODID
-//PrepMate//Study plan calendar 1.0//EN`, `METHOD:PUBLISH`, `NAME`/`X-WR-CALNAME`; feeds add `REFRESH-INTERVAL;VALUE=DURATION:PT6H`
+ `X-PUBLISHED-TTL`. Plan days → all-day `VEVENT` (rest days without tasks skipped), `UID plan-<subjectId>-<YYYYMMDD>@prepmate`,
SUMMARY `<subject>: <day title>` (✓ prefix when all ticked), DESCRIPTION kind · minutes, topics, tasks with ✓/• and the link,
`URL` = `<CLIENT_URL first origin>/subjects/<id>?tab=plan`, `TRANSP:TRANSPARENT`. Exam → `UID exam-<subjectId>@prepmate`,
all-day (exam dates are stored as UTC midnight) with `VALARM`s `-PT15H` (09:00 the day before) and `PT7H` (07:00 on the day);
a timed value would get a 2 h event with `-P1D` / `-PT2H`. `SEQUENCE`/`LAST-MODIFIED` = latest of plan generation / tick
time (seconds since 2024-01-01), `DTSTAMP` = now, so re-importing updates events instead of duplicating them.

### Engines (local, no AI)
- `services/studyAids/text.js`: Markdown stripping, `shorten`, `textQuality` (links, references, glued PDF words, fragments,
  junk terms such as "Literature"), stem phrase matching, `extractLists` ("Lead:" + bullets), `looksLikeFormula`,
  `findAcronymExpansions` ("SWOT" ← Strengths, Weaknesses, Opportunities, Threats), `FRAMEWORK_TERM_RE`.
- `services/cheatsheet/build.js` `buildCheatSheet(...)`: score = kind weight (framework/formula 1.15, term 1, list 0.95,
  point 0.8) × quality × (0.25 + 0.2·emphasis + 0.25·practice questions + 0.35·exam questions + 0.2 own + 0.2 highlighted) ×
  topic factor (weak 1.3, developing 1.12, strong 0.82; +6 % per matched exam question ≤ 4); the best two items of a topic get
  ×1.35/×1.12 (coverage); same term in two topics kept once; items with quality < 0.3 are `defaultOff`; ids are
  `<kind letter>-<sha1(normalised text)>` (stable across renames/regeneration).
- `services/conceptMap/build.js` `buildConceptMap(...)`: key terms merged by stems; single-word terms must occur as that word
  (s/z folded); co-occurrence normalised by frequency (≤ 4 per term); node weight from frequency, question/exam mentions, degree.

### Client
- `sections/CalendarExport/CalendarExport` (Download .ics + Subscribe dialog: create/replace/turn off, copy, webcal link,
  localhost warning) in the Study plan tab (per subject) and on the Dashboard header (all subjects); `services/calendar.service.js`.
- Route `/subjects/:id/cheatsheet` (`pages/CheatSheet`, outside the app chrome, `@page { size: A4; margin: 0 }`),
  `sections/CheatSheet/CheatSheetPaper` (3 columns per page; 2 pages = one 6-column flow clipped per page; binary search
  for the largest top-K that fits, re-run after fonts load), `cheatSheetModel.js` (prefs in localStorage
  `prepmate:cheatsheet:<subjectId>`: pages 1|2, size 8.5|9.5 pt, order importance|course, off/on item ids, off topics).
  "Cheat sheet" button in `SubjectHeader` (`extraActions` prop) when the subject has topics.
- Subject tab `map` ("Concept map", last), lazy `pages/Subject/ConceptMapTab.jsx` → `sections/ConceptMap/*`
  (`graphModel.js`: d3-force layout (300 ticks, seeded), filter, search, relations; `ConceptGraph` SVG pan/zoom/pinch/drag,
  focusable topic nodes, + / − / arrow keys; `ConceptPanel`; `ConceptList` list view). Dependency `d3-force` (ISC).

## Read-aloud (R3-2), email: password reset + verification (R3-9), Privacy Policy + Terms (R3-L) — agent R3-B

### Data
- `User` (additive): `emailVerified` (default **true** — accounts from before this feature count as verified; startup
  `migrateEmailVerification()` writes it; registration sets false), `emailVerifiedAt`, `emailVerification { tokenHash, expiresAt,
  createdAt, email }` (select:false, private; `email` = own address or the requested new one), `pendingEmail` (new address of a
  requested change until verified), `passwordReset { tokenHash, expiresAt, createdAt, email }` (select:false, private, 30 min),
  `termsAcceptedAt`, `termsVersion`. Only sha256 hashes of link tokens are stored (32 random bytes, base64url). Indexes on both
  token hashes. Public `user` gains `emailVerified, pendingEmail, termsAcceptedAt, termsVersion, termsUpToDate`.
- `MailOutbox` { user, to, subject, kind `verify_email|password_reset|password_changed|email_change_notice`, link, text,
  createdAt } — dev outbox when `SMTP_HOST` is empty; TTL index 7 days on `createdAt` (FerretDB has no TTL: `listOutbox()` deletes
  older entries itself). Deleted with the account (`account.service.js`, after `flushMail()`).
- `User.preferences.readAloud` (additive group): `{ rate 0.5..2 (1), autoReadCards (false), voiceEn|voiceLt|voiceRu|voiceAz|voiceTr
  ('' = automatic; browser voiceURI ≤ 300) }`, merged like the other groups (`PATCH /preferences { readAloud: {...} }`).
- `config/legal.js`: `LEGAL_VERSION` / `LEGAL_LAST_UPDATED` (2026-12-21), `MINIMUM_AGE` 16. Bump with the texts (client
  `pages/Legal/legalMeta.js` too): accounts with another `termsVersion` see the one-time notice again.

### HTTP API
| Method | Path | Body | Success |
|---|---|---|---|
| POST | /auth/register | + `acceptTerms: true`, `confirmAge: true` (both **required**, 400 otherwise) | 201 as before; stores terms version/time, sends a confirmation link (background) |
| POST | /auth/forgot-password | `{ email }` | 202 `{ ok, message }` — always the same answer; work runs in the background; ≤ 3 emails per address per hour (silent), 10 requests / 15 min per IP (429); disabled accounts get nothing |
| POST | /auth/reset-password/check | `{ token }` | 200 `{ valid }` |
| POST | /auth/reset-password | `{ token, password }` (register password rules) | 200 `{ ok }`; single use (conditional update on the hash), revokes ALL refresh tokens, marks the address verified, emails a "password changed" notice; 400 `RESET_LINK_INVALID` (unknown/used/expired/issued for an older address) |
| POST | /auth/verify-email | `{ token }` (no session needed) | 200 `{ verified, emailChanged, email }`; email change: the new address becomes the login (reset links for the old one die, role re-derived from ADMIN_EMAILS); 400 `VERIFY_LINK_INVALID`; 409 `EMAIL_TAKEN` |
| POST | /auth/verify-email/resend | — (auth) | 202 `{ sentTo }` (pending new address, else the unverified own one; old link replaced); 409 `ALREADY_VERIFIED`; 429 after 3 per hour per account |
| POST | /auth/me/email | `{ newEmail, password }` (auth) | 202 `{ user }` (`pendingEmail` set; link to the new address, notice to the old one); 403 `INVALID_PASSWORD`; 409 `EMAIL_TAKEN`; 400 same address; 429 after 5 per hour |
| DELETE | /auth/me/email | — (auth) | 200 `{ user }` — cancels the pending change (its link stops working) |
| POST | /auth/me/terms | `{ accept: true }` (auth) | 200 `{ user }` (current version accepted) |
| GET | /site-info | — (public, cached 5 min, offline-cacheable) | 200 `{ site: { operator { name, email }, dataLocation, ai { provider, external, externalName, externalLocation, ollama }, mailDelivery 'smtp'\|'outbox', legal { version, lastUpdated, minimumAge } } }` |
| GET | /admin/outbox | `page, limit ≤ 100` (admin) | 200 `{ total, page, limit, pages, delivery, retentionDays, entries: [{ id, to, subject, kind, link, text, createdAt, expiresAt }] }` |
| DELETE | /admin/outbox | — (admin) | 204 |

### Mail (`services/mail/`)
`templates.js` (every string in `STRINGS.en`; builders return `{ subject, text, html, link }`, brand layout, HTML-escaped),
`mail.service.js` (`deliverMail`, `queueMail`/`queueTask` background + `flushMail()`, `setMailTransport(fake)` for tests, outbox
list/clear, `logMailMode()` at startup), `keyedLimiter.js` (in-memory sliding window, one API instance). Business logic in
`services/authEmail.service.js`; routes in `routes/authEmail.routes.js` (mounted at the API root). Env: `SMTP_HOST, SMTP_PORT (587),
SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM, APP_URL` (links; default first `CLIENT_URL`), `OPERATOR_NAME, OPERATOR_EMAIL,
DATA_LOCATION`. Without SMTP the link is logged to the console in development (production logs only a pointer to the outbox).
Tests: `tests/helpers/setup.js` `registerUser` sends `acceptTerms: true, confirmAge: true` and `stopTestApp` flushes queued mail.

### Client
- Pages: `/forgot-password` (public-only), `/reset-password`, `/verify-email` (signed in or out; `hooks/useLinkToken.js` moves
  `?token=` into history state), `/privacy`, `/terms` (`pages/Legal/*`, `hooks/useSiteInfo.js`, print styles). Login "Forgot
  password?"; Register checkbox (links open in a new tab); Footer Privacy/Terms links; `components/AccountNotices` in `AppLayout`
  (unconfirmed email + Resend, one-time terms notice → `POST /auth/me/terms`); Account `#email` card (`sections/AccountEmail`:
  status, resend, change with password, cancel) and `#read-aloud` card (`sections/ReadAloudSettings`); Admin tab `outbox`
  (`sections/MailOutbox/OutboxPanel`). `AuthProvider` adds `reloadUser()` / `replaceUser(user)`.
- Read-aloud: pure modules `src/readAloud/` (`text.js` stripMarkdown / splitSentences / chunkSentence ≤ 180 chars,
  `language.js` en/lt/ru/az/tr detection, `voices.js` pickVoice (chosen → best of the language, offline prefers on-device;
  az → tr; else default voice; none → null) + notes, `segments.js` (topic: summary → explanation → key points → key terms; glossary;
  single texts), `controller.js` `SpeechController` (one utterance per chunk, pause = cancel + replay chunk, stale-event guard,
  watchdog, delayed speak after cancel), `highlight.js` (CSS Custom Highlight API `::highlight(pm-read-sentence|pm-read-word)` in
  `global.scss`)). `context/ReadAloudProvider` (one controller, voices + `voiceschanged`, 'none' after 2.5 s, stops on
  pathname/search change and `pagehide`), `hooks/useReadAloud`, `hooks/useReadAloudDoc` (stops when its document changes/unmounts),
  `components/ReadAloud/ReadAloudControls` (variants `bar` | `compact`; mark own UI with `data-read-aloud-skip`) and
  `CardReadAloud` (review: side button + auto-read). Used in `TopicNotes`, `Glossary`, `ReviewSession`, `QuestionCard` (model answer).

## Optional free local AI with Ollama (R3-6) — agent R3-C

`AI_MODE=local` (default) changes nothing. `AI_MODE=hybrid` (needs `AI_PROVIDER=local`) adds Ollama enhancements after the
local engine; `AI_PROVIDER=ollama` makes the local model write the whole pack through `produceWithAI`.

### Env (`config/env.js`)
`AI_MODE` (`local|hybrid`), `OLLAMA_URL` (`http://127.0.0.1:11434`), `OLLAMA_MODEL_SMART` / `OLLAMA_MODEL_FAST` (`gemma3:4b`),
`OLLAMA_TIMEOUT_MS` (300 000), `OLLAMA_GRADING_TIMEOUT_MS` (90 000, total budget per grading), `OLLAMA_CONCURRENCY` (1),
`OLLAMA_NUM_CTX` (8192), `OLLAMA_KEEP_ALIVE` (`10m`), `OLLAMA_GRADING` (true), `OLLAMA_HEALTH_CACHE_MS` (15 000).
`AI_PROVIDERS` gains `ollama`.

### Server
- `services/ai/providers/ollama.js`: plain `node:http` client (`GET /api/version`, `GET /api/tags`, `POST /api/chat` with
  `stream: false`, `format` = JSON schema, falls back to `"json"` on servers that reject schemas; strips `<think>` blocks;
  404 → `modelMissing`, not retried). `withSlot(fn, { priority, maxWaitMs, signal })`: one request at a time, higher priority
  first, `OLLAMA_BUSY` after `maxWaitMs`. `probe()` never throws.
- `generateJSON(args, options)` (additive): `args.schema`; options `provider` (name, e.g. `'ollama'` while `AI_PROVIDER=local`),
  `validate(parsed)` (replaces the task schema; throw `AIOutputError` to retry), `priority`, `maxWaitMs`, `signal`; default
  timeout = `provider.defaultTimeoutMs ?? AI_REQUEST_TIMEOUT_MS`; the thrown `ApiError` carries `cause` (last error).
- `services/localAi/`: `status.js` (`getLocalAiStatus({ force })` → `{ mode, enabled, enhancement, grading, state:
  not_reachable|model_missing|ready, ready, url, local, reachable, version, models[{ name, sizeBytes, parameterSize,
  quantization, family }], configured { smart, fast }, missing[], error, checkedAt, queue { active, waiting }, recommended[] }`),
  `prompts.js` (translate_topic / translate_markdown / translate_glossary / simple_explanation / grade prompts, JSON schemas,
  strict validators: same item counts, plausible length ratio, no leaked tags; simple-explanation sentences without valid
  source numbers → `grounded: false`; engine-written texts (i18n headings/tips) are never treated as material),
  `tasks.js` (`gradeWithLocalAi` → result or null, `runLocalAiTest`), `enhancement.service.js` (worker + API services).
- Grading: `gradeOpenAnswer` with `AI_PROVIDER=local|ollama` tries the local AI when enabled (not for answers that copy the
  question) and falls back to the local grader (`gradeOpenAnswerFree`, also used by the self-test and by timed exams); `localAi/swapCheck.js` then looks for two things that
  changed places (names blanked, the model only matches descriptions): at most 3 points; returns `gradedBy: 'local_ai'|'local'` only when the local AI is enabled
  (default response shape unchanged). Feedback ends with "Graded by the local AI on this computer (model)…" (en/az/tr/lt/ru).
- Pipeline: after a generation that produced topics, `scheduleEnhancementAfterGeneration` (never throws, ≤ 2 s health check)
  sets `Job.result.enhancement` (`queued|skipped`; absent when off) + `enhancementNote`; when skipped the note is also a job warning.
- Worker (in-process, one run at a time): phases translate → glossary → simple; each item re-reads the topic, works from the
  student's visible version and stores fingerprints; stops on Skip, subject deletion, or a newer generation job (not the one
  that queued it); Ollama gone mid-run → `failed`/`partial` with a note. Startup: running/queued runs → `interrupted`
  (`recoverInterruptedEnhancements`), shutdown: `stopEnhancementQueue`.

### Data
- `TopicTranslation` { owner, subject, topic, language, sourceLanguage, title, summary, explanation, keyPoints[],
  keyTerms[{ term (English, unchanged), translatedTerm, definition }], simple[{ text, grounded }], hashes { text, terms, simple },
  model, textAt, termsAt, simpleAt } unique (topic, language). The Topic is never modified by the local AI.
- `AiEnhancement` (one per subject, replaced by each run) { owner, subject, job, trigger generation|manual, language, status
  queued|running|completed|partial|failed|skipped|cancelled|interrupted, phase, step ("Translating with local AI (3/15)"),
  done, total, failed, note, model, queuedAt, startedAt, finishedAt }.
- `Subject.localAi { translate?, simple? }` (unset = on). `Job.result.enhancement`, `Job.result.enhancementNote`.
- Cascade: subject and account deletion remove both collections; regeneration: translations of removed topics are deleted at
  the next run and never listed.

### HTTP API (auth; subject routes owner-scoped, 404 when not owned)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | /local-ai/status (admin only, else 403) | `?refresh=true` | 200 `{ localAi: status }` |
| POST | /local-ai/test (admin only, else 403) | `{ language? }` (default: preferred language, `en` → `az`; 10 / 10 min per user) | 200 `{ test: { ok, state, language, input, output, model, ms, error? } }` |
| GET | /subjects/:subjectId/local-ai | — | 200 `{ localAi: { enabled, state, model, language, languageName, settings { translate, simple }, run \| null } }` |
| PATCH | /subjects/:subjectId/local-ai | `{ translate?, simple? }` (strict, ≥ 1) | 200 `{ settings }` |
| POST | /subjects/:subjectId/local-ai/run | — ("Translate now" / "Continue") | 202 `{ run }`; 409 `LOCAL_AI_OFF`, `LOCAL_AI_NOT_READY` (message says what to do), `JOB_IN_PROGRESS`, `NO_TOPICS`, `ENHANCEMENT_RUNNING` |
| POST | /subjects/:subjectId/local-ai/skip | — | 200 `{ run }` (cancelled; finished work kept) |
| GET | /subjects/:subjectId/translations | — | 200 `{ language, languageName, translations: [{ id, topicId, language, sourceLanguage, title, summary, explanation, keyPoints, keyTerms, simple, has { text, terms, simple }, stale { text, terms, simple }, model, updatedAt }] }` (in `CACHEABLE_API`) |
`GET /admin/system` gains `localAi` (status).

### Client
`services/localAi.service.js`, `hooks/useLocalAi.js` (polls every 3 s while a run is active; view `original|translated` per
subject in localStorage), `utils/localAi.js` (`applyTranslation` — tested), `sections/LocalAi/` (`LocalAiSettings` = Account
`#local-ai`, `LocalAiSubjectPanel`, `LocalAiAside` under the study-pack panel, `NotesViewSwitch`, `TopicLocalAi`),
`pages/Subject/GlossaryTab.jsx`. `TopicNotes` accepts `renderTopicExtras(topic)` (rendered under the topic header); in the
translated view NotesTab passes no `onTopicsChange` (read-only). Admin → System shows mode, Ollama state, models, queue.

## Interface languages (R3-7) — English, Azerbaijani, Turkish, Lithuanian

### Client (`client/src/i18n/`)
- `core.js`: small store without a framework, usable in and outside React. `t(key, params)`, plural objects chosen with
  `Intl.PluralRules`, English fallback. `useT()` and `<Trans>` for React (`<Trans>` builds elements, no raw HTML).
- `locales/<lang>/<feature>.js`: one file per feature, one lazy chunk per language; `legal.js` is a separate chunk.
- `azFormat.js`: Azerbaijani dates, numbers and lists. Chrome only has a stub of that locale, so `Intl` cannot be used for it.
- `serverRules.js` + `serverText.js`: English display texts the API sends as data (plan tasks, tips, file errors) → keys.
- `utils/errors.js`: API errors are translated by server text, then by `error.code`, then by HTTP status.
- Tests: same keys, placeholders and plural forms in all four languages; no hard-coded text in JSX (`hardcoded.test.js`).

### Data and API
- `User.preferences.uiLanguage: 'en' | 'az' | 'tr' | 'lt' | null` (null = never chosen). Accepted by `PATCH` preferences and, optional,
  by `POST /auth/register`. It is separate from `preferredLanguage` (translation of the notes);
  headings, explanations and feedback follow `uiLanguage`.
- Emails are written in the recipient's `uiLanguage` (`services/mail/templates.js`).

## Round 3 server review (R3-E) — additions to the sections above
- `POST /subjects/:id/generate` accepts `tz` (IANA zone): the study plan starts on the student's own "today".
- Local AI state `off` when `AI_MODE=local`; no request is sent to Ollama in that mode.
- Cheat sheet and concept map: 422 `NOTES_TOO_COMPLEX` when they cannot be built in time; 60 requests per 5 minutes per user.
- `OCR_MAX_PENDING_PER_USER` (default 10): further scanned files are stored as failed with an explanation.

## Round 4 (22 Dec 2026): sources, slide pictures, chat, recordings, MP3, backups
- Sources: `Topic.sources = { files, items: ["hash.file.number"] }`; the hash of a sentence is `services/local/sourceKey.js` on the server and
  `utils/sources.js` on the client (keep both the same). Pictures: `Material.pages { images, figures }`, files in `PAGES_DIR` (uploads/pages),
  `GET /materials/:materialId/pages/:number`. They are deleted with the material, subject or account.
- Chat: `POST /subjects/:id/chat` (`answerIn: 'materials' | 'question'`), only from the student's materials, needs Ollama (`AI_MODE=hybrid`). Greetings, thanks and "who are you" are answered on the page without a request (`sections/SubjectChat/smallTalk.js`, `chat.talk.*`). When nothing in the materials fits, only the online AI is asked: the local model invents facts then.
- Online AI (optional, 25 Dec 2026): `ANSWER_AI=gemini|openai|anthropic` (`services/answerAi`) answers in the chat and grades open answers, nothing else. One attempt, `ANSWER_AI_DAILY_LIMIT` requests a day (200, in memory), a pause after 429/5xx (1 min) or a wrong key (10 min); then Ollama, then no AI. On a public address `ANSWER_AI_PLAN` must be set; with `free` the online AI is off for visitors from the EEA, Switzerland, the UK or an unknown country (`answerAi/region.js`, header `x-vercel-ip-country`), and the chat says where the texts go. Without its key it is only off (a warning in the log). Chat reply has `online`; grade has `gradedBy: online_ai`.
  The conversation is kept in the browser only and removed at logout.
- Recordings: .mp3 .m4a .wav .ogg .opus .aac .flac up to `MAX_AUDIO_SIZE_MB` (300); `Material.kind = 'audio'`, same queue as OCR.
  `services/lecture/worker.py` (Whisper large-v3-turbo); model from `npm run lectures --prefix server`.
- Read-aloud: `/speech/voices` returns `mp3`; `POST /speech/mp3`, `GET|DELETE /speech/mp3/:id`, `GET /speech/mp3/:id/file`.
- Backups: `BACKUP_ENABLED`, `BACKUP_DIR`; once a day, the last 14 are kept; `/admin/backups` (admins only). Without the mail outbox and the audit log.

## Round 5 (22 Dec 2026): answering from memory, shared lists, design v3
- **Recall** (`routes/recall.routes.js`, `services/recall*`, model `RecallAttempt`): the student answers the lecturer's exam questions with the
  slides closed, ticks the ideas they wrote, and gets a state: none, part, once, known. Without a slide to compare with (`uncovered`) the student
  marks the own answer (`self`: none, part, full; 409 `QUESTION_NOT_COVERED` without it). A question returns
  after 1 day (missed), 3 (part), 4, then 10, then 21 days (full), never later than the day before the exam. Three questions a day.
- **Matching** (`services/examQuestions/{engine,lexicon,passages,retrieval}.js`, `services/matching`): finds the slides that answer a question; says so when
  there are none. `MATCHING_MODEL=on` adds a local model (off by default: it was not clearly better). Old questions are matched again at the next list call.
- **Shared lists** (`share.*`, model `SharedList`): a public link `/lists/<token>` to the questions of a subject. Tokens are masked in the logs.
- **Usage events** (model `UsageEvent`): counts only, no texts.
- `npm run dev` uses the database `prepmate_dev` (`server/dev.env`); `npm run local` uses the real one.
- **Client pages**: `/today`, `/setup`, `/subjects/:id/questions` (now opens the part "Exam questions"), `/subjects/:id/questions/:questionId`, `/lists/:token`.
- **Frame** (`layouts/AppLayout`): `Sidebar` (full from 1280 px, icons from 1024 px), `TopBar`, `BottomNav` (below 1024 px). `Header` is for public pages only.
  `SubjectsProvider` holds the list of subjects; `useSubjects()`, `useSubjectColour(id)`. The services send `SUBJECTS_CHANGED` after a change.
- **Look**: every subject is a notebook: `data-subject="1…8"` on a parent gives `$subject-cover`, `$subject-ink`, `$subject-tint`. Yellow `$mark` = where the
  student is. Every page starts with `components/PageHeader`; the parts of a subject are listed once, in `sections/SubjectNav/subjectSections.js` (see "Calm subject pages" in Design v4).

## Round 6 (23 Dec 2026): voice and handwriting answers, last day, notifications
- **Answer without typing** (`services/recall/answerInput.js`, client `sections/Recall/{AnswerTools,useRecorder,answerFiles}`): `GET /recall/tools` → `{ voice, photo }`
  (buttons are hidden when the model is missing); `POST /recall/speech` and `/recall/photo`, multipart field `file`, up to 25 MB → `{ text }`. The text is added
  to the answer sheet, the student corrects it. The file is deleted at the end of the request, also when the student cancels.
  Speech: Whisper, own queue, only the languages of `ai/languages.js`. Photo: the Ollama model, if it has the capability `vision`; JPEG only (the client converts).
  A small model invents text for an empty page, so `recall/ink.js` counts the pen strokes first, and the model says what it sees before it copies. Codes:
  `NO_SPEECH`, `NO_WRITING`, `NOT_A_RECORDING`, `NOT_A_PICTURE`, `VOICE_UNAVAILABLE`, `PHOTO_UNAVAILABLE`.
- **Last day** (`/subjects/:id/last-day`, `GET /subjects/:id/recall/last-day`): open questions with their ideas, gaps, weak topics, the top of the cheat sheet.
  `?from=last-day` on a question brings the student back there. Its content (`sections/LastDay`) stands above the plan of the subject when the exam is today or tomorrow.
- **Notifications while PrepMate is closed** (`services/push*`, model `PushSubscription`, `/push/{key,subscription,test}`; client `pwa/push.js`, `public/push-sw.js` with
  scope `/push/`, apart from the offline worker): switched on per browser in Account. `push/reminders.js` looks every minute, uses `preferences.reminder` and the
  time zone of the browser, sends once a day (up to 90 minutes late) and only when something is left. Keys: `PUSH_KEYS_FILE` (made on first use). Only the push
  services of the browsers are accepted as addresses. Needs https, except on the computer itself. Not in backups.

## Design v4 (23 Dec 2026): "Refract"

Replaces the colours, fonts and surfaces of design v3; its structure stays (subject = notebook with its own colour, `PageHeader`, grouped parts of a subject).
The reference is Hallmark's theme Refract: sunlit plaster, one pool-blue signal, light on water.

- **Tokens.** Values live only in `styles/_theme.scss` (light and dark map, same names), SCSS names in `_variables.scss`. `styles/theme.test.js` checks
  that both maps match and that the text and field-border pairs reach 4.5:1 and 3:1. No literal colours in components. Exceptions: printed paper, slides (always white),
  the reader's own highlighter colours.
- **Dark theme** (redone 23 Dec 2026, the first one was very bad: nearly black, every layer the same, pictures dark on dark). Navy layers, each clearly lighter than the one
  below (`paper`, `surface`, `surface-raised`, `pick`), a full blue button with white text, subject colours that stay colourful. Drawings keep white paper and dark ink
  in both themes (`$picture-paper`, `$subject-mark`); only the water of the public pages is dimmed (`--pm-water-veil`).
- **Type.** Funnel Display 400 for headings, Funnel Sans for the rest (`styles/_fonts.scss`). The fonts have no `ə`: `assets/fonts/funnel-schwa` adds it.
- **Slides become questions** (`components/SlideScene`): the picture inside the app, in the colour of the subject (dashboard, invitation to a group). On the dashboard the pages arrive once when it opens. Small spots of colour: `@include subject-ground`. Never put text straight on it:
  use a clear panel (`color-mix(in oklab, $surface 94%, transparent)`).
- **Pictures of subjects** (`components/SubjectCover`, 18 drawings in `Motif.jsx`): on the card and in the head of a subject. Without a choice a subject gets one
  that fits its name, and no two the same (`utils/subjectCovers.js`). The button on the card opens `sections/SubjectCoverModal`: another drawing or an own photo.
- **Light on water** (`components/WaterLight`) only on public pages: home page, login and password pages, 404. It moves, has a pause button and stands still with reduced motion. The pointer moves the water: `surface.js` is the wave equation on a coarse grid (a ball under the pointer, a raft for what lies on the water), `water.js` draws it. Bodies in the water are round: straight waves draw squares, and nothing may look like the tiles of a pool. `@include water` is the still picture under it.
- **Login and sign-up** (`sections/AuthShell`): `AuthFrame` is the route around these five pages with the water and one short panel in its middle (beside a long form: in the middle of the part in sight): a title and three words with icons, no sentences. From lg up the water is beside the form, on narrower screens the form lies on it. Titles are centred at every width. What PrepMate does is told on the home page. Coming in: the card rises, words and fields follow one after the other, the panel falls on the water and is rocked by the waves. When one of these pages follows another, only the form moves, from the side. All this waits for the end of the opening scene (`#splash[data-leaving]`); nothing of it with reduced motion.
  It must not look like a swimming pool: no tiles.
- **Fields that check themselves** (`components/EmailInput`, `components/PasswordInput/NewPasswordInput`; rules in `utils/validators.js`, the same as in `auth.validation.js` on the server): a right address gets a tick;
  what is wrong with it, or a slip in a well-known domain ("gmial.com"), is said once the field is left. Below a new password stand its four rules, each with a tick as soon as it is kept, red only after the field is left.
  A space cannot be typed; a pasted one stays and is marked, a password is never changed silently.
- **Waiting for the server** (`AuthSubmit`, the button of the login and password forms): the pill draws together to the logo, slides fly into it, the panel jumps on the water (`AuthWork`), the rest steps back. After a no the pill is back.
  After a yes the app opens from this logo (`utils/enterApp.js`, given to `login` and `register` of `AuthProvider`): a circle grows over the old page and the logo flies to `data-logo-mark` (View Transitions). The screen stands
  still for 0.6 s at most until the new page is made. With reduced motion there is only the spinner of the button.
- **Logo**: round notebook, cobalt with a yellow mark (`components/Logo`, `public/favicon.svg`, `public/icons`).
- **Controls** are pills; ink button (`accent`) = the main thing to do now, blue button (`primary`) = confirm, white = the rest. Chosen option (filters, switches): `$pick`.
- **Where you are** (24 Dec 2026) looks the same everywhere: shallow water, `$mark` with `$mark-text`, in the sidebar, bottom menu, tabs, parts of a subject and topic list. Host: `@include place-host`. Ink is only for the main button.
- **Shared parts** (24 Dec 2026; short guide: `docs/ui-design-system.md`, why no library was added: `docs/ui-ecosystem-research.md`). Tick boxes: `components/Checkbox`. Short tips: `data-tip` instead of `title`
  (one `TooltipHost`; the element still has its own name). Loading: `components/Skeleton` in the frame of the real thing, so that nothing jumps; while a page loads the footer is hidden. Charts about the student:
  `ChartFrame` + `useChartCursor` (mouse, finger, arrow keys, the numbers as a list) + `utils/chart.js`. Search in lists: `utils/searchText.js` (finds Turkish and Azerbaijani letters by plain ones).
- **Layers and times** have names: `$z-*`, `$duration-exit`, `$duration-wait` in `_variables.scss`; `styles/tokens.test.js` refuses loose ones. `EXIT_MS` in `utils/motion.js` is the same time for `Modal` and `Toast`.
- **Motion** only on `transform`, `opacity` and `clip-path`; focus rings appear at once.
- **From one choice to another** (23 Dec 2026): never a jump. The pill behind the chosen button is `components/Glider` (host: `@include glider-host`; the chosen button has no background of its own; it slides and
  stretches, only `clip-path`). Already in `Tabs`, `SegmentedControl`, `ThemeToggle`, the menus and the topic list. The content below moves to the same side: `useViewSwap(name, shown)` for the element with
  `data-swap-area={name}` (View Transitions; older browsers and windows get a simple movement). `Tabs` does it for its `TabPanel`; `SegmentedControl` with `swaps="name"`. A menu above the moving part needs a
  `view-transition-name`. With reduced motion everything changes at once.
- **Opening scene** (23 Dec 2026): `#splash` in `client/index.html`, with its CSS, so that it is the first thing painted: three slides become the logo, and the logo flies to its place on the page (`data-logo-mark`).
  `utils/splash.js` ends it when the page is there (`main` or `h1`, no `data-page-loader`), after 4 s at the latest; a click or a key skips it. Not with reduced motion, in print, on `/print` and `/cheatsheet`.
  `splash.test.js` compares its logo and its ground with `Logo.jsx` and the theme colours of the page.
- **Calm subject pages** (23 Dec 2026, chosen by the owner: nothing lost, but only what is needed now is in sight). Four places instead of fourteen parts (`subjectSections.js`): Plan (today, progress), Read (notes, ask,
  glossary, map), Practise (cards, questions, exam questions, mock exams), Files. Only the open place shows its parts. The addresses `?tab=…` are the old ones. A subject opens with the plan, an empty one with the files.
  Rules for each part: one ink button (`accent`) for the next step, about five buttons in sight, no sentences that explain what can be seen, lists begin with five rows and "Show all". Statistics, settings and rare tools
  are in closed rows (`components/Fold`) or in "⋯" (`components/MoreMenu`: subject, topic, file). A tool is never taken out, only put one touch away.
  `StudyPlan` begins with the one next task (`planTask.js`: which part of the subject belongs to a task). The mistakes are a view of the questions (`?view=mistakes`). `ExamQuestions` has the list and how well each
  question is known. The map begins with the strongest links (`strongest` in `graphModel.js`). Files become a study pack by themselves, see "First minutes and the daily way".
- **Admin overview** (23 Dec 2026): `sections/Admin/Overview.jsx` asks again every 20 s while somebody looks at the tab. A `MetricTile` counts to its new value, shows two weeks as bars and opens its 30 days in
  `DailyBarChart`; rings and meters below. Bars are cut to their height with `clip-path` and move when the number changes. Colour: the hue of `data-subject` with `$chart-l`; `$chart-fail` only for what failed.
- **Theme** is set before the first paint by the script in `client/index.html`. When that script changes, put its new hash in `server/src/config/inlineScripts.js`.
- **Home page pictures** (`assets/screens`, 4 languages x 2 themes x 2 sizes) are real screens of the app with made-up subjects. Take them again when those pages change.

## First minutes and the daily way (25 Dec 2026)

Who uses it: (a) a student the evening before the exam with one PDF, who needs a question now; (b) a student with the lecturer's list, often in another
language than the slides; (c) a student with weeks left, who needs a small daily habit. Rules that follow from them:
- **One file is the start.** `sections/StartFile` is the same on the home page, the empty dashboard, `/today` without subjects and `/setup`. No form: the name comes
  from the file (`subjectName.js`), the exam date is asked for at the end of the first day (`EndOfDay`), a list can be added in the subject (`/setup?subject=…`, `SetupForm`).
  Files chosen before sign-up wait in memory (`waitingFiles.js`), `/setup` takes them after it. Then `setupRunner` waits for the pack and opens `/today?subject=…`.
- **The server gives the first questions** (`addFirstQuestions`, origin `suggested`) with the first pack of a subject without a list.
- **Later files**: `SubjectView` starts `parts: ['notes']` by itself. Only new topics get questions (and suggestions, when the subject has no list of its own); old
  questions follow their topic (`matchTopics`), ticked plan tasks stay (`reschedulePlan`). Test: `tests/api/laterFile.test.js`.
- **From a file to notes nobody has to look for a button.** `sections/PackStart` stands where the notes will be (and on top of Files) until there are some: reading, working, or one big button
  after a failure. `packState.js` decides (tested): files that no job has seen, and a first pack cut off by a restart, start by themselves. Nothing that is needed to go on may be only in "⋯".
- **A lecture uploaded as "the lecturer's questions" becomes study material** (`looksLikeQuestionList` in `examQuestions/parse.js`; at the upload, after OCR). A real list stays a list; "Make notes from this file"
  uses it for notes too and keeps its questions (`keepQuestions`).
- **Several servers on one database** (Vercel starts new ones at any time): `jobs/lease.js`. Who works on a job or a scan gives a sign of life every 10 s; only without one for 60 s it counts as interrupted.
- **"Not in your slides" is no answer.** The matcher compares words, so other wording or another language finds nothing. Say it once, quietly, at the question itself; never in lists.
- **One place for today**: `/today` has the question, below it a closed row with cards, tasks and the daily goal. The dashboard is only the subjects.
- **Nothing opens by itself in the first minutes**: the opening scene plays once in a tab, the email line comes after the first day (dashboard) or on the account page.

## Security rules before the launch (24 Dec 2026)

- **Isolation:** `tests/api/isolation.test.js` reads every route from the routers. A new route needs `requireAuth` and, with an id in its
  path, a request in the right shape in that file; another student must get 404. Report: `docs/pre-launch-security-audit.md`.
- **Login:** 20 tries per network and 30 wrong ones per email address in 15 minutes (`loginLimiter`); a login or password reset clears the second.
- **Age:** sign-up needs `confirmAge`; the day is in `User.ageConfirmedAt` (null = account from before).
- **Limits:** `MAX_SUBJECTS_PER_USER` (100), 409 `SUBJECT_LIMIT_REACHED`.
- **Deleted accounts:** `DeletedAccount` keeps only the id and the day, so that `restoreBackup` deletes them again.
- **Settings:** `assertEnv()` stops a public server with missing or false settings (`tests/unit/envProduction.test.js`).
- **Privacy policy:** when a feature stores or sends something new, change `legal.js` in four languages and the two dates (`config/legal.js`, `legalMeta.js`).

## Postgres below the models (25 Dec 2026)

- `DATABASE_URL` set: `src/db/postgres.js` replaces the driver calls of every Mongoose collection; without it MongoDB is used. Services and
  queries are the same for both: keep writing Mongoose.
- `src/db/schema.js`: one table per collection (`id`, `seq`, `doc json`) in the schema `prepmate`, unique and other indexes from the models. Made at the
  start when the models changed (`_meta.version`). A changed index with the same fields is not replaced: drop the old one by hand.
- `src/db/documents.js`: filters, updates, projections, groups in JavaScript, shared with the database in memory of the tests. An unknown operator is
  refused: add it there. A filter on a field inside a list cannot use an index.
- Changes lock their rows (`for update`) in a transaction. `bulkWrite` is all or nothing.
- Tests on a real Postgres: `DATABASE_URL_TEST=postgresql://... npm test` (only a server for tests; schemas `test_<pid>`).
