import { createApp, html } from '../../src/index.js';

/**
 * DjongJS demo application showcasing built-in i18n locale detection,
 * TTL response caching, and named multi-database connections.
 */
export const app = createApp({
  name: 'DjongJS i18n + Cache + Multi-DB Demo',
  i18n: {
    defaultLocale: 'en',
    messages: {
      en: {
        title: 'Welcome to DjongJS Global Demo',
        subtitle: 'Auto-detected language: {{lang}}. Cached timestamp below:',
      },
      id: {
        title: 'Selamat Datang di Demo Global DjongJS',
        subtitle: 'Bahasa terdeteksi: {{lang}}. Timestamp dari cache di bawah:',
      },
      ja: {
        title: 'DjongJS グローバルデモへようこそ',
        subtitle: '検出された言語: {{lang}}。キャッシュされたタイムスタンプ:',
      },
    },
  },
});

// Attach an ephemeral in-memory database for visit analytics (resets on restart)
await app.connectDb('analytics', 'memory://');

app.get('/', async (ctx) => {
  // Record visit in memory DB & compute cached timestamp (5s TTL)
  await ctx.dbs.get('analytics').exec('visits', { locale: ctx.locale });
  const totalVisits = (await ctx.dbs.get('analytics').query('visits')).length;
  const cachedTs = await ctx.cache.getOrSet('server-ts', 5000, () => new Date().toISOString());

  ctx.page({
    title: ctx.t('title'),
    head: `<style>body{font-family:system-ui,sans-serif;max-width:600px;margin:40px auto;padding:0 16px;background:#0f172a;color:#e2e8f0}a{color:#38bdf8;margin-right:12px}</style>`,
    // html tagged template automatically escapes interpolated values to prevent XSS
    body: html`
      <h1>${ctx.t('title')}</h1>
      <p>${ctx.t('subtitle', { lang: ctx.locale })}</p>
      <p><strong>Cached Time (5s TTL):</strong> ${cachedTs}</p>
      <p><strong>Total Visits:</strong> ${totalVisits}</p>
      <p>
        Switch language:
        <a href="/?lang=en">English</a>
        <a href="/?lang=id">Bahasa Indonesia</a>
        <a href="/?lang=ja">日本語</a>
      </p>
      <p><a href="/__djong/docs">Open Interactive API Explorer</a></p>
    `,
  });
});

// Skip binding a port when imported solely for app/route inspection
if (process.env.DJONG_INSPECT_ONLY !== '1') {
  const info = await app.listen(Number(process.env.PORT || 3000));
  console.log(`[DjongJS] Global i18n + Cache demo running at ${info.url}`);
}
