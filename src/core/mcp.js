/**
 * Built-in Stateless HTTP MCP (Model Context Protocol) Server & /__jong/llms.txt
 * Exposes DjongJS `app.action()` handlers as MCP tools with JSON Schema from `s.*`.
 */

/**
 * Converts an internal DjongJS schema descriptor into a JSON Schema object for MCP tool definitions.
 *
 * @param {object|null|undefined} desc - Serialized schema descriptor from `schema.describe()`.
 * @returns {object} JSON Schema definition.
 */
function toJsonSchema(desc) {
  // Actions without an attached schema accept any object payload.
  if (!desc) return { type: 'object', additionalProperties: true };
  switch (desc.type) {
    case 'string':
      return { type: 'string' };
    case 'number':
      return { type: 'number' };
    case 'boolean':
      return { type: 'boolean' };
    case 'enum':
      return { type: 'string', enum: desc.values || [] };
    case 'array':
      return { type: 'array', items: toJsonSchema(desc.item) };
    case 'object': {
      const properties = {};
      const required = [];
      for (const [k, v] of Object.entries(desc.shape || {})) {
        properties[k] = toJsonSchema(v);
        // Any field not marked `.optional()` (including `.default()`) is omitted from `required` only when optional.
        if (!v.optional) required.push(k);
      }
      return {
        type: 'object',
        properties,
        ...(required.length ? { required } : {}),
      };
    }
    default:
      return {};
  }
}

/**
 * Lists all registered RPC actions as MCP tool definitions with JSON Schema input schemas.
 *
 * @param {object} app - DjongJS application instance containing `app.actions`.
 * @returns {Array<{ name: string, description: string, inputSchema: object }>} MCP tool descriptors.
 */
export function listMcpTools(app) {
  const tools = [];
  for (const [name, entry] of app.actions.entries()) {
    const desc = entry.schema?.describe?.() ?? null;
    tools.push({
      name,
      description: `DjongJS RPC action "${name}"`,
      inputSchema: toJsonSchema(desc),
    });
  }
  return tools;
}

/**
 * Handles a stateless JSON-RPC 2.0 MCP request (`initialize`, `tools/list`, or `tools/call`).
 *
 * @param {object} app - DjongJS application instance.
 * @param {object} body - Parsed JSON-RPC 2.0 request payload.
 * @param {object} ctx - Request context forwarded to invoked action handlers.
 * @returns {Promise<object>} JSON-RPC 2.0 response object.
 */
export async function handleMcpRequest(app, body, ctx) {
  const { id = null, method, params = {} } = body || {};

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: app.name, version: '0.3.0' },
      },
    };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: listMcpTools(app) },
    };
  }

  if (method === 'tools/call') {
    const toolName = params.name;
    const args = params.arguments || {};
    const entry = app.actions.get(toolName);
    if (!entry) {
      // JSON-RPC -32601 indicates an unknown method or tool name.
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Tool "${toolName}" not found` },
      };
    }

    let input = args;
    if (entry.schema) {
      // Validate and coerce tool arguments before executing the underlying action handler.
      const parsed = entry.schema.parse(args);
      if (!parsed.ok) {
        // JSON-RPC -32602 indicates invalid method parameters.
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Invalid tool arguments', data: parsed.errors },
        };
      }
      input = parsed.value;
    }

    const result = await entry.handler(input, ctx);
    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      },
    };
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Unsupported MCP method "${method}"` },
  };
}

/**
 * Generates an `llms.txt` Markdown summary of HTTP routes, MCP tools, and cron jobs.
 *
 * @param {object} app - DjongJS application instance.
 * @returns {string} Plain-text/Markdown `llms.txt` document.
 */
export function renderLlmsTxt(app) {
  const routes = app.router.list();
  const tools = listMcpTools(app);
  // Guard against lazy job runner initialization when no cron/queue tasks are registered.
  const crons = app._jobs ? app._jobs.listCrons() : [];

  const lines = [
    `# ${app.name}`,
    '',
    '> Powered by DjongJS (Zero-Dependency Full-Stack Framework)',
    '',
    '## HTTP Routes',
    ...routes.map((r) => `- ${r.method} ${r.pattern}`),
    '',
    '## RPC Actions / MCP Tools',
    ...tools.map((t) => `- ${t.name}: ${JSON.stringify(t.inputSchema)}`),
    '',
    '## Cron Jobs',
    ...(crons.length ? crons.map((c) => `- ${c.name} (every ${c.interval})`) : ['- (none)']),
    '',
  ];
  return lines.join('\n');
}
