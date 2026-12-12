import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';

describe('DjongJS complete web features (Upload, Forms, WebSocket, Redirect)', () => {
  const apps = [];

  afterEach(async () => {
    while (apps.length) {
      await apps.pop().close();
    }
  });

  it('parses multipart/form-data file uploads with sanitized filenames', async () => {
    const app = createApp();
    apps.push(app);

    app.post('/upload', (ctx) => {
      ctx.json({
        title: ctx.form.title,
        files: ctx.files.map((f) => ({
          field: f.field,
          filename: f.filename,
          size: f.size,
          content: f.data.toString('utf8'),
        })),
      });
    });

    const { url } = await app.listen(0);
    const form = new FormData();
    form.append('title', 'Avatar');
    form.append('doc', new Blob(['hello file'], { type: 'text/plain' }), '../evil name.txt');

    const res = await fetch(`${url}/upload`, { method: 'POST', body: form });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.title, 'Avatar');
    assert.equal(body.files.length, 1);
    assert.equal(body.files[0].filename, 'evil_name.txt');
    assert.equal(body.files[0].content, 'hello file');
  });

  it('parses application/x-www-form-urlencoded bodies', async () => {
    const app = createApp();
    apps.push(app);

    app.post('/form', (ctx) => {
      ctx.json({ form: ctx.form });
    });

    const { url } = await app.listen(0);
    const res = await fetch(`${url}/form`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'name=Budi&city=Jakarta',
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { form: { name: 'Budi', city: 'Jakarta' } });
  });

  it('supports native RFC 6455 WebSocket bidirectional messaging', async () => {
    const app = createApp();
    apps.push(app);

    app.ws('/chat', (ws) => {
      ws.on('message', (msg) => {
        ws.send(`echo:${msg}`);
      });
    });

    const { port } = await app.listen(0);
    const reply = await new Promise((resolve, reject) => {
      const client = new WebSocket(`ws://127.0.0.1:${port}/chat`);
      client.addEventListener('open', () => client.send('halo-djong'));
      client.addEventListener('message', (evt) => {
        client.close();
        resolve(evt.data);
      });
      client.addEventListener('error', reject);
    });

    assert.equal(reply, 'echo:halo-djong');
  });

  it('supports ctx.redirect() and ctx.clearCookie()', async () => {
    const app = createApp();
    apps.push(app);

    app.get('/logout', (ctx) => {
      ctx.clearCookie('djong_session');
      ctx.redirect('/login');
    });

    const res = await app.fetch(new Request('https://djongjs.dev/logout'));
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/login');
    assert.ok(res.headers.get('set-cookie').includes('Max-Age=0'));
  });
});
