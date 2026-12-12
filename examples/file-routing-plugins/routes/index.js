import { html } from '../../../src/index.js';

export function GET(ctx) {
  ctx.page({
    title: 'DjongJS File-Based Routing + Plugins',
    head: `<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;background:#0f172a;color:#e2e8f0}a{color:#38bdf8}li{margin:8px 0}</style>`,
    body: html`
      <h1>File-Based Routing + Plugins</h1>
      <p>Routes loaded automatically from <code>routes/</code>:</p>
      <ul>
        <li><a href="/users/42">/users/42</a> (dynamic <code>routes/users/[id].js</code>)</li>
        <li><a href="/docs/guides/getting-started">/docs/guides/getting-started</a> (catch-all <code>routes/docs/[...slug].js</code>)</li>
        <li><a href="/plugin/info">/plugin/info</a> (from pluggable <code>quick-notes</code> plugin)</li>
        <li><a href="/public/hello.txt">/public/hello.txt</a> (static file server)</li>
        <li><a href="/__djong/docs">/__djong/docs</a> (auto-generated API &amp; RPC explorer)</li>
      </ul>
    `,
  });
}
