const DEFAULT_UPSTREAM_URL = 'wss://openspeech.bytedance.com/api/v3/sauc/bigmodel_async';
const DEFAULT_RESOURCE_ID = 'volc.bigasr.sauc.duration';

function uint32(value) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

function makeHeader(messageType, flags = 0) {
  return new Uint8Array([0x11, (messageType << 4) | flags, 0x11, 0x00]);
}

function concatBytes(...parts) {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(new Uint8Array(part), offset);
    offset += part.byteLength;
  }
  return result;
}

async function gzipBytes(value) {
  const stream = new Blob([value]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzipBytes(value) {
  const stream = new Blob([value]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function makeInitPacket(request) {
  const payload = await gzipBytes(new TextEncoder().encode(JSON.stringify(request)));
  return concatBytes(makeHeader(0x01), uint32(payload.length), payload);
}

export async function makeAudioPacket(pcm, last = false) {
  const payload = await gzipBytes(pcm);
  return concatBytes(makeHeader(0x02, last ? 0x02 : 0x00), uint32(payload.length), payload);
}

function parseJson(bytes) {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

export function parseUpstreamPacket(packet) {
  const bytes = new Uint8Array(packet);
  if (bytes.length < 4) return { type: 'invalid', error: 'upstream packet too short' };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const messageType = bytes[1] >> 4;
  if (messageType === 0x0f) {
    const code = bytes.length >= 8 ? view.getUint32(4) : 0;
    const length = bytes.length >= 12 ? view.getUint32(8) : 0;
    const body = bytes.subarray(12, 12 + length);
    return { type: 'error', code, body: parseJson(body) || { error: new TextDecoder().decode(body) } };
  }
  if (bytes.length < 12) return { type: 'invalid', error: 'upstream response header too short' };
  const length = view.getUint32(8);
  return {
    type: 'result',
    compressed: (bytes[2] & 0x0f) === 0x01,
    body: bytes.subarray(12, 12 + length),
  };
}

async function decodeResult(packet) {
  if (packet.type !== 'result') return packet;
  let body = packet.body;
  if (packet.compressed) {
    try {
      body = await gunzipBytes(body);
    } catch {
      // Some upstream responses carry plain JSON despite the compression flag.
    }
  }
  return { ...packet, body: parseJson(body) || { raw: new TextDecoder().decode(body) } };
}

function extractText(body) {
  const result = body?.result || body;
  const utterances = Array.isArray(result?.utterances) ? result.utterances : [];
  const lastUtterance = utterances[utterances.length - 1] || {};
  const text = String(lastUtterance.text || result?.text || '').trim();
  return {
    text,
    definite: lastUtterance.definite === true,
    startTime: lastUtterance.start_time == null ? null : lastUtterance.start_time,
  };
}

class TranscriptAccumulator {
  constructor() {
    this.segments = [];
  }

  apply(text, definite = false, startTime = null) {
    const value = String(text || '').trim();
    if (!value) return this.value();
    const key = startTime == null ? 'fallback' : String(startTime);
    const existing = this.segments.find((segment) => segment.key === key);
    if (existing) {
      existing.text = value;
      existing.definite = definite;
    } else {
      this.segments.push({ key, text: value, definite, startTime: Number(startTime) || 0 });
      this.segments.sort((left, right) => left.startTime - right.startTime);
    }
    return this.value();
  }

  value() {
    return this.segments.map((segment) => segment.text).join('');
  }
}

function buildAuthHeaders(env) {
  const headers = {
    'X-Api-Resource-Id': env.VOLCENGINE_RESOURCE_ID || DEFAULT_RESOURCE_ID,
    'X-Api-Connect-Id': crypto.randomUUID(),
  };
  if (env.VOLCENGINE_API_KEY) {
    headers['X-Api-Key'] = env.VOLCENGINE_API_KEY;
  } else {
    headers['X-Api-App-Key'] = env.VOLCENGINE_APP_ID || '';
    headers['X-Api-Access-Key'] = env.VOLCENGINE_ACCESS_TOKEN || '';
  }
  return headers;
}

function buildInitRequest() {
  return {
    app: { appid: '', token: '' },
    user: { uid: 'resonance-netlify-worker' },
    request: {
      reqid: crypto.randomUUID(),
      workflow: 'audio_in,resample,partition,vad,fe,decode,itn,nlu_punctuate',
      show_utterances: true,
      result_type: 'single',
      sequence: 1,
      end_window_size: 200,
    },
    audio: { format: 'pcm', codec: 'raw', rate: 16000, sample_rate: 16000, bits: 16, channel: 1 },
  };
}

function sendJson(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}

function isAuthorized(env, token) {
  return !env.ASR_GATEWAY_TOKEN || token === env.ASR_GATEWAY_TOKEN;
}

function requireCredentials(env) {
  if (!env.VOLCENGINE_API_KEY && (!env.VOLCENGINE_APP_ID || !env.VOLCENGINE_ACCESS_TOKEN)) {
    throw new Error('Missing ByteDance credentials in Worker secrets');
  }
}

export class CaptionRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.clients = new Set();
    this.roomState = null;
  }

  async handleClientMessage(client, data) {
    if (typeof data !== 'string') return;
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      sendJson(client, { type: 'error', message: 'Invalid caption message' });
      return;
    }
    if (message.type === 'join') {
      if (!isAuthorized(this.env, message.token)) {
        sendJson(client, { type: 'error', message: 'Invalid gateway token' });
        client.close(1008, 'Invalid gateway token');
        return;
      }
      client.room = String(message.room || 'main').slice(0, 80);
      client.role = message.role === 'stage' ? 'stage' : 'control';
      this.clients.add(client);
      sendJson(client, { type: 'ready', room: client.room });
      if (this.roomState) sendJson(client, this.roomState);
      return;
    }
    if (message.type !== 'caption' || !client.room) return;
    this.roomState = {
      type: 'caption',
      text: String(message.text || '').slice(0, 500),
      previous: String(message.previous || '').slice(0, 500),
      transcript: Array.isArray(message.transcript)
        ? message.transcript.map((line) => String(line || '').trim()).filter(Boolean).slice(-200)
        : [],
      active: message.active === true,
      partial: message.partial === true,
      updatedAt: Date.now(),
    };
    for (const peer of this.clients) sendJson(peer, this.roomState);
  }

  fetch(request) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return json({ error: 'WebSocket upgrade required' }, 426);
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    server.addEventListener('message', (event) => {
      this.handleClientMessage(server, event.data).catch((error) => {
        sendJson(server, { type: 'error', message: error.message || 'Caption relay error' });
      });
    });
    server.addEventListener('close', () => this.clients.delete(server));
    return new Response(null, { status: 101, webSocket: client });
  }
}

class ByteDanceSession {
  constructor(client, env) {
    this.client = client;
    this.env = env;
    this.upstream = null;
    this.closed = false;
    this.stopping = false;
    this.finalTimer = null;
    this.transcript = new TranscriptAccumulator();
    this.sendQueue = Promise.resolve();
  }

  async open() {
    requireCredentials(this.env);
    const upstreamUrl = (this.env.VOLCENGINE_ASR_WS_URL || DEFAULT_UPSTREAM_URL)
      .replace(/^wss:/, 'https:')
      .replace(/^ws:/, 'http:');
    const response = await fetch(upstreamUrl, {
      headers: { Upgrade: 'websocket', ...buildAuthHeaders(this.env) },
    });
    if (response.status !== 101 || !response.webSocket) {
      throw new Error(`ByteDance WebSocket upgrade failed (${response.status})`);
    }
    this.upstream = response.webSocket;
    this.upstream.accept();
    this.upstream.addEventListener('message', (event) => {
      this.handleUpstreamMessage(event.data).catch((error) => this.fail(error));
    });
    this.upstream.addEventListener('error', () => this.fail(new Error('ByteDance upstream connection error')));
    this.upstream.addEventListener('close', () => {
      if (!this.closed) sendJson(this.client, { type: 'closed', message: '上游识别连接已断开' });
    });
    const init = buildInitRequest();
    init.app.appid = this.env.VOLCENGINE_APP_ID || '';
    init.app.token = this.env.VOLCENGINE_ACCESS_TOKEN || '';
    this.upstream.send(await makeInitPacket(init));
    sendJson(this.client, { type: 'ready' });
  }

  enqueueAudio(data) {
    this.sendQueue = this.sendQueue.then(async () => {
      if (this.upstream?.readyState === WebSocket.OPEN && !this.closed) {
        this.upstream.send(await makeAudioPacket(data));
      }
    }).catch((error) => this.fail(error));
  }

  finish() {
    this.stopping = true;
    this.sendQueue = this.sendQueue.then(async () => {
      if (this.upstream?.readyState === WebSocket.OPEN && !this.closed) {
        this.upstream.send(await makeAudioPacket(new Uint8Array(), true));
        this.finalTimer = setTimeout(() => this.close(), 4000);
      }
    }).catch((error) => this.fail(error));
  }

  async handleUpstreamMessage(data) {
    let bytes;
    if (typeof data === 'string') bytes = new TextEncoder().encode(data);
    else if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
    else bytes = new Uint8Array(await data.arrayBuffer());
    const parsed = await decodeResult(parseUpstreamPacket(bytes));
    if (parsed.type === 'error') {
      const message = parsed.body?.error || parsed.body?.message || 'ByteDance ASR error';
      sendJson(this.client, { type: 'error', code: parsed.code, message });
      return;
    }
    if (parsed.type !== 'result') return;
    const result = extractText(parsed.body);
    if (!result.text) return;
    const type = this.stopping && result.definite ? 'final' : 'partial';
    sendJson(this.client, {
      type,
      text: this.transcript.apply(result.text, result.definite, result.startTime),
      definite: result.definite,
    });
    if (type === 'final') this.close();
  }

  fail(error) {
    sendJson(this.client, { type: 'error', message: error.message || '识别网关错误' });
    this.close();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.finalTimer) clearTimeout(this.finalTimer);
    if (this.upstream?.readyState === WebSocket.OPEN) this.upstream.close();
    this.upstream = null;
  }
}

async function toBytes(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data instanceof Uint8Array) return data;
  if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
  return null;
}

function handleAsr(request, env) {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  let session = null;
  let authorized = !env.ASR_GATEWAY_TOKEN;
  server.addEventListener('message', async (event) => {
    if (typeof event.data !== 'string') {
      const bytes = await toBytes(event.data);
      if (bytes && session && authorized) session.enqueueAudio(bytes);
      return;
    }
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      sendJson(server, { type: 'error', message: 'Invalid gateway message' });
      return;
    }
    if (message.type === 'start') {
      if (!isAuthorized(env, message.token)) {
        sendJson(server, { type: 'error', message: 'Invalid gateway token' });
        server.close(1008, 'Invalid gateway token');
        return;
      }
      authorized = true;
      try {
        session = new ByteDanceSession(server, env);
        await session.open();
      } catch (error) {
        session?.fail(error);
      }
    } else if (message.type === 'stop' && authorized && session) {
      session.finish();
    }
  });
  server.addEventListener('close', () => session?.close());
  return new Response(null, { status: 101, webSocket: client });
}

function handleCaption(request, env) {
  if (!env.CAPTION_ROOMS) return json({ error: 'Caption rooms are not configured' }, 503);
  const room = String(new URL(request.url).searchParams.get('room') || 'main').slice(0, 80);
  const id = env.CAPTION_ROOMS.idFromName(room || 'main');
  return env.CAPTION_ROOMS.get(id).fetch(request);
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    },
  });
}

export function createGateway(env = {}) {
  return {
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === '/health') return json({ service: 'resonance-bytedance-worker', status: 'ok' });
      if (url.pathname === '/api/config') {
        return json({
          gatewayToken: env.ASR_GATEWAY_TOKEN || '',
          liveAsrConfigured: Boolean(env.VOLCENGINE_API_KEY || (env.VOLCENGINE_APP_ID && env.VOLCENGINE_ACCESS_TOKEN)),
        });
      }
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return json({ error: 'WebSocket upgrade required' }, 426);
      }
      if (url.pathname === '/asr') return handleAsr(request, env);
      if (url.pathname === '/caption') return handleCaption(request, env);
      return json({ error: 'Not found' }, 404);
    },
  };
}

export default {
  fetch(request, env) {
    return createGateway(env).fetch(request);
  },
};
