import { createApp, s } from '../../src/index.js';

/**
 * DjongJS demo application combining offline-first client mutation queuing,
 * background job retries, and simulated AI token streaming over SSE.
 */
export const app = createApp({ name: 'DjongJS Offline-First + AI Stream + Queue Demo' });

// Background job with retry
app.queue.define('process-note', async (payload) => {
  return { saved: payload.text, processedAt: new Date().toISOString() };
});

app.action(
  'notes.sync',
  s.object({ text: s.string().nonempty().max(200) }),
  async (input, ctx) => {
    // Run job through the in-process queue with retry handling before persisting
    const jobResult = await ctx.queue.enqueue('process-note', input, { retries: 2 });
    return ctx.db.collection('notes').insert(jobResult);
  }
);

// Simulated AI token stream over LiveHub SSE (works even without an API key)
app.action(
  'ai.simulate',
  s.object({ prompt: s.string().nonempty() }),
  async (input, ctx) => {
    const words = `DjongJS streaming reply for "${input.prompt}": zero dependencies, 20-year Web Standards.`.split(' ');
    // Stream tokens asynchronously in the background so the RPC call returns immediately
    (async () => {
      let text = '';
      for (const word of words) {
        text += (text ? ' ' : '') + word;
        ctx.live.broadcast('ai:stream', { done: false, text });
        await new Promise((r) => setTimeout(r, 90));
      }
      ctx.live.broadcast('ai:stream', { done: true, text });
    })();
    return { started: true };
  }
);

// SSR page wired to offline RPC queuing and live SSE stream updates
app.get('/', (ctx) => {
  ctx.page({
    title: 'DjongJS Offline-First + AI Stream',
    initialState: { notes: ctx.db.collection('notes').find() },
    head: `<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;background:#0f172a;color:#e2e8f0}.card{background:#1e293b;padding:16px;border-radius:10px;margin-bottom:16px}input{width:100%;padding:10px;margin:8px 0;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#f8fafc;box-sizing:border-box}button{padding:8px 14px;border:none;border-radius:6px;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer;margin-right:8px}pre{background:#020617;padding:12px;border-radius:8px;white-space:pre-wrap}</style>`,
    body: `
      <h1>Offline-First + AI Stream + Queue</h1>
      <div class="card">
        <h3>Offline-First Note Sync</h3>
        <input id="note-in" placeholder="Write a note (works offline too)..." />
        <button id="send-note">Sync Note</button>
        <button id="flush-btn">Flush Offline Queue</button>
        <pre id="note-log"></pre>
      </div>
      <div class="card">
        <h3>Live AI Token Stream (SSE)</h3>
        <input id="ai-in" placeholder="Ask something..." value="Why DjongJS?" />
        <button id="ask-ai">Stream Answer</button>
        <pre id="ai-out"></pre>
      </div>
    `,
    script: `
      import { call, callOffline, flushOfflineQueue, live } from '/__djong/client.js';

      const noteLog = document.getElementById('note-log');
      const aiOut = document.getElementById('ai-out');

      document.getElementById('send-note').addEventListener('click', async () => {
        const text = document.getElementById('note-in').value.trim();
        if (!text) return;
        const res = await callOffline('notes.sync', { text });
        noteLog.textContent = JSON.stringify(res, null, 2);
      });

      document.getElementById('flush-btn').addEventListener('click', async () => {
        const count = await flushOfflineQueue();
        noteLog.textContent = 'Flushed queued mutations: ' + count;
      });

      live('ai:stream', (msg) => {
        aiOut.textContent = msg.text + (msg.done ? ' [DONE]' : ' ...');
      });

      document.getElementById('ask-ai').addEventListener('click', async () => {
        const prompt = document.getElementById('ai-in').value.trim();
        if (!prompt) return;
        await call('ai.simulate', { prompt });
      });
    `,
  });
});

// Skip binding a port when imported solely for app/route inspection
if (process.env.DJONG_INSPECT_ONLY !== '1') {
  const info = await app.listen(Number(process.env.PORT || 3000));
  console.log(`[DjongJS] Offline + AI Stream demo running at ${info.url}`);
}
