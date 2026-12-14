import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, s, createTestClient } from '../src/index.js';

describe('DjongJS AI-Era features (MCP Server, llms.txt, Structured AI)', () => {
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('requires explicit authentication or public opt-in for MCP', async () => {
    const protectedApp = createApp();
    protectedApp.enableMcp();
    const protectedClient = createTestClient(protectedApp);
    const protectedRes = await protectedClient.post('/__djong/mcp', {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    });
    assert.equal(protectedRes.status, 403);

    const publicApp = createApp();
    publicApp.enableMcp({ allowPublic: true });
    const publicRes = await createTestClient(publicApp).post('/__djong/mcp', {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    });
    assert.equal(publicRes.status, 200);
  });

  it('exposes app.action() as a Stateless HTTP MCP Server with authToken and /__djong/llms.txt', async () => {
    const app = createApp({ name: 'MCP Store' });
    app.enableMcp({ authToken: 'mcp-secret' });

    app.get('/products', (ctx) => ctx.json({ ok: true }));
    app.action(
      'products.create',
      s.object({
        name: s.string().min(2),
        price: s.number().min(1),
      }),
      async (input) => ({ id: 'p1', ...input })
    );

    const client = createTestClient(app);

    // Unauthorized MCP request -> 401
    const unauth = await client.post('/__djong/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    assert.equal(unauth.status, 401);

    const authHeaders = { Authorization: 'Bearer mcp-secret' };

    // initialize
    const initRes = await client.post(
      '/__djong/mcp',
      { jsonrpc: '2.0', id: 1, method: 'initialize' },
      { headers: authHeaders }
    );
    assert.equal(initRes.status, 200);
    assert.equal(initRes.data.result.serverInfo.name, 'MCP Store');

    // tools/list converts s.object() to JSON Schema
    const listRes = await client.post(
      '/__djong/mcp',
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { headers: authHeaders }
    );
    const tool = listRes.data.result.tools[0];
    assert.equal(tool.name, 'products.create');
    assert.deepEqual(tool.inputSchema.required, ['name', 'price']);

    // tools/call executes action
    const callRes = await client.post(
      '/__djong/mcp',
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'products.create', arguments: { name: 'Layar', price: 250 } },
      },
      { headers: authHeaders }
    );
    const parsedContent = JSON.parse(callRes.data.result.content[0].text);
    assert.deepEqual(parsedContent, { id: 'p1', name: 'Layar', price: 250 });

    // /__djong/llms.txt
    const llms = await client.get('/__djong/llms.txt');
    assert.equal(llms.status, 200);
    assert.ok(llms.data.includes('# MCP Store'));
    assert.ok(llms.data.includes('products.create'));
  });

  it('validates and retries LLM structured JSON output via app.ai.structured()', async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      const content =
        calls === 1
          ? '{"title": "X"}' // missing required `priority` -> triggers retry
          : '```json\n{"title": "Deploy DjongJS", "priority": 1}\n```';
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const app = createApp({ ai: { apiKey: 'test' } });
    const schema = s.object({
      title: s.string().min(3),
      priority: s.number().int().min(1),
    });

    const out = await app.ai.structured(schema, 'Create a deploy task');
    assert.equal(calls, 2);
    assert.deepEqual(out, { title: 'Deploy DjongJS', priority: 1 });
  });
});
