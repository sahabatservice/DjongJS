import { registerDbDriver } from '../../src/index.js';

/**
 * Optional Redis adapter template for DjongJS.
 * Requires: `npm install redis`
 */
export function enableRedisDriver() {
  registerDbDriver('redis', async (uri) => {
    // Dynamically import `redis` so Redis remains an optional dependency
    const { createClient } = await import('redis');
    const client = createClient({ url: uri });
    // Connect eagerly so connectDb() fails fast on invalid URIs or unreachable hosts
    await client.connect();
    return {
      raw: client,
      async query(command, args = []) {
        // Redis RESP protocol requires command name and all arguments as strings
        return client.sendCommand([String(command), ...args.map(String)]);
      },
      async exec(command, args = []) {
        return client.sendCommand([String(command), ...args.map(String)]);
      },
      async ping() {
        return (await client.ping()) === 'PONG';
      },
      async close() {
        // Send QUIT so pending commands finish before closing the socket
        await client.quit();
      },
    };
  });
}
