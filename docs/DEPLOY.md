# Putting PrepMate online

One container runs everything: the API and the web app at one address. It needs no graphics card. The CPU natural voices
(Kokoro 82M for English, Supertonic 3 for Turkish, Lithuanian, Russian and reserve Azerbaijani) and the semantic matching
model (`multilingual-e5-small`) work inside the container once downloaded into `/data/voices` and `/data/models` (`node src/services/speech/install.js` and `node src/services/matching/install.js`). Off without a graphics card: Ollama, VoxCPM2 + Anadil GPU voices and Whisper lecture recordings.

## Decide first

| Decision | Why |
|---|---|
| Host | Must run a Docker container all the time, with a persistent disk. 2 GB of memory; with 1 GB set `OCR_ENABLED=false` (no text from scanned files). Paid. |
| Domain | HTTPS is required, the login does not work without it. The domain is a yearly cost, the certificate usually comes with the host. |
| Region | Keep the server and the database in the EU, and write the place into `DATA_LOCATION`. |
| Database | The free Atlas cluster is small and has no backups of its own. A paid one has them. |
| Email | An SMTP account. Without it nobody can confirm an address or reset a password. |
| Legal | A lawyer should read the privacy policy and the terms before strangers sign up. |

## Variables

Set them at the host, never in a file of the repository. `server/.env.example` explains each one.

- Database: `DATABASE_URL` and `DATABASE_PASSWORD` for Postgres (Supabase), or `MONGODB_URI` for MongoDB
- Required: `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (new ones, 32 characters or more, not those of your
  PC), `CLIENT_URL` (the public address, with `https://`), `ADMIN_EMAILS`, `OPERATOR_NAME`, `OPERATOR_EMAIL`, `DATA_LOCATION`
  The server does not start when one of these is missing, `CLIENT_URL` has no `https://`, the two secrets are the same or
  `OPERATOR_EMAIL` is an example address. If you run it without the image, set `NODE_ENV=production` too.
- Email: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`
- Optional: `MONGODB_DB_NAME` (another database on the same cluster), `PORT`, `OCR_ENABLED`, `DAILY_GENERATION_LIMIT`, `BACKUP_ENABLED`
- Already in the image: `NODE_ENV`, `SERVE_CLIENT`, `AI_PROVIDER`, `AI_MODE`, `PUSH_KEYS_FILE` and the folders in `/data`

## Steps

1. **Database.** Make a new Atlas database user with a long password for the server only. Under Network Access allow the
   fixed outgoing IP address of the host. If the host has none, the only choice is `0.0.0.0/0`: then the password alone
   protects the data, so prefer a host with a fixed address. Use a new database, not the one with your own courses.
2. **Build and try it:**
   ```bash
   docker build -t prepmate .
   docker run --rm -p 5000:5000 -v prepmate-data:/data --env-file <file outside the repository> prepmate
   ```
   `http://localhost:5000/api/v1/health` answers `{"status":"ok"}`. Login needs the real HTTPS address.
3. **Host.** Deploy the image, mount a persistent disk at `/data` (writable for user 1000) and set the variables. Health check
   path: `/api/v1/health`. Exactly **one** instance: the request limits, the job queue and blocked accounts are kept in memory,
   so a second one would not know about them. Turn automatic scaling off.
4. **Proxy.** The app trusts one proxy in front of it. With two (for example a CDN and the host's own) the request
   limits see the wrong address; `trust proxy` in `server/src/app.js` must then be changed.
5. **Email.** Add the SPF and DKIM records of the SMTP provider to the domain. Then test sign-up, confirmation and
   "forgot password" with an outside address.
6. **Check.** Sign up, upload a file, answer a question, share a list and open it signed out, stop sharing, delete the test account.

## Backups

The app writes one compressed backup of all accounts a day to `/data/backups` and keeps 14. They are on the same disk
as the app and not encrypted, and they hold personal data. So, before the launch:

1. Choose a disk or volume that the host encrypts.
2. Copy the newest file somewhere else at least once a week, encrypted. GnuPG asks for a passphrase; keep it in a password manager:
   ```bash
   gpg --symmetric --cipher-algo AES256 prepmate-<date>.json.gz
   ```
3. Delete copies that are older than four weeks: the privacy policy promises that deleted data disappears from them.

An account that was deleted after a backup stays deleted when that backup is restored. The list for this is in the database
and in every newer backup. If the database itself is lost, always restore the newest backup; accounts deleted after it was
made (at most one day) come back, and nothing shows which ones: tell your users about it.

**Restore drill, before the launch and then every few months**, on your PC with the development database:

1. Stop `npm run local`. Put a backup file into `server/uploads/dev/backups` without renaming it.
2. Run `npm run dev`. It uses the database `prepmate_dev`, not your real one. Sign up with an address from `ADMIN_EMAILS`.
3. Account, data tab: restore the backup. Sign in with an account from the backup and look at a course.
4. Delete the database `prepmate_dev` and the file: they hold real people's data.

A restore also brings back shared links that were stopped after the backup was made. Stop them again.

## Licences

- **Kokoro 82M** (English CPU voices): Apache-2.0.
- **Supertonic 3** (Turkish, Lithuanian, Russian and reserve Azerbaijani CPU voices): code MIT, weights BigScience OpenRAIL-M (use restrictions passed on in `/terms`).
- **VoxCPM2 + Anadil Azerbaijani LoRA** (optional GPU voices for Turkish and Azerbaijani): Apache-2.0 + MIT (synthetic Voice Design speakers only, no human voice samples).
- **multilingual-e5-small** (optional slide matching) and **Whisper large-v3-turbo** (optional lecture transcription): MIT.

## Supabase and Vercel

`vercel.json` runs the `Dockerfile` as one public service. Set `PORT=5000` in the project. Enough for a small trial, not for real use:
one request may carry 4.5 MB (`MAX_FILE_SIZE_MB=4`, `MAX_FILES_PER_UPLOAD=1`), the server goes to sleep without visitors (reminders and
long jobs stop), a disk that stays is not promised (slide pictures, push keys; `BACKUP_ENABLED=false`) and several copies can run at the same time.

Supabase is only the database: the password goes into `DATABASE_PASSWORD`, the API keys are not used. The certificate of Supabase
(`server/src/db/supabase-ca.crt`, public, valid until April 2031) is checked at every connection.
