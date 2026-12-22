# PrepMate extensions — plan and team rules

Everything stays free and AI-free by default (local engine). Read CONTRACT.md and README.md first.

## Features and waves

| # | Feature | Wave | Owner |
|---|---|---|---|
| 1 | Official exam question lists → mapped to topics, answer outlines | 1 | agent W1-A |
| 7 | Search across all notes (all subjects of the user) | 1 | agent W1-A |
| 2 | Flashcards with spaced repetition (SM-2) | 1 | agent W1-B |
| 9b | Anki / CSV export of cards | 1 | agent W1-B |
| 3 | Weak-topic tracking (mastery per topic) + "weak topics only" mock | 1 | agent W1-C |
| 4 | Timed exam simulation | 1 | agent W1-C |
| 8 | Progress dashboard (per subject and across subjects) | 1 | agent W1-C |
| 5 | Notes editing: rename topics, edit/hide sentences, personal notes, highlights | 2 | W2-A |
| 9a | Print / PDF export of notes | 2 | W2-A |
| 6 | OCR for scanned PDFs (free, local) | 2 | W2-A |
| 10 | PWA: installable, offline reading | 2 | W2-B |
| 11 | Daily goal + reminders (in-app + browser notifications) | 2 | W2-B |
| 12 | Pomodoro timer, dark mode | 2 | W2-B |
| 13 | Study groups (share question sets / quiz rooms, never materials) | 3 | W3 |
| 14 | Admin panel (usage stats, users, errors) | 3 | W3 |

## Subject page tab order (final)

`materials, notes, exam-questions, flashcards, questions, mock-exams, progress, plan, glossary`
Each wave adds its own tab ids to `TAB_IDS`/`tabs` in `client/src/pages/Subject/SubjectView.jsx`.

## Rules for working in parallel (several agents edit this repo at the same time)

1. **Own new files.** Put your feature in NEW files/folders: server `models/<Name>.js`, `routes/<feature>.routes.js`,
   `controllers/<feature>.controller.js`, `services/<feature>.service.js`, `validations/<feature>.validation.js`,
   `tests/api/<feature>.test.js`, `tests/unit/<feature>*.test.js`; client `sections/<Feature>/`, `services/<feature>.service.js`,
   `pages/Subject/<Feature>Tab.jsx`, `hooks/use<Feature>.js`.
2. **Shared files** — edit only with small, additive Edit-tool changes, and Read the file immediately before every edit
   (another agent may have changed it a minute ago). Never reformat or rewrite them:
   `server/src/routes/index.js`, `server/src/models/index.js`, `server/src/config/env.js`, `server/.env.example`,
   `server/src/app.js`, `client/src/pages/Subject/SubjectView.jsx`, the client router file, `components/Header`,
   `pages/Dashboard`, `README.md`, `CONTRACT.md` (append a section for your feature).
3. **Existing models**: add fields only if essential (additive, with defaults), never rename/remove.
4. **Owner scoping** everywhere (`owner: req.user.id`, 404 when not owned), zod validation, ApiError codes, asyncHandler —
   same patterns as the existing code. Global `sanitizeFilter` is on: wrap operator objects in filters with `mongoose.trusted()`.
5. **Deleting** a subject / account must also delete your new collections' documents (extend the existing cascade in
   `subject.service.js` / `account.service.js` with a small additive edit).
6. **Regeneration** replaces topics/questions: your feature must survive it gracefully (re-link by title or drop stale refs).
7. **Tests**: FerretDB test DB at `mongodb://127.0.0.1:27017` (per-file DB names as in tests/helpers/setup.js). Run your own
   tests plus the full suite before reporting. If a failure is clearly caused by another agent's half-finished work, say so
   instead of "fixing" their files.
8. **UI**: English UI, consistent with the existing design system (`client/src/styles`), SCSS Modules, one folder per
   component, loading/empty/error states, accessible, responsive (360 → 1440), no new UI kits.
9. No paid services, no network calls at runtime to third parties; npm packages only if clearly worth it (check licence).

## Colours and theming (since W2-B, dark mode)

- Never hard-code colours in SCSS modules: use the tokens from `styles/_variables.scss`. They are CSS custom properties
  with light and dark values (`styles/_theme.scss`), so Sass colour functions (`rgba($x, .2)`, `mix()`) do not work on
  them — use `color-mix(in srgb, #{$x} 20%, transparent)`.
- `$ink-800/900/700` are heading/strong-text colours (light in dark mode). For the dark "ink" panels use
  `$ink-surface` with `$text-on-dark`; text on solid accent/success/danger fills: `$on-accent` / `$on-solid`.
- Print styles get the light tokens automatically. New read-only GET endpoints that should work offline: add them to
  `CACHEABLE_API` in `client/pwa/sw.js`.

## Notes from W3 (study groups #13, admin panel #14)

- Privacy rule for groups: only `SharedSet` snapshots (selected questions/outlines, copied fields only) and quiz rooms are
  visible to other members. Never read materials, `Material.text`, `TopicNote` (notes/highlights), `ExamQuestion.userAnswer`
  /`confidence`/`practice` or outline `source` into anything a group can see. Members see each other's names, never emails.
- `Question.origin.kind === 'shared_set'` marks questions a student copied from a group; regeneration keeps them
  (`filters.staleQuestions` in `generation/pipeline.js`) and re-links them by `origin.topicTitle` (`relinkCopiedQuestions`).
  If you change how questions are replaced, keep both.
- `User.role` comes from `ADMIN_EMAILS` only (`services/access.service.js`); `requireAdmin` re-checks role + email + disabled.
  Disabled accounts are rejected by `requireAuth` through an in-process id cache (one API instance).
- Live endpoints (`/rooms/*`, `/invites/*`, leaderboard, practice runs) must stay out of `CACHEABLE_API`; group list, group
  page, set list and shared sets are cached for offline reading.
- `GET /rooms/:id` is exempt from `apiLimiter` (see `ROOM_POLL_PATH` in `middlewares/rateLimiters.js`) and limited per user in
  `routes/groups.routes.js`.
- New colour use follows the token rules: quiz answer tiles use `$primary/$accent/$teal/$warning` 100/700 pairs plus a letter,
  correct/wrong use success/danger with an icon; admin charts use `$primary-500` bars and `$danger-500` for failures (legend).

## Notes from QA (after all waves)

- Mongoose 9 (MongoDB driver 7, fixes the driver advisories): use `{ returnDocument: 'after' }` instead of the deprecated
  `{ new: true }` in `findOneAndUpdate`. Node.js 22.13+ is required everywhere (`engines`).
- FerretDB (SQLite backend, the test database) locks a whole database when ONE update command carries 100+ statements
  (`bulkWrite` of `updateOne`s). Write bulk updates in batches of ≤ 50 (see `SYNC_WRITE_BATCH` in `flashcard.service.js`).
- `tests/api/cascade.test.js` uses every feature, deletes a subject and the account, and fails if any document still
  mentions the user or subject — and if its fixture does not touch every model. A new model needs a cascade line in
  `subject.service.js`/`account.service.js` and a line in that fixture.
- Shared sets: question explanations cite file names ("… in your materials (Week 3.pdf, slide 4) …"); `shareSet` strips
  the subject's file names (`sourceStripper`) like outline sources.

## Round 3 (Dec 21) — features and owners

| # | Feature | Owner |
|---|---|---|
| R3-1 | Calendar export (.ics) of study plan + exam dates | agent R3-A |
| R3-3 | One-page cheat sheet per subject (print/PDF) | agent R3-A |
| R3-4 | Concept map (topics ↔ key terms graph) | agent R3-A |
| R3-2 | Read-aloud (Web Speech API, free) for notes | agent R3-B |
| R3-9 | Email: password reset + email verification (SMTP via nodemailer, dev outbox fallback) | agent R3-B |
| R3-L | Privacy policy + Terms of use pages | agent R3-B |
| R3-6 | Optional free local AI via Ollama (translation of notes, richer explanations, AI grading) | agent R3-C |
| R3-7 | UI language: English, Azerbaijani, Turkish, Lithuanian | done (see CONTRACT.md) — new UI text: add the key to all four languages |

Agents R3-A/B/C work in parallel: same rules as above (new files, small additive edits to shared files, Read right before every Edit).

## Notes from R3-B (read-aloud, email, legal pages)

- `POST /auth/register` now **requires** `acceptTerms: true`. Tests: use `registerUser()` from `tests/helpers/setup.js` (sends it)
  or add the field yourself. The public `user` object gained `emailVerified, pendingEmail, termsAcceptedAt, termsVersion,
  termsUpToDate`.
- Emails go through `services/mail` (`queueMail`, background, `flushMail()` before dropping a DB). Without SMTP they are stored in
  `MailOutbox` (cascade: account deletion). New email kinds: add a builder + strings in `services/mail/templates.js` and the kind to
  `MAIL_KINDS`.
- Read-aloud: to make text readable elsewhere, render `<ReadAloudControls id="unique:doc" segments={[{ id, label, text }]} />`
  (`readAloud/segments.js` helpers strip Markdown); add `containerRef` to highlight sentences inside an element and
  `data-read-aloud-skip` on your own controls inside it. Only one document speaks at a time; it stops on navigation.
- Legal pages read facts from `GET /site-info`. If you add a feature that stores new personal data or sends data to a third party,
  update `client/src/pages/Legal/Privacy.jsx` and bump `LEGAL_VERSION` (`server/src/config/legal.js`) + `LEGAL_LAST_UPDATED`.
