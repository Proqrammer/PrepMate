/**
 * R3-B: email delivery.
 * - SMTP configured (SMTP_HOST): nodemailer sends a multipart (text + HTML) message.
 * - No SMTP: the "dev outbox" — the email is logged to the server console and stored in MailOutbox
 *   (Admin → Outbox, kept 7 days), so the app works on localhost without any email account.
 * Tests swap the transport with setMailTransport() (a fake that records messages).
 *
 * queueMail() runs delivery in the background (requests never wait for SMTP, and response timing does
 * not depend on whether an account exists); flushMail() waits for everything queued (tests, shutdown).
 */
import nodemailer from 'nodemailer';
import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { MailOutbox, OUTBOX_TTL_SECONDS } from '../../models/MailOutbox.js';
import { logger } from '../../utils/logger.js';

let transport = null;
let transportOverride = null;

export const smtpConfigured = () => Boolean(transportOverride || env.SMTP_HOST);
export const mailDelivery = () => (smtpConfigured() ? 'smtp' : 'outbox');

/** Tests: a nodemailer-compatible object ({ sendMail(message) }) or null to go back to env config. */
export function setMailTransport(fake) {
  transportOverride = fake;
}

const getTransport = () => {
  if (transportOverride) return transportOverride;
  if (!env.SMTP_HOST) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      ...(env.SMTP_USER || env.SMTP_PASS ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
      // Fail rather than hang when the server is unreachable.
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
  }
  return transport;
};

/**
 * Production without SMTP: password reset links are never stored in clear (an admin could take over
 * any account with them, and the database would hold what is otherwise only kept as a hash).
 */
const HIDDEN_LINK = '[link hidden: configure SMTP to send password reset emails]';
const hidesLink = (kind) => env.isProduction && kind === 'password_reset';

/**
 * Delivers one email now. `mail` = { subject, text, html, link? } from templates.js.
 * @returns {Promise<{ via: 'smtp'|'outbox', id?: string }>}
 */
export async function deliverMail({ to, kind, userId = null, mail }) {
  const smtp = getTransport();
  if (smtp) {
    const info = await smtp.sendMail({ from: env.MAIL_FROM, to, subject: mail.subject, text: mail.text, html: mail.html });
    logger.info(`Email "${kind}" sent via SMTP`, { messageId: info?.messageId });
    return { via: 'smtp', id: info?.messageId };
  }
  const hidden = hidesLink(kind) && mail.link;
  const entry = await MailOutbox.create({
    user: userId,
    to,
    subject: mail.subject,
    kind,
    link: hidden ? null : (mail.link ?? null),
    text: (hidden ? mail.text.replaceAll(mail.link, HIDDEN_LINK) : mail.text).slice(0, 20_000),
  });
  // Development convenience: the link in the console. In production only a pointer to the outbox
  // (configure SMTP there; links in logs would let anyone with log access use them).
  if (env.isProduction) {
    logger.warn(`SMTP is not configured: email "${kind}" was stored in the admin outbox instead of being sent`);
  } else {
    logger.info(`[dev outbox] ${kind} → ${to}: ${mail.subject}${mail.link ? `\n    ${mail.link}` : ''}`);
  }
  return { via: 'outbox', id: String(entry._id) };
}

const pending = new Set();

/** Background delivery; failures are logged, never thrown at the caller. */
export function queueMail(message) {
  return queueTask(() => deliverMail(message), `email "${message.kind}"`);
}

/** Runs `fn` in the background, tracked by flushMail(). */
export function queueTask(fn, label = 'background task') {
  const task = Promise.resolve()
    .then(fn)
    .catch((err) => {
      logger.error(`Could not complete ${label}`, err);
    })
    .finally(() => pending.delete(task));
  pending.add(task);
  return task;
}

/** Resolves when every queued email/task has finished. */
export async function flushMail() {
  while (pending.size) await Promise.allSettled([...pending]);
}

const outboxCutoff = (now = new Date()) => new Date(now.getTime() - OUTBOX_TTL_SECONDS * 1000);

/**
 * Admin → Outbox. The TTL index removes old entries on MongoDB; servers without TTL support (FerretDB)
 * get the same 7-day window here.
 */
export async function listOutbox({ page = 1, limit = 20 } = {}) {
  const cutoff = outboxCutoff();
  await MailOutbox.deleteMany({ createdAt: mongoose.trusted({ $lt: cutoff }) });
  const filter = {};
  const [total, entries] = await Promise.all([
    MailOutbox.countDocuments(filter),
    MailOutbox.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);
  return {
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
    delivery: mailDelivery(),
    retentionDays: OUTBOX_TTL_SECONDS / 86_400,
    entries: entries.map((e) => ({
      id: String(e._id),
      to: e.to,
      subject: e.subject,
      kind: e.kind,
      link: e.link,
      text: e.text,
      createdAt: e.createdAt,
      expiresAt: new Date(new Date(e.createdAt).getTime() + OUTBOX_TTL_SECONDS * 1000),
    })),
  };
}

export async function clearOutbox() {
  const { deletedCount } = await MailOutbox.deleteMany({});
  return deletedCount;
}

/** Startup log line so the operator knows where emails go. */
export function logMailMode() {
  if (smtpConfigured()) logger.info(`Email: SMTP ${env.SMTP_HOST}:${env.SMTP_PORT} (from ${env.MAIL_FROM}), links point to ${env.APP_URL}`);
  else if (env.isProduction) logger.warn('Email: no SMTP_HOST set — NO emails are sent: "Forgot password?" cannot work and new ADMIN_EMAILS accounts cannot be confirmed. Configure SMTP.');
  else logger.info(`Email: no SMTP_HOST set — emails go to the dev outbox (server console + Admin → Outbox), links point to ${env.APP_URL}`);
}
