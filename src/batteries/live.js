/**
 * Built-in Realtime SSE Hub for DjongJS.
 * Enables zero-config server-to-client live updates without Socket.io or Pusher.
 */
export class LiveHub {
  /**
   * Initializes the SSE client set and lazy heartbeat timer reference.
   */
  constructor(options = {}) {
    this.clients = new Set();
    this._heartbeat = null;
    this.authorize = options.authorize;
    this.allowedOrigins = options.allowedOrigins ? new Set(options.allowedOrigins) : null;
  }

  /**
   * Starts a periodic SSE comment ping to keep idle connections alive through proxies.
   */
  startHeartbeat(intervalMs = 25000) {
    if (this._heartbeat) return;
    this._heartbeat = setInterval(() => {
      for (const res of this.clients) {
        try {
          // SSE comment lines keep the connection active without triggering client event listeners.
          res.write(': ping\n\n');
        } catch {
          // Prune broken response streams that fail on write.
          this.clients.delete(res);
        }
      }
    }, intervalMs);
    // Avoid blocking Node process shutdown when no other active work remains.
    this._heartbeat.unref?.();
  }

  /**
   * Upgrades an HTTP response to an SSE stream, sends optional initial events, and tracks the client.
   */
  async handleSSE(req, res, initialEvents = []) {
    const origin = req.headers?.origin;
    const host = req.headers?.host;
    if (origin) {
      let originHost = '';
      try {
        originHost = new URL(origin).host;
      } catch {
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'Invalid Origin header' }));
        return;
      }
      const allowed = this.allowedOrigins
        ? this.allowedOrigins.has(origin)
        : originHost === host;
      if (!allowed) {
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'SSE Origin mismatch' }));
        return;
      }
    }

    if (this.authorize) {
      const accepted = await this.authorize(req);
      if (accepted !== true) {
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'Unauthorized SSE client' }));
        return;
      }
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // Prevent intermediaries from caching or buffering/transforming the event stream.
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    // Advise EventSource clients to wait 2 seconds before reconnecting on drop.
    res.write('retry: 2000\n\n');
    for (const evt of initialEvents) {
      res.write(`event: ${evt.channel}\ndata: ${JSON.stringify(evt.data)}\n\n`);
    }

    this.clients.add(res);
    this.startHeartbeat();

    req.on('close', () => {
      this.clients.delete(res);
    });
  }

  /**
   * Broadcasts an event and JSON-serialized payload to all currently connected SSE clients.
   */
  broadcast(channel, data) {
    // Serialize once before iterating over clients.
    const payload = `event: ${channel}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(payload);
      } catch {
        this.clients.delete(res);
      }
    }
  }

  /**
   * Stops the heartbeat timer and closes all connected SSE client streams.
   */
  close() {
    if (this._heartbeat) {
      clearInterval(this._heartbeat);
      this._heartbeat = null;
    }
    for (const res of this.clients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
  }
}
