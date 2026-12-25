# Pre-launch security and privacy audit

24 December 2026. An engineering review of the code, not legal advice and not a certificate of compliance.

## 1. Summary

The basis was sound: every private route checks the login and the owner on the server, uploads are deleted after reading, and there
are no trackers and no payments. The audit found no way to reach another student's data. It found eleven other problems: two high,
six medium, three low. Ten are fixed; one low one is accepted (section 8).

PrepMate is **not online yet**. The code is ready for a test installation; what must happen before strangers sign up is in section 10.

## 2. Checklist

"Before" is the result of the first audit, "Now" the state after the fixes.

| Area | Before | Now | Existing implementation | Identified issue | Recommended action |
|---|---|---|---|---|---|
| Privacy policy | FAIL | PASS | Page in four languages, linked at sign-up and in the footer | Natural voices, recordings, questions to a course, cover pictures and own backups were missing or wrong | Done. Legal review (section 9) |
| Terms of use | PASS | PASS | Page in four languages, version stored per account, one-time notice after a change | None | Legal review |
| Account deletion and user rights | PARTIAL | PASS | Deletes all data of the account | A restored backup brought deleted accounts back | Done: list of deleted ids |
| Data export | PARTIAL | PARTIAL | Export of single things (flashcards, calendar, notes to print) | No single file with all data | Answer requests by email, or add an export later |
| Cookies and tracking | PASS | PASS | One necessary login cookie; no analytics, no advertising | Some browser storage stayed after logout | Done. A banner is not needed while there is no tracking |
| Data isolation | PASS | PASS | Owner checks on the server (MongoDB; row level security does not exist there) | No test covered all routes | Done: a test reads every route |
| Admin area | PASS | PASS | Role checked in the database at each request | None | None |
| Age | PARTIAL | PARTIAL | Rule of 16 years in the texts | Never confirmed | Done for new accounts: required box, day stored. It is a statement, not a proof |
| Subscriptions and payment | N/A | N/A | Free, no payment code | None | Audit again before payments are added |
| Passwords and sessions | PARTIAL | PASS | bcrypt, short access token, rotating refresh token, reset by email | No password change while logged in | Done; other devices are logged out |
| Limits for login attempts | PARTIAL | PASS | Limit per network address | An account could be tried from many addresses | Done: also a limit per email address |
| Input, injection, XSS, CSRF | PASS | PASS | zod, `sanitizeFilter`, React escaping, `SameSite` cookie, bearer token | None | None |
| Uploads | PARTIAL | PASS | Type, size and content checked, parsing in a limited worker, file deleted afterwards | A program renamed to `.txt` was read as text | Done: refused |
| Amount of data per account | PARTIAL | PASS | Limits for materials and generation | No limit for subjects | Done: 100, `MAX_SUBJECTS_PER_USER` |
| Production settings | FAIL | PASS | Checks for some variables | The server started with missing operator, without https or with equal secrets | Done: it refuses to start |
| Headers, CORS, errors | PASS | PASS | helmet, one allowed origin, no stack traces | None | None |
| Dependencies and secrets in Git | PASS | PASS | `npm audit`: 0; no secrets of common kinds in the history | None | Repeat before each release |
| Backups | FAIL | PARTIAL | Daily copy, the last 14 are kept | Not encrypted, same disk as the app | Guide written ([DEPLOY.md](DEPLOY.md)); the operator has to do it |
| Hosting | N/A | N/A | Docker image, guide | Not deployed | Section 10 |

## 3. Problems found

| # | Priority | Problem | Impact | Result |
|---|---|---|---|---|
| 1 | High | The privacy policy did not match the app | People agree to something untrue | Fixed in four languages; everybody sees the notice once |
| 2 | High | A public server started with missing or unsafe settings | Sessions without https, no contact in the policy | Fixed |
| 3 | Medium | Age or permission of a parent was not confirmed | Data of children without permission | Fixed for new accounts |
| 4 | Medium | Login attempts limited per network only | Guessing a password from many addresses | Fixed: 30 wrong ones per address in 15 minutes |
| 5 | Medium | No password change in the account | A stolen session could not be ended easily | Fixed |
| 6 | Medium | No limit for subjects | One account could fill the database | Fixed |
| 7 | Medium | Restoring a backup restored deleted accounts | Breaks the promise of deletion | Fixed |
| 8 | Medium | Backups not encrypted and on the disk of the app | A lost disk is lost data, or leaked data | Steps in the guide; open until the operator does it |
| 9 | Low | Drafts and layouts stayed in the browser after logout | Visible on a shared computer | Fixed |
| 10 | Low | An access token stays valid up to 15 minutes after logout | Only matters if it was stolen before | Accepted |
| 11 | Low | Binary files accepted as `.txt` | Useless content in a course | Fixed |

## 4. Fixes in short

- Sign-up needs `confirmAge`; `User.ageConfirmedAt` keeps the day. Accounts from before have no day and keep working.
- `POST /auth/me/password` with the present password; ends all other sessions and sends a notice by email.
- `loginLimiter` per email address; a login or a password reset clears it.
- `DeletedAccount` holds only an id and a day. It is part of new backups, and a restore deletes these accounts again.
- `assertEnv()` checks secrets, https, operator, contact address and place of the data.
- No new packages and no migration: new fields are optional, the new collection makes itself.

## 5. Left unchanged

Login and token design, owner checks, roles, parsers and their limits, account deletion, cookies, headers, sharing links, the design.

## 6. Files

- New: `server/src/models/DeletedAccount.js`, `client/src/sections/AccountPassword/`, tests `isolation`, `accountSecurity`,
  `envProduction` (server) and `offlineData` (client), this report.
- Changed on the server: `config/{env,legal}.js`, `auth` (route, controller, service, validation), `authEmail`, `account`, `backup` and
  `subject` services, `parsers/text.js`, `models/{User,index}.js`, tests that sign up or delete an account.
- Changed on the client: `pages/Register`, `pages/Legal/legalMeta.js`, `sections/AccountSettings`, `services/auth.service.js`,
  `pwa/offlineData.js`, texts `account`, `auth`, `errors`, `legal` in four languages.
- Guides: `CONTRACT.md`, `README.md`, `docs/DEPLOY.md`, `server/.env.example`.

## 7. Tests that were run

All on a database in memory with made-up accounts. The real database was not used.

| Check | Result |
|---|---|
| Server tests (all) | 697 passed, 0 failed |
| Client tests (all) | 168 passed, 0 failed |
| ESLint server and client, client build | no errors |
| `npm audit` (server: production packages, client) | 0 vulnerabilities |
| Isolation: every route without login, with another account, admin routes as a student | all refused, data unchanged |
| First audit: 122 requests with another account's ids | all refused |
| Sign-up in the browser without the age box, then with it | refused, then accepted |
| Password change in the browser: wrong, then right password, reload | message shown, changed, still logged in |
| Logout in the browser | only theme and language stay; the account page asks for a login |
| Policy page in four languages at 390 or 1280 px, sign-up at 390, 547 or 1280 px | texts complete, no sideways scrolling |

While testing, the first version of fix 11 crashed the parser test at its memory limit. It was corrected and is covered by the tests.

**Not tested:** the Docker image, a real host, real https, real email, the settings of the database provider, a restore on real data. There is
no type check (plain JavaScript) and no consent banner or payment to test.

## 8. Remaining risks

- An access token works up to 15 minutes after logout. Blocking an account ends it at once.
- Sign-up tells whether an email address already has an account. The number of tries is limited.
- Limits and blocked tokens are kept in memory: run exactly one instance.
- The age is only confirmed by a tick.
- "Remind me later" about exam dates keeps ids of subjects in the browser after logout (no names).

## 9. For a lawyer

- Privacy policy and terms in all four languages; legal basis and retention periods.
- The age limit: 16 is the highest age in the GDPR, countries may set a lower one. COPPA, if children under 13 in the USA are to use it.
- Contracts with the host, the database and the email provider (data processing, place of the data).
- Rights in uploaded lecture material and in shared question lists.
- Licences of the voices: non-commercial OmniVoice (CC-BY-NC) was removed; only commercial-safe models remain (Kokoro 82M Apache-2.0, Supertonic 3 OpenRAIL-M/MIT with use rules in Terms, and optional VoxCPM2 Apache-2.0 + Anadil Azerbaijani LoRA MIT).

## 10. Launch readiness

**Ready for a closed test, not yet for the public.** Before strangers sign up:

1. Host, domain, https and settings as in [DEPLOY.md](DEPLOY.md), with new secrets and a new database.
2. Email provider; test confirmation and password reset with an outside address.
3. Encrypted copies of the backups in another place, and one restore as a drill.
4. Legal review (section 9).
5. Run the isolation test and `npm audit` again.
