# PrepMate

Turn your lecture slides and course materials into an exam plan.

Students create a subject per exam, upload their materials (PDF, DOCX, PPTX, TXT, MD) and press
**Generate**. PrepMate builds:

- topic-by-topic study notes in simple language, with headings and explanations in the language of the interface,
  with the English academic terms kept in parentheses
- a clear warning wherever content is **not** in the uploaded materials
- a glossary of key terms
- predicted exam questions (multiple choice + open) with model answers and likelihood
- a day-by-day study plan up to the exam date
- interactive mock exams, one question at a time, every answer scored out of 10 with feedback

Everything above is produced by PrepMate's own **free local engine** by default: classic text
analysis (sentence ranking, key-phrase and definition extraction, TF-IDF similarity) running on
the server. **No AI service, no API key and no costs.** Optionally, the owner can switch to
**Claude**, **OpenAI (ChatGPT)** or **Google Gemini** (`AI_PROVIDER`), which use that company's paid
API with the owner's own key.

## Tech stack

| Layer | Technology |
|---|---|
| Client | React 18, Vite, React Router, SCSS Modules, axios, react-markdown |
| API | Node.js 22.13+, Express 5, Mongoose 9, zod, multer, JWT, bcrypt |
| Database | MongoDB (local or MongoDB Atlas) |
| Engine | own local NLP engine (only an English word-frequency list from `wordsninja`, MIT); optional `@anthropic-ai/sdk`, `openai`, `@google/genai` |
| OCR | `tesseract.js` (Apache-2.0, WASM) + `@tesseract.js-data/eng`, `lit`, `rus`, `pdfjs-dist` (Apache-2.0) + `@napi-rs/canvas` (MIT, prebuilt binaries) |

## Project structure

```
exam-prep-app/
├── CONTRACT.md                 API + data contract (source of truth)
├── package.json                root scripts (runs server + client together)
├── server/
│   ├── .env.example
│   └── src/
│       ├── app.js / server.js
│       ├── config/             env, db
│       ├── models/             User, Subject, Material, Topic, Question, MockExam, StudyPlan, Job
│       ├── routes/ controllers/ validations/ middlewares/
│       ├── services/           auth, subjects, materials, content, mock exams, usage limits
│       │   ├── parsers/        PDF/DOCX/PPTX/text extraction (isolated worker thread)
│       │   ├── local/          free local engine: structure, topics, notes, questions, grading
│       │   ├── ai/             optional paid providers (Claude/OpenAI/Gemini) + mock, prompts, JSON validation
│       │   └── generation/     pipeline, grading, study plan
│       └── jobs/queue.js       background generation queue (persisted in MongoDB)
│   └── tests/                  unit + API tests (node:test, supertest)
└── client/
    └── src/
        ├── components/  sections/  pages/  layouts/
        ├── services/  hooks/  context/  utils/
        └── styles/  assets/
```

## Getting started (local development)

Requirements: Node.js 22.13 or newer (`engines` in every package.json; `pdfjs-dist` 6, `helmet` 9, `openai`, `@google/genai`
need Node 22, Mongoose 9's MongoDB driver 20.19+), npm, and a MongoDB database (a free MongoDB Atlas cluster works; choose an
EU region such as Frankfurt for GDPR).

```bash
# 1. install everything
npm run install:all

# 2. configure the API
cp server/.env.example server/.env
#    then edit server/.env:
#    - MONGODB_URI       your MongoDB connection string
#    - JWT_ACCESS_SECRET / JWT_REFRESH_SECRET   long random strings:
#        node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
#    - AI_PROVIDER=local (default): free, no key needed
#      (optional, paid: AI_PROVIDER=anthropic + ANTHROPIC_API_KEY=..., or openai / gemini)

# 3. run API (http://localhost:5000) and client (http://localhost:5173) together
npm run dev
```

Open http://localhost:5173, register, add an exam with your slides and question list, and answer the first question.

To *use* the app rather than develop it, run `npm run local`: it uses the database in `MONGODB_URI`, and the API does not restart when files change.
`npm run dev` works in its own database (`prepmate_dev`, set in `server/dev.env`), so experiments never touch your study data; it starts empty, so register again there.

## Tests and checks

```bash
npm run lint                                   # server + client ESLint
npm test                                       # server tests incl. API tests, on a small database in memory
MONGODB_URI_TEST=mongodb://127.0.0.1:27017/prepmate_test npm test   # the same tests on a real MongoDB
npm run build                                  # production build of the client
```

The database in memory (`server/tests/helpers/memoryDb.js`) knows the calls and operators the app uses and refuses the others.
With `MONGODB_URI_TEST`, each DB-backed test file uses its own temporary database and drops it at the end. Never point it at your
real database.

## Choosing the engine

| `AI_PROVIDER` | Key | Cost | Notes |
|---|---|---|---|
| `local` (default) | none | **free** | PrepMate's own engine, runs on your server. Notes are built from the sentences of the materials (extractive) |
| `anthropic` | `ANTHROPIC_API_KEY` | paid per use | `claude-sonnet-5-5` (notes, questions, grading), `claude-haiku-5-5` (reading materials) |
| `openai` | `OPENAI_API_KEY` | paid per use | `OPENAI_MODEL_SMART`, `OPENAI_MODEL_FAST` |
| `gemini` | `GEMINI_API_KEY` | paid per use | `GEMINI_MODEL_SMART`, `GEMINI_MODEL_FAST` |
| `mock` | none | free | offline sample output, development/tests only (refused in production) |

A paid provider is used **only** when `AI_PROVIDER` names it; an API key in the environment alone
changes nothing. With a paid provider every generation and every graded open answer costs money
on the owner's account with that company. Check their documentation for current models and prices.

### How the free local engine works

- **Structure:** headings (numbered, Markdown, ALL CAPS, Title Case), slides (`--- Slide N ---`,
  speaker notes), bullets; PDF line breaks, hyphenation, page numbers and repeated headers are
  repaired, and words that PDF extraction glued together ("Principlesof management") are separated
  by dictionary-based word segmentation (English materials only). Topics follow the author's own outline; text without headings is split by lexical
  cohesion (TextTiling). Similar neighbouring sections are merged down to `AI_MAX_TOPICS`.
- **Titles:** each topic gets the best-scoring of its own heading, the headings it merged, the parent
  heading, the lecture's title or its key phrases; lecturer names, dates, file-name artefacts,
  "Topic 6"/"Part 3" labels, slide prompts and cut-off lines are rejected, ALL CAPS is fixed
  (acronyms kept) and titles are unique within the subject.
- **Notes:** TextRank + MMR choose a summary, key points and a condensed explanation; definitions
  ("X is …", "X refers to …", "X: …"), examples, lists and exam hints are recognised.
- **Questions:** "which term matches this definition", fill-in-the-blank and "which statement is
  correct" multiple-choice questions (false options are checked against the materials), plus
  open questions (define, explain, list, compare, give an example, criticisms) with model answers
  taken from the materials and a likelihood based on headings, repetition and emphasis.
- **Grading:** open answers are scored 0–10 by concept coverage, similarity to the model answer,
  length and structure; feedback lists what was covered and what is missing.
- **Limits:** nothing is translated — the extracted sentences stay in the language of the
  materials, while headings, tips and feedback appear in the language of the interface (stored texts are translated when they are read). Notes
  only contain what is in the materials (no extra explanations), and automatic grading may give
  fewer points to a correct answer written in very different words.
- Generation runs in a worker thread limited by `LOCAL_ENGINE_TIMEOUT_MS` (120 s) and
  `LOCAL_ENGINE_MAX_MEMORY_MB` (1024); a typical subject takes well under a second.

### Daily limits

- `DAILY_GENERATION_LIMIT` (default 20) and `DAILY_GRADING_LIMIT` (default 500) per user per day
  protect the server's CPU (and, with a paid provider, your bill). A generation that fails because
  a paid AI provider is down does not count.
- `MAX_SUBJECTS_PER_USER` (default 100), `MAX_MATERIALS_PER_SUBJECT` (50), `MAX_FILE_SIZE_MB` (25), `MAX_FILES_PER_UPLOAD` (10).
- With a paid provider, large subjects are read in chunks (`AI_CHUNK_CHARS`, default 12 000
  characters); at most 40 chunks (~480 000 characters) are analysed per generation by either engine.

## Deployment

The simplest and safest setup is **one origin**: the API also serves the built client, so the
refresh-token cookie is first-party.

```bash
npm run install:all
npm run build                         # builds client/dist
# server/.env (production):
#   NODE_ENV=production
#   SERVE_CLIENT=true
#   CLIENT_URL=https://your-domain
#   MONGODB_URI=<Atlas connection string>
#   JWT_ACCESS_SECRET / JWT_REFRESH_SECRET = 32+ random characters each
#   AI_PROVIDER=local          (free; or a paid provider + its key)
npm start
```

Good hosting options for this setup: **Render** or **Railway** (one Node web service, build command
`npm run install:all && npm run build`, start command `npm start`) plus **MongoDB Atlas** (EU
region). Run a single API instance: the generation queue runs inside the process.

If you host the client separately (e.g. Vercel/Netlify), put it on a subdomain of the API's domain
(e.g. `app.example.com` and `api.example.com`) so the `sameSite=lax` refresh cookie still works,
and set `CLIENT_URL` accordingly.

## Security and privacy

- Passwords hashed with bcrypt; short-lived access tokens kept in memory only; rotating refresh
  tokens in an httpOnly cookie, with reuse detection and a short grace window for parallel tabs.
- Every resource is scoped to its owner (other users get 404); global MongoDB filter sanitising;
  zod validation on every input; rate limiting; helmet with a strict Content-Security-Policy.
- Uploaded files are parsed in an isolated worker thread with memory/time limits and zip-bomb
  checks, and are **deleted immediately after text extraction**. Only the extracted text is
  stored, and only its owner can see it.
- With a paid AI provider, material text is treated as untrusted input in prompts (prompt-injection guard). The default local engine sends nothing to any outside service.
- Users can delete their account and all their data from the Account page.
- The Content-Security-Policy allows exactly one inline script (the theme bootstrap in `client/index.html`) by its
  sha256 hash (`server/src/config/inlineScripts.js`; a unit test fails when the two drift apart).

Privacy Policy (`/privacy`) and Terms of use (`/terms`) exist (see "Privacy Policy, Terms and email" below); review them
before a public launch. Notes and grades are generated automatically and the pages tell students to check them against their
course materials. Uploaded lecture materials belong to their authors; PrepMate keeps each student's materials private and never
shares them.

## Exam questions and search

- **Exam questions** (subject tab): paste the lecturer's official question list, upload the file in
  the tab, or mark an uploaded material as "a list of exam questions" in Materials. Numbered and
  bulleted lists, "Q1:" prefixes, questions wrapped over several PDF lines, sub-questions under a
  heading and "TOPIC 1. …" groups are recognised; titles and instructions are skipped. Each question
  is matched to up to 3 topics and gets an answer outline (key terms, 4–8 points ordered definition →
  explanation → example → list, with file/slide sources), all from your own materials, free and
  offline. "No strong match in your materials" marks questions your files do not cover. Write and
  save your answer, mark how ready you are, and use **Self-test** (graded by the local AI model when it runs, otherwise by comparing words).
  Exam-question lists are never turned into study topics. Matches refresh automatically after a new
  generation.
- **Search** (header box and `/search`): your topics, notes, key terms, practice questions and exam
  questions across all subjects, with highlighted snippets and links straight to the topic or question.

## Flashcards (spaced repetition) and Anki export

Every key term and practice question of a subject becomes a flashcard; students can add their own cards
and suspend ones they do not want. Reviews are scheduled with Anki's SM-2 algorithm (Again / Hard / Good /
Easy, learning steps, daily limits of 20 new and 200 review cards per subject, adjustable under **Options**).
Review history survives regeneration: cards are matched by their term or question text. The Dashboard's
**Review all due cards** mixes all subjects. **Export → Anki (.txt)** gives a file for Anki's *File → Import*
(note type *Basic*; deck and tags are set by the file); **CSV** opens in Excel / Google Sheets.

## Progress, weak topics and timed exams

- **Mastery per topic** from every graded mock answer and every self-check in the Questions tab (multiple choice is
  checked on the server; open questions ask "I knew it / Partly / I missed it" after the model answer). Recent answers
  count more (half-life 10 days) and few answers mean low confidence. Levels: not started, weak, developing, strong.
- **Weak-topics mock exam**: about 70 % of the questions from weak and never-practised topics, the rest for review.
- **Exam mode**: a timed simulation (default 1.5 min per multiple-choice and 6 min per open question), visible
  countdown, no feedback until submission, answers can be changed; the server enforces the deadline and submits the
  attempt automatically when the time is up. Results show the time used and a per-topic breakdown.
- **Progress tab**: readiness score (0–100) from topic mastery, mock scores, study-plan ticks and flashcard recall, pace towards the exam
  date, mock score trend, mastery per topic (weakest first, links to the notes), 30-day activity heat-map and
  "what to do next". The Dashboard shows readiness per subject, nearest exam first.
- Study-plan ticks are stored on the server (same on every device); ticks saved in the browser by older versions are
  imported once.

## Editing notes, printing and scanned PDFs

- **Edit your notes** (Notes tab → *Edit topic*): rename a topic, rewrite the summary and the explanation (Markdown with
  live preview; no HTML or images), hide or restore key points, key terms and examples, and add your own. *Reorder*
  puts topics in your own order (drag, or the arrow buttons). Edited topics show "Edited by you".
- **Highlights and personal notes**: select text in the explanation and pick a colour; click a highlight to change or
  remove it. *My notes* under each topic is your own Markdown.
- **Regenerating keeps your work**: *Keep my edits* (default) keeps renamed/edited topics, hidden and added items, your
  order, notes and highlights (topics are matched by title); *Replace everything* rebuilds all topics but still keeps
  your personal notes and highlights (re-attached by topic title; unmatched ones appear under "Notes from earlier versions").
- **Print / export**: *Print / export* opens a print view (choose topics, glossary, your notes, practice questions with
  answers, exam-question outlines). *Print / Save as PDF* uses the browser's print dialog (A4, one topic per page,
  always light); *Download Markdown* gives a `.md` file.
- **Scanned PDFs**: a PDF without a text layer is read with free, offline OCR (tesseract.js; English, Lithuanian and
  Russian language data are installed with npm, nothing is downloaded at runtime). It runs in the background after the
  upload (progress is shown), up to `OCR_MAX_PAGES` (60) pages; settings `OCR_*` in `.env.example`. Expect roughly
  1–4 seconds per page.

## Dark mode, focus timer, daily goal and offline app

- **Dark mode**: System / Light / Dark under **Account → Appearance** (or the switch in the footer). The choice is
  saved on your account and in the browser, and applied before the page is drawn (no flash of the wrong theme).
  Printed notes are always light.
- **Focus timer** (header): Pomodoro — 25 min focus, 5 min short break, 15 min long break after 4 focus sessions
  (all adjustable under **Account → Focus timer**). It keeps running when you change pages or reload, can chime and
  show a notification when a phase ends, and can be linked to a subject. Finished focus sessions are saved (also when
  you were offline — they are sent later) and appear in the subject's activity heat-map; they do not change readiness.
- **Today** (Dashboard): flashcards due, today's study-plan tasks (tick them right there), weak topics, progress
  towards your daily goal (flashcards reviewed, practice questions answered, focus minutes — "any one" or "every"
  target) and your goal streak. **Daily reminder** at a time you choose (Account → Daily reminder).
- **Install as an app / offline reading**: PrepMate is a PWA (manifest, icons, service worker). Pages you have opened
  — subjects, materials list, notes and topics, glossary, questions, study plan, flashcard and exam-question lists —
  can be read offline. Offline, nothing can be changed (generation, grading, uploads, edits, answers fail with a
  clear message); only finished focus sessions are queued, because the server de-duplicates them. Cached data is
  stored per account and removed on logout or account deletion. A new deploy shows "A new version is available —
  Reload".
- **What reminders can and cannot do**: timer notifications and normal reminders appear only while PrepMate is open in a tab (also in
  the background) or running as an installed app. Reminders for a closed app are switched on per device (Account → Daily
  reminder); they go encrypted through the push service of the browser and need HTTPS (or `localhost`).
  A reminder missed while the app was closed is shown in the app the next time it is opened that day.
- The service worker is built by `client/pwa/vite-plugin-sw.js` from `client/pwa/sw.js` (hand-written, no extra
  dependency) and only registered in production builds. Serve the app over HTTPS (or `localhost`).

## Study groups

- **Groups** (header → Groups): create a group, share its invite link or code (`ABCD-EFGH-JKMN`; replace it, give it an expiry
  of 1/7/30 days or revoke it). Up to 50 members. The owner can rename or delete the group, remove members and hand over
  ownership; when an owner deletes their account, the oldest member becomes the owner (an empty group is deleted).
- **What is shared — and what never is.** A member explicitly publishes a *question set*: selected practice questions
  (multiple choice + open, with model answers and explanations) and exam-question outlines from one of their subjects. The
  group gets a **copy**; deleting the subject later does not remove it. The dialog warns that model answers come from the
  sharer's own course materials and asks them to confirm they may share them. Materials, extracted text, personal notes,
  highlights, own answers and file/slide names are never shared; members see names, not email addresses.
- **Practise** a shared set (one question at a time, answers revealed after answering, open answers graded by the local
  grader, outlines self-checked) and **copy** it into one of your subjects as practice questions (they survive regeneration
  and appear as flashcards) or as flashcards only.
- **Live quizzes**: a member starts a quiz room from a set's multiple-choice questions; everyone in the group can join (2–50
  players). The host starts it, every question runs on a server-side timer (5–120 s), faster correct answers earn more points
  (500–1000), a scoreboard and the answer distribution appear after each question, and a podium at the end. It works with
  plain polling every 2 s (tiny "unchanged" answers), so no WebSocket server is needed.
- **Leaderboard** (off by default, per group): members who opt in are ranked by practice questions answered in the last
  7 days, average score and flashcards reviewed — never by what they studied.
- Invite codes are protected against guessing (10 invalid codes per user per 15 minutes, plus a per-IP limit).

## Admin panel

Set `ADMIN_EMAILS` in `server/.env` (comma-separated). Accounts with those emails get the admin role when they register,
log in or refresh their session, and on server start; anyone else listed as admin in the database is demoted. There is no
way to become an admin from the app. Admins see **Admin** in the header (`/admin`; everyone else gets 403 from the API and a
404 page):

- **Overview**: users (total, new this week, active in the last 7 days), subjects, materials, generations today / 7 days with
  failures, mock exams, flashcard reviews, groups, plus 30-day charts of sign-ups, active users and generations (with a
  table view).
- **Users**: search by name or email, sort, paging; name, email, created, last active, subject count, role. **Disable** logs
  the user out everywhere and blocks login and refresh until **Enable**; admins cannot disable themselves or other admins.
- **Failures**: recent failed generations and uploads (incl. OCR) with their error messages — never material text or file names.
- **System**: version, Node.js, AI provider, OCR, uptime, memory and document counts per collection.
- **Audit log**: every disable/enable with admin, account and time.

"Last active" is updated at most once per hour per user (on login and session refresh).

## Known limitations

- OCR (scanned PDFs) recognises printed English, Lithuanian and Russian text; handwriting and very blurry scans are
  not readable, and recognised text can contain errors (the material is marked "OCR text — check for errors").
- The generation queue runs inside the API. Several instances can share it (`server/src/jobs/lease.js`), but
  limits and quiz rooms are still kept in memory: one instance is the safe choice.
- PDF extraction uses `pdf-parse` 1.1.1 (inside the isolated worker); upgrading to a current
  `pdfjs-dist` build is a recommended next step.
- Study groups and quiz rooms run in one API instance: invite-guess limits, the disabled-account cache and the quiz-state
  cache are in memory. Quiz rooms use polling (about one small request per player every 2 s); for very large classes behind
  one NAT the per-IP limits of other endpoints still apply.
- The leaderboard counts a rolling 7-day window in UTC; quiz-room points are not part of it.

## Calendar, cheat sheet and concept map

- **Calendar export** (Study plan tab → *Download .ics*, Dashboard → *Calendar (.ics)* for all subjects): every study-plan
  day becomes an all-day event (tasks in the description, ticked ones marked ✓, link back to the subject) and the exam an
  all-day event with reminders at 09:00 the day before and 07:00 on the day. Import the file into Google Calendar, Outlook or
  Apple Calendar; importing it again updates the same events (stable UIDs) instead of adding copies.
- **Subscribe**: creates a private, read-only address (`/api/v1/calendar/<random token>.ics`, no login) that calendar apps
  refresh every few hours, so plan and exam-date changes appear by themselves. Only a fingerprint of the token is stored, so
  the address is shown once; *Create a new link* replaces it and *Turn off link* revokes it. **A subscription only works when
  this PrepMate server is reachable from the internet** — Google and Microsoft fetch the address from their own servers. On
  `localhost` use the download.
- **Cheat sheet** (subject page → *Cheat sheet*): a print-ready A4 page (or two) with the most important key terms and short
  definitions, frameworks/acronyms (e.g. SWOT → Strengths · Weaknesses · Opportunities · Threats), formulas, lists and key
  points, three dense columns at 8.5 pt (or 9.5 pt). Items are ranked locally by exam-question matches, practice questions,
  how often a term is used, your highlights and own items; weak topics come first. The page fits as many of the best-ranked
  items as there is room for; tick/untick topics and items in the side panel (saved in the browser). It follows your edits
  (renamed topics, hidden items). *Print / Save as PDF* prints it without browser margins, always light.
- **Concept map** (subject tab *Concept map*): topics and key terms as an interactive graph — links come from definitions that
  use other terms, terms used together in your notes and questions, shared exam questions and topic membership. Drag to
  pan, scroll/pinch or + / − to zoom, drag nodes, click a node for its definition, connections and links to the notes and
  flashcards, search, filter by topic, or switch to the list view (keyboard-friendly). Up to 300 nodes.
- All three are computed by the free local engine; nothing leaves the server.

## Read aloud

- **Listen** above every topic's notes (summary → explanation → key points → key terms), above the glossary (the terms shown,
  search filter included), next to model answers, and in flashcard review (question, then answer; *Read cards aloud
  automatically* reads each side as it appears). Controls: play/pause, previous/next sentence, next section, stop, speed and
  voice. The sentence being read is highlighted in the page (Chrome/Edge/Safari/Firefox with the CSS Custom Highlight API) and
  shown in the player with the current word.
- Uses the browser's own speech (Web Speech API): free, no server, no key. PrepMate detects the language of the text (English,
  Lithuanian, Russian, Azerbaijani, Turkish) and picks a matching voice; without one, Azerbaijani falls back to a Turkish voice
  and the others to the default voice (the player says so). Voices marked "on this device" also work offline; "online" voices
  (e.g. Chrome's Google voices, Edge's Natural voices) send the text to the browser maker. Choose speed and a voice per language
  under **Account → Read aloud** (saved with your account; voices are per device).
- Reading stops when you change page or tab, switch topic/card, or leave the page. Markdown is removed before speaking; long
  sentences are split into short chunks (Chrome stops long utterances after about 15 seconds).
- No voices installed (common on Linux and in headless browsers): the buttons are disabled with an explanation.

## Privacy Policy, Terms and email

### Legal pages

`/privacy` and `/terms` (linked in the footer and the registration form) describe how this code actually works: what is stored,
that files are deleted after text extraction, where data lives, which engine processes materials (the page reads the current
`AI_PROVIDER` / `AI_MODE` from `GET /site-info`), cookies and local storage, retention, GDPR rights, acceptable use, copyright and
takedowns, no warranty for generated notes, Lithuanian law. Set `OPERATOR_NAME`, `OPERATOR_EMAIL` and `DATA_LOCATION` in
`server/.env` (the defaults are placeholders: PrepMate operator, operator@example.com, MongoDB Atlas Frankfurt).

> **These are templates, not legal advice.** The operator should read them, adjust them to the real setup (hosting provider,
> email provider, backups) and ideally have them checked before a public launch.
>
> **Age:** the default minimum age is 16 (the GDPR Art. 8 upper bound). Lithuania set its own age of digital consent to **14**
> (Law on the Legal Protection of Personal Data, Art. 6; source checked 2026-12-21: twobirds.com "Children in the digital world —
> Lithuania"). PrepMate relies on the contract, not consent, so 16 is a cautious choice; verify the current rule before changing
> `MINIMUM_AGE` in `server/src/config/legal.js`.

New accounts must tick "I agree to the Terms of use and Privacy Policy" (stored with the version and time). Accounts created
earlier see a one-time notice in the app; "OK, got it" records the acceptance. When you change the texts, bump `LEGAL_VERSION`
in `server/src/config/legal.js` and `LEGAL_LAST_UPDATED` in `client/src/pages/Legal/legalMeta.js`: everyone sees the notice again.

### Email: password reset and verification

- **Forgot password?** on the login page sends a reset link (30 minutes, single use, only its hash is stored). The answer is the
  same whether or not the address has an account; at most 3 emails per address per hour. After a reset every session is logged
  out and a "password changed" email is sent.
- **Email verification**: new accounts get a confirmation link (24 hours); a banner with **Resend** shows until it is opened.
  Existing accounts count as verified (nobody is locked out). Unconfirmed accounts can use everything.
- **Change email** (Account → Email address): needs your password; the new address must be confirmed before it becomes the login,
  and the old address gets a notice. The change can be cancelled.
- **Without SMTP** (default, `SMTP_HOST` empty) nothing is sent: emails are printed in the server console (with the link, in
  development) and kept 7 days in **Admin → Outbox** (recipient, subject, link, text). So localhost works with no email
  account. Configure SMTP before going live: in production anyone with admin access could otherwise use reset links.
- **SMTP settings** (`server/.env`, examples in `.env.example`):
  - Gmail: turn on 2-Step Verification, create an App Password (Google Account → Security → App passwords), then
    `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER=you@gmail.com`, `SMTP_PASS=<16-character app
    password>`, `MAIL_FROM=PrepMate <you@gmail.com>`. Fine for small numbers of emails (Gmail limits daily sending).
  - Brevo (free plan, about 300 emails a day): `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, `SMTP_SECURE=false`,
    `SMTP_USER=<Brevo SMTP login>`, `SMTP_PASS=<SMTP key>`, `MAIL_FROM` = a sender you verified in Brevo.
  - `APP_URL` = the public address used in links (defaults to the first `CLIENT_URL`).
- Emails are HTML + plain text in PrepMate's colours; all wording is in `server/src/services/mail/templates.js` (ready for
  translations). `nodemailer` (MIT-0) sends them.

> **Production:** set up SMTP. Without it the outbox stores emails *without* their links, so password reset cannot work, and an
> address in `ADMIN_EMAILS` must be confirmed by email before it gets admin rights. On localhost without SMTP nothing changes.

### Limitations (R3-B)

- Read-aloud quality, languages and word highlighting depend on the browser and the installed voices (Firefox and Safari send
  fewer word events; then only the sentence is highlighted). Voices chosen on one device may not exist on another (it falls
  back to automatic).
- The email rate limits and the dev outbox's console output are per API instance (in-memory, like the other limits).
- Email texts are English until the UI-language round adds translations.

## Optional free local AI (Ollama)

PrepMate can use **Ollama** (https://ollama.com), which runs an AI model on your own computer: no account, no API key, no
cost, and your notes never leave the machine. It is **off by default**; without it everything works exactly as before.

What it adds (`AI_MODE=hybrid`):

- **Translated notes**: each topic's title, summary, explanation and key points are translated into the subject's
  explanation language (e.g. Azerbaijani), English academic terms kept in parentheses. The original notes stay; the Notes
  tab gets an **Original / Translated** switch (the translated view is read-only; edit, highlight and write notes in the
  original). The glossary's definitions are translated too (term shown as "təchizat zənciri (supply chain)").
- **Simple explanation** per topic, built only from that topic's own sentences; any sentence that is not based on them is
  marked "not in your materials".
- **Better grading** of open answers (model answer + rubric). If Ollama is slow (over `OLLAMA_GRADING_TIMEOUT_MS`), busy or
  not running, the free local grader answers instead. Feedback says when the local AI graded.
- It runs **in the background after generation** ("Translating with local AI (3/15)" in the Materials and Notes tabs). The
  study pack is ready first; **Skip for now** stops it (finished topics are kept), **Translate now / Continue** resumes and
  only redoes what is missing or out of date. If Ollama is not running, the job says the enhancement was skipped.
- **Your edits win**: translations are stored separately (the topic is never changed) and are made from your edited version;
  after you edit a topic its translation is marked "out of date" until you press Translate now.
- Per subject: "Translate notes with local AI" and "Write a simple explanation" switches (Notes tab).

### Setup on Windows (16 GB laptop)

1. Download **OllamaSetup.exe** from https://ollama.com/download and run it (it then runs in the background).
2. In PowerShell: `ollama pull gemma3:4b` (≈ 3.3 GB download, needs ≈ 6 GB free RAM). Check with `ollama list`.
3. In `server/.env`: `AI_MODE=hybrid` (defaults: `OLLAMA_URL=http://127.0.0.1:11434`, `OLLAMA_MODEL_SMART=OLLAMA_MODEL_FAST=gemma3:4b`).
4. Restart PrepMate → **Account → Local AI (free)** shows "Ready"; press **Test** (the first answer can take up to a minute
   while the model loads).

| Model (configurable) | Download | Free RAM | Notes |
|---|---|---|---|
| `gemma3:4b` (default) | 3.3 GB | ~6 GB | good multilingual quality (Azerbaijani, Turkish, Lithuanian, Russian), best balance |
| `qwen2.5:7b` | 4.7 GB | ~8 GB | often better, about 2× slower on a CPU |
| `llama3.2:3b` | 2.0 GB | ~4 GB | fastest, weaker in Azerbaijani |

Model names change: check https://ollama.com/library. PrepMate never downloads models itself.

### Why hybrid and not "everything by the local model"?

`AI_PROVIDER=ollama` (allowed) lets the local model write the whole pack through the same path as the paid providers. On a
laptop CPU a 4B model writes ~5–15 words per second, so a 15-topic subject takes **an hour or more**, and small models
sometimes return broken or invented content. In **hybrid** mode the local engine produces the pack in seconds from your own
sentences (nothing invented), and the model only does what it is good at — translation, simplification, grading — in the
background, where slowness or a failure never blocks studying.

### Limits

- Translation quality depends on the model; small models make mistakes, especially in Azerbaijani. Check important details
  in the original (the UI says so). Expect 1–3 minutes per topic without a GPU.
- One request at a time (`OLLAMA_CONCURRENCY=1`). Grading waits at most ~20 s for a running translation, then uses the local
  grader. Exam-mode mocks are still graded by the local grader at the end (many answers at once).
- Runs in the API process (same as the generation queue); a restart marks a running enhancement "interrupted" (Continue resumes).
- Keep `OLLAMA_URL` on this computer (127.0.0.1); another host would receive your notes (the Account page warns).

## Interface languages

The interface is available in English, Azerbaijani, Turkish and Lithuanian: switch it in the header, the footer or under
**Account**. The choice is saved with the account and also used for emails. It does not translate your study materials: notes
and questions stay in the language of your files (see "Optional free local AI" for translated notes).

To change a text, edit `client/src/i18n/locales/<language>/<feature>.js` and run `npm test` in `client/`. To add a language, copy
the `en` folder, add the language to `UI_LANGUAGES`, `LOADERS` and `LEGAL_LOADERS` in `core.js`, and to `UI_LANGUAGES` and the mail
templates on the server. The Azerbaijani, Turkish and Lithuanian legal texts are translations; the English version prevails.
