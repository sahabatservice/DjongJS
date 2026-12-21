import { isSafeExternalUrl } from './security.js';

/**
 * Built-in AI-Native helper for DjongJS.
 * Works with any OpenAI-compatible or local Ollama endpoint using native fetch.
 */
export class DjongAI {
  /**
   * Creates a new DjongAI client instance.
   *
   * @param {Object} [options={}] - Client configuration options.
   * @param {string} [options.endpoint] - Chat completions endpoint URL.
   * @param {string} [options.apiKey] - Bearer API key for authentication.
   * @param {string} [options.model] - Default model identifier.
   * @param {boolean} [options.allowPrivateUrls=false] - Allow private/localhost AI endpoints (e.g., local Ollama).
   */
  constructor(options = {}) {
    // Prefer explicit options, then Djong/OpenAI environment variables, then defaults.
    this.endpoint = options.endpoint || process.env.DJONG_AI_ENDPOINT || 'https://api.openai.com/v1/chat/completions';
    this.apiKey = options.apiKey || process.env.DJONG_AI_KEY || process.env.OPENAI_API_KEY || '';
    this.model = options.model || process.env.DJONG_AI_MODEL || 'gpt-4o-mini';
    this.allowPrivateUrls = options.allowPrivateUrls ?? false;
  }

  /**
   * Validates the target AI endpoint against the SSRF guard unless `allowPrivateUrls` is enabled.
   *
   * @param {string} endpoint - Target endpoint URL.
   * @param {boolean} allowPrivateUrls - Whether private/local URLs are permitted.
   */
  _assertSafeEndpoint(endpoint, allowPrivateUrls) {
    if (!allowPrivateUrls && !isSafeExternalUrl(endpoint)) {
      throw new Error(`SSRF blocked: unsafe AI endpoint URL "${endpoint}"`);
    }
  }

  /**
   * Sends a non-streaming chat completion request and returns the assistant text.
   *
   * @param {string|Array<{role: string, content: string}>} messages - Prompt string or chat message array.
   * @param {Object} [opts={}] - Per-request overrides (endpoint, apiKey, model, temperature, allowPrivateUrls).
   * @returns {Promise<string>} The assistant response content, or an empty string if absent.
   * @throws {Error} When the endpoint is blocked by SSRF protection or the upstream HTTP response is not OK.
   */
  async chat(messages, opts = {}) {
    const endpoint = opts.endpoint ?? this.endpoint;
    this._assertSafeEndpoint(endpoint, opts.allowPrivateUrls ?? this.allowPrivateUrls);

    // Normalize shorthand string prompts into a single user message.
    const normalized = typeof messages === 'string'
      ? [{ role: 'user', content: messages }]
      : messages;

    const headers = { 'Content-Type': 'application/json' };
    const key = opts.apiKey ?? this.apiKey;
    // Omit Authorization when no key is configured (e.g., local Ollama endpoints).
    if (key) headers.Authorization = `Bearer ${key}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: opts.model ?? this.model,
        messages: normalized,
        temperature: opts.temperature ?? 0.7,
        stream: false,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`AI request failed (${res.status}): ${errText}`);
    }

    const data = await res.json();
    return data.choices?.[0]?.message?.content ?? '';
  }

  /**
   * Streams AI response chunks over a DjongJS LiveHub channel.
   *
   * @param {Object} liveHub - LiveHub instance exposing `broadcast(channel, payload)`.
   * @param {string} channel - Target LiveHub channel name.
   * @param {string|Array<{role: string, content: string}>} messages - Prompt string or chat message array.
   * @param {Object} [opts={}] - Per-request overrides (endpoint, apiKey, model, temperature, allowPrivateUrls).
   * @returns {Promise<string>} Complete accumulated assistant response text.
   * @throws {Error} When the endpoint is blocked by SSRF protection or the stream request fails.
   */
  async streamToLive(liveHub, channel, messages, opts = {}) {
    const endpoint = opts.endpoint ?? this.endpoint;
    this._assertSafeEndpoint(endpoint, opts.allowPrivateUrls ?? this.allowPrivateUrls);

    const normalized = typeof messages === 'string'
      ? [{ role: 'user', content: messages }]
      : messages;

    const headers = { 'Content-Type': 'application/json' };
    const key = opts.apiKey ?? this.apiKey;
    if (key) headers.Authorization = `Bearer ${key}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: opts.model ?? this.model,
        messages: normalized,
        temperature: opts.temperature ?? 0.7,
        stream: true,
      }),
    });

    if (!res.ok || !res.body) {
      throw new Error(`AI stream failed (${res.status})`);
    }

    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      // Keep the trailing incomplete line in the buffer until the next chunk arrives.
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') {
          liveHub.broadcast(channel, { done: true, text: fullText });
          return fullText;
        }
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            liveHub.broadcast(channel, { done: false, delta, text: fullText });
          }
        } catch {
          // ignore partial JSON frames
        }
      }
    }

    // Emit final completion event if the stream ends without an explicit [DONE] sentinel.
    liveHub.broadcast(channel, { done: true, text: fullText });
    return fullText;
  }

  /**
   * Requests structured JSON from an LLM, validates against a DjongJS `s.*` schema,
   * and automatically retries with validation feedback if the output is malformed.
   *
   * @param {Object} schema - DjongJS schema exposing `parse()` and optional `describe()`.
   * @param {*} prompt - User prompt describing the requested structured output.
   * @param {Object} [opts={}] - Request options including `retries` (default 2).
   * @returns {Promise<*>} The validated and parsed value from `schema.parse()`.
   * @throws {Error} When all attempts fail to produce schema-valid JSON.
   */
  async structured(schema, prompt, opts = {}) {
    const retries = opts.retries ?? 2;
    const shapeDesc = JSON.stringify(schema.describe?.() ?? {});
    const messages = [
      {
        role: 'system',
        content: `Respond ONLY with valid JSON matching this schema: ${shapeDesc}. Do not include markdown fences or prose.`,
      },
      { role: 'user', content: String(prompt) },
    ];

    // Executes up to `retries + 1` total attempts, appending repair feedback on failure.
    for (let attempt = 0; attempt <= retries; attempt++) {
      const rawReply = await this.chat(messages, opts);
      // Strip optional Markdown code fences that models sometimes emit despite instructions.
      const cleaned = rawReply
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '');

      try {
        const parsedJson = JSON.parse(cleaned);
        const validated = schema.parse(parsedJson);
        if (validated.ok) return validated.value;

        messages.push({ role: 'assistant', content: rawReply });
        messages.push({
          role: 'user',
          content: `JSON failed schema validation: ${JSON.stringify(validated.errors)}. Fix and return valid JSON only.`,
        });
      } catch (err) {
        messages.push({ role: 'assistant', content: rawReply });
        messages.push({
          role: 'user',
          content: `Invalid JSON (${err.message}). Return valid JSON only.`,
        });
      }
    }

    throw new Error('AI failed to produce valid structured output matching schema');
  }
}
