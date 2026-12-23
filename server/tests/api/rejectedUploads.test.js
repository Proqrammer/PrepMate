/** A rejected upload must be answered with its reason, not with a broken connection. */
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

const PART = 64 * 1024;
const PARTS = 24;

describe('rejected uploads', { skip }, () => {
  let server;
  let alice;
  let bob;
  let subject;

  before(async () => {
    const { app, request } = await startTestApp();
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    subject = (await request(app).post('/api/v1/subjects').set('Authorization', alice.auth).send({ name: 'Private' }).expect(201)).body.subject;
    server = await new Promise((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
  });
  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await stopTestApp();
  });

  /** Sends a file slowly, the way a proxy does (`Connection: close`); tells whether the answer came too early. */
  const upload = (path, auth, fileName = 'big.txt') =>
    new Promise((resolve, reject) => {
      const head = `--x\r\nContent-Disposition: form-data; name="files"; filename="${fileName}"\r\nContent-Type: text/plain\r\n\r\n`;
      const tail = '\r\n--x--\r\n';
      let sent = 0;
      const req = http.request({
        port: server.address().port,
        host: '127.0.0.1',
        method: 'POST',
        path: `/api/v1${path}`,
        headers: {
          Authorization: auth,
          Connection: 'close',
          'Content-Type': 'multipart/form-data; boundary=x',
          'Content-Length': head.length + PART * PARTS + tail.length,
        },
      });
      req.on('error', reject);
      req.on('response', (res) => {
        const early = sent < PARTS;
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => resolve({ status: res.statusCode, code: JSON.parse(text).error?.code, early }));
      });
      req.write(head);
      const next = () => {
        if (sent === PARTS) return req.end(tail);
        sent += 1;
        req.write(Buffer.alloc(PART, 97));
        return setTimeout(next, 4);
      };
      next();
    });

  it('of another user’s subject: 404 after the whole file has arrived', async () => {
    assert.deepEqual(await upload(`/subjects/${subject.id}/materials`, bob.auth), { status: 404, code: 'NOT_FOUND', early: false });
    assert.deepEqual(await upload(`/subjects/${subject.id}/exam-questions/upload`, bob.auth), { status: 404, code: 'NOT_FOUND', early: false });
  });

  it('with an expired session: 401, so that the app can renew the session', async () => {
    const { status, early } = await upload(`/subjects/${subject.id}/materials`, 'Bearer expired');
    assert.deepEqual({ status, early }, { status: 401, early: false });
  });

  it('of an unsupported type: 415', async () => {
    assert.deepEqual(await upload(`/subjects/${subject.id}/materials`, alice.auth, 'big.exe'), { status: 415, code: 'UNSUPPORTED_FILE_TYPE', early: false });
  });
});
