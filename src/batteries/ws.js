import crypto from 'node:crypto';

// RFC 6455 fixed GUID concatenated with Sec-WebSocket-Key during handshake.
const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/**
 * Encodes an unmasked server-to-client RFC 6455 WebSocket frame with the FIN bit set.
 *
 * @param {Buffer|string} data - Frame payload.
 * @param {number} [opcode=0x1] - WebSocket opcode (`0x1` text, `0x2` binary, `0x8` close, `0x9` ping, `0xA` pong).
 * @returns {Buffer} Serialized WebSocket frame buffer.
 */
function encodeFrame(data, opcode = 0x1) {
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  const len = payload.length;
  let header;

  // RFC 6455 extended payload length encoding: 7-bit (<126), 16-bit (126), or 64-bit (127).
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

/**
 * Parses complete RFC 6455 WebSocket frames from an incoming buffer and returns any trailing partial bytes.
 *
 * @param {Buffer} buffer - Buffered TCP bytes received from a WebSocket client.
 * @returns {{ frames: Array<{ fin: boolean, opcode: number, payload: Buffer }>, remaining: Buffer }} Decoded frames and unparsed remainder.
 */
function decodeFrames(buffer) {
  const frames = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const firstByte = buffer[offset];
    const secondByte = buffer[offset + 1];
    const fin = (firstByte & 0x80) !== 0;
    const opcode = firstByte & 0x0f;
    const masked = (secondByte & 0x80) !== 0;
    let payloadLen = secondByte & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(cursor));
      cursor += 8;
    }

    // Wait for more TCP data if the header or full masked payload has not arrived yet.
    const maskLen = masked ? 4 : 0;
    if (cursor + maskLen + payloadLen > buffer.length) break;

    let maskKey = null;
    if (masked) {
      maskKey = buffer.subarray(cursor, cursor + 4);
      cursor += 4;
    }

    // Copy payload before XOR unmasking so the caller's rxBuffer slice is not mutated.
    const payload = Buffer.from(buffer.subarray(cursor, cursor + payloadLen));
    if (masked && maskKey) {
      for (let i = 0; i < payload.length; i++) {
        payload[i] ^= maskKey[i % 4];
      }
    }

    frames.push({ fin, opcode, payload });
    offset = cursor + payloadLen;
  }

  return { frames, remaining: buffer.subarray(offset) };
}

/**
 * Zero-dependency RFC 6455 WebSocket Hub for DjongJS.
 */
export class DjongWS {
  /**
   * Initializes route registrations and active WebSocket client tracking.
   */
  constructor(options = {}) {
    this.routes = new Map();
    this.sockets = new Set();
    this.allowedOrigins = options.allowedOrigins ? new Set(options.allowedOrigins) : null;
    this.authorize = options.authorize;
  }

  /**
   * Registers a WebSocket connection handler for an exact URL pathname.
   *
   * @param {string} pattern - URL pathname to match on HTTP upgrade requests.
   * @param {(ws: { on: Function, send: Function, close: Function }, context: { req: object, query: Record<string, string> }) => void} handler - Handler invoked for each accepted connection.
   */
  register(pattern, handler, options = {}) {
    this.routes.set(pattern, { handler, options });
  }

  /**
   * Completes the RFC 6455 HTTP upgrade handshake and manages the socket frame lifecycle.
   *
   * @param {import('node:http').IncomingMessage} req - Incoming HTTP upgrade request.
   * @param {import('node:net').Socket} socket - Raw TCP socket to upgrade.
   */
  async handleUpgrade(req, socket) {
    // Provide a fallback base origin so relative req.url values parse reliably with URL.
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const route = this.routes.get(url.pathname);
    const handler = route?.handler;
    const key = req.headers['sec-websocket-key'];

    if (!route || !handler || !key) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    const origin = req.headers.origin;
    if (origin) {
      let originUrl = null;
      try {
        originUrl = new URL(origin);
      } catch {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      const allowedOrigins = route.options.allowedOrigins
        ? new Set(route.options.allowedOrigins)
        : this.allowedOrigins;
      const allowed = allowedOrigins
        ? allowedOrigins.has(origin)
        : originUrl.host === req.headers.host;
      if (!allowed) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
    }

    const authorize = route.options.authorize ?? this.authorize;
    if (authorize) {
      const accepted = await authorize(req, Object.fromEntries(url.searchParams.entries()));
      if (accepted !== true) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
    }

    const accept = crypto
      .createHash('sha1')
      .update(key + WS_MAGIC)
      .digest('base64');

    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n')
    );

    const listeners = new Map();
    const ws = {
      on(evt, fn) {
        if (!listeners.has(evt)) listeners.set(evt, new Set());
        listeners.get(evt).add(fn);
      },
      send(msg) {
        if (!socket.destroyed && !socket.writableEnded) {
          const text = typeof msg === 'string' ? msg : JSON.stringify(msg);
          socket.write(encodeFrame(text, 0x1));
        }
      },
      close() {
        if (!socket.destroyed && !socket.writableEnded) {
          socket.write(encodeFrame(Buffer.alloc(0), 0x8));
          socket.end();
        }
      },
    };

    const emit = (evt, arg) => {
      const subs = listeners.get(evt);
      if (!subs) return;
      for (const fn of subs) fn(arg);
    };

    this.sockets.add(ws);
    let rxBuffer = Buffer.alloc(0);
    let fragChunks = [];
    let fragOpcode = 0;

    socket.on('data', (chunk) => {
      rxBuffer = Buffer.concat([rxBuffer, chunk]);
      const { frames, remaining } = decodeFrames(rxBuffer);
      rxBuffer = remaining;

      for (const frame of frames) {
        // Opcode 0x8: client-initiated Close frame.
        if (frame.opcode === 0x8) {
          ws.close();
          this.sockets.delete(ws);
          emit('close');
          return;
        }
        // Opcode 0x9: Ping frame; reply with Pong (0xa) echoing the payload.
        if (frame.opcode === 0x9) {
          socket.write(encodeFrame(frame.payload, 0xa)); // Pong
          continue;
        }
        // Opcodes 0x1 (text) and 0x2 (binary); buffer non-FIN frames until continuation completes.
        if (frame.opcode === 0x1 || frame.opcode === 0x2) {
          if (!frame.fin) {
            fragOpcode = frame.opcode;
            fragChunks = [frame.payload];
            continue;
          }
          emit('message', frame.payload.toString('utf8'));
        } else if (frame.opcode === 0x0) {
          // Opcode 0x0: continuation frame for a fragmented message.
          fragChunks.push(frame.payload);
          if (frame.fin) {
            const combined = Buffer.concat(fragChunks);
            fragChunks = [];
            if (fragOpcode === 0x1 || fragOpcode === 0x2) {
              emit('message', combined.toString('utf8'));
            }
          }
        }
      }
    });

    socket.on('close', () => {
      this.sockets.delete(ws);
      emit('close');
    });

    handler(ws, { req, query: Object.fromEntries(url.searchParams.entries()) });
  }

  /**
   * Sends a close frame to all connected WebSocket clients and clears the active set.
   */
  closeAll() {
    for (const ws of this.sockets) {
      ws.close();
    }
    this.sockets.clear();
  }
}
