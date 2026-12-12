import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, s } from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * DjongJS demo application showcasing file-system routing,
 * static asset serving, and hot-pluggable plugins.
 */
export const app = createApp({ name: 'DjongJS File-Routing + Plugins Demo' });

// Reusable plug/unplug plugin
const notesPlugin = {
  name: 'quick-notes',
  setup(instance) {
    instance.get('/plugin/info', (ctx) => {
      ctx.json({ plugin: 'quick-notes', status: 'active' });
    });
    instance.action('notes.ping', s.object({ msg: s.string().nonempty() }), async (input) => ({
      pong: input.msg,
    }));
    // Returned teardown hook runs when the plugin is unplugged or the app closes
    return () => {
      console.log('[quick-notes] Plugin torn down cleanly');
    };
  },
};

// Register plugin, mount static assets, and auto-load file-based routes
await app.plugin(notesPlugin);
app.static('/public', path.join(__dirname, 'public'));
await app.loadRoutes(path.join(__dirname, 'routes'));

// Skip binding a port when imported solely for app/route inspection
if (process.env.DJONG_INSPECT_ONLY !== '1') {
  const info = await app.listen(Number(process.env.PORT || 3000));
  console.log(`[DjongJS] File-Routing + Plugins demo running at ${info.url}`);
}
