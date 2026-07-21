'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const crypto = require('crypto');
const zlib = require('zlib');
const http = require('http');
const fs = require('fs');
const WebSocket = require('ws');

const CONFIG = {
  port: Number(process.env.ASR_GATEWAY_PORT || 8787),
  appId: process.env.VOLCENGINE_APP_ID || '',
  accessToken: process.env.VOLCENGINE_ACCESS_TOKEN || '',
  apiKey: process.env.VOLCENGINE_API_KEY || '',
  resourceId: process.env.VOLCENGINE_RESOURCE_ID || 'volc.bigasr.sauc.duration',
  upstreamUrl: process.env.VOLCENGINE_ASR_WS_URL || 'wss://openspeech.bytedance.com/api/v3/sauc/bigmodel_async',
  gatewayToken: process.env.ASR_GATEWAY_TOKEN || '',
};

function makeHeader(messageType, flags = 0) {
  return Buffer.from([0x11, (messageType << 4) | flags, 0x11, 0x00]);
}

function makeInitPacket(request) {
  const payload = zlib.gzipSync(Buffer.from(JSON.stringify(request), 'utf8'));
  return Buffer.concat([makeHeader(0x01), uint32(payload.length), payload]);
}

function makeAudioPacket(pcm, last = false) {
  const payload = zlib.gzipSync(Buffer.from(pcm));
  return Buffer.concat([
    makeHeader(0x02, last ? 0x02 : 0x00),
    uint32(payload.length),
    payload,
  ]);
}

function uint32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value, 0);
  return buffer;
}

function parseUpstreamPacket(packet) {
  const buffer = Buffer.from(packet);
  if (buffer.length < 4) return { type: 'invalid', error: 'upstream packet too short' };
  const messageType = buffer[1] >> 4;
  if (messageType === 0x0f) {
    const code = buffer.length >= 8 ? buffer.readUInt32BE(4) : 0;
    const length = buffer.length >= 12 ? buffer.readUInt32BE(8) : 0;
    const body = buffer.subarray(12, 12 + length);
    return { type: 'error', code, body: parseJson(body) || { error: body.toString('utf8') } };
  }
  if (buffer.length < 12) return { type: 'invalid', error: 'upstream response header too short' };
  const length = buffer.readUInt32BE(8);
  let body = buffer.subarray(12, 12 + length);
  if ((buffer[2] & 0x0f) === 0x01) {
    try {
      body = zlib.gunzipSync(body);
    } catch (error) {
      // Some response packets carry plain JSON despite the compression flag.
    }
  }
  return { type: 'result', body: parseJson(body) || { raw: body.toString('utf8') } };
}

function parseJson(buffer) {
  try {
    return JSON.parse(Buffer.from(buffer).toString('utf8'));
  } catch (error) {
    return null;
  }
}

function buildAuthHeaders() {
  const headers = {
    'X-Api-Resource-Id': CONFIG.resourceId,
    'X-Api-Connect-Id': crypto.randomUUID(),
  };
  if (CONFIG.apiKey) {
    headers['X-Api-Key'] = CONFIG.apiKey;
  } else {
    headers['X-Api-App-Key'] = CONFIG.appId;
    headers['X-Api-Access-Key'] = CONFIG.accessToken;
  }
  return headers;
}

function buildInitRequest() {
  return {
    app: {
      appid: CONFIG.appId,
      token: CONFIG.accessToken,
    },
    user: { uid: 'resonance-mini-program' },
    request: {
      reqid: crypto.randomUUID(),
      workflow: 'audio_in,resample,partition,vad,fe,decode,itn,nlu_punctuate',
      show_utterances: true,
      result_type: 'single',
      sequence: 1,
      end_window_size: 200,
    },
    audio: {
      format: 'pcm',
      codec: 'raw',
      rate: 16000,
      sample_rate: 16000,
      bits: 16,
      channel: 1,
    },
  };
}

function extractText(body) {
  const result = body && body.result ? body.result : body;
  const utterances = Array.isArray(result && result.utterances) ? result.utterances : [];
  const lastUtterance = utterances[utterances.length - 1] || {};
  const text = String(lastUtterance.text || result && result.text || '').trim();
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

class VolcengineSession {
  constructor(client) {
    this.client = client;
    this.upstream = null;
    this.closed = false;
    this.stopping = false;
    this.finalTimer = null;
    this.lastError = null;
    this.transcript = new TranscriptAccumulator();
  }

  async open() {
    if (!CONFIG.apiKey && (!CONFIG.appId || !CONFIG.accessToken)) {
      throw new Error('Missing Volcengine credentials in server environment');
    }
    this.upstream = new WebSocket(CONFIG.upstreamUrl, { headers: buildAuthHeaders() });
    await new Promise((resolve, reject) => {
      this.upstream.once('open', resolve);
      this.upstream.once('error', reject);
    });
    this.upstream.on('message', (data) => this.handleUpstreamMessage(data));
    this.upstream.on('error', (error) => {
      this.lastError = error.message;
      this.send({ type: 'error', message: error.message });
    });
    this.upstream.on('close', () => {
      if (!this.closed) this.send({ type: 'closed', message: this.lastError || '上游识别连接已断开' });
    });
    this.upstream.send(makeInitPacket(buildInitRequest()));
    this.send({ type: 'ready' });
  }

  sendAudio(data) {
    if (!this.upstream || this.upstream.readyState !== WebSocket.OPEN || this.closed) return;
    this.upstream.send(makeAudioPacket(data));
  }

  finish() {
    if (!this.upstream || this.upstream.readyState !== WebSocket.OPEN || this.closed) return;
    this.stopping = true;
    this.upstream.send(makeAudioPacket(Buffer.alloc(0), true));
    this.finalTimer = setTimeout(() => this.close(), 4000);
  }

  handleUpstreamMessage(data) {
    const parsed = parseUpstreamPacket(data);
    if (parsed.type === 'error') {
      const message = parsed.body.error || parsed.body.message || 'Volcengine ASR error';
      this.lastError = message;
      this.send({ type: 'error', code: parsed.code, message });
      return;
    }
    if (parsed.type !== 'result') return;
    const result = extractText(parsed.body);
    if (!result.text) return;
    const messageType = this.stopping && result.definite ? 'final' : 'partial';
    this.send({
      type: messageType,
      text: this.transcript.apply(result.text, result.definite, result.startTime),
      definite: result.definite,
    });
    if (messageType === 'final' && this.finalTimer) {
      clearTimeout(this.finalTimer);
      this.finalTimer = null;
      setTimeout(() => this.close(), 120);
    }
  }

  send(payload) {
    if (this.client.readyState === WebSocket.OPEN) this.client.send(JSON.stringify(payload));
  }

  close() {
    this.closed = true;
    if (this.finalTimer) clearTimeout(this.finalTimer);
    if (this.upstream && this.upstream.readyState === WebSocket.OPEN) this.upstream.close();
    this.upstream = null;
  }
}

function startGateway() {
  const webRoot = path.join(__dirname, '..', 'web');
  const pdfJsRoot = path.join(__dirname, 'node_modules', 'pdfjs-dist', 'legacy', 'build');
  const pdfJsAssets = {
    '/vendor/pdfjs/pdf.mjs': path.join(pdfJsRoot, 'pdf.mjs'),
    '/vendor/pdfjs/pdf.worker.mjs': path.join(pdfJsRoot, 'pdf.worker.mjs'),
  };
  const captionRooms = new Map();

  function sendJson(response, payload, status = 200) {
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(JSON.stringify(payload));
  }

  function serveWeb(request, response) {
    if (request.url === '/health') {
      sendJson(response, { service: 'resonance-live-caption', status: 'ok' });
      return;
    }
    if (request.url === '/api/config') {
      sendJson(response, {
        gatewayToken: CONFIG.gatewayToken,
        liveAsrConfigured: Boolean(CONFIG.apiKey || (CONFIG.appId && CONFIG.accessToken)),
      });
      return;
    }
    const requestedPath = decodeURIComponent((request.url || '/').split('?')[0]);
    if (pdfJsAssets[requestedPath]) {
      fs.readFile(pdfJsAssets[requestedPath], (error, content) => {
        if (error) {
          sendJson(response, { error: 'Not found' }, 404);
          return;
        }
        response.writeHead(200, {
          'content-type': 'text/javascript; charset=utf-8',
          'cache-control': 'no-store',
        });
        response.end(content);
      });
      return;
    }
    const relativePath = requestedPath === '/' ? 'index.html' : requestedPath.replace(/^\/+/, '');
    const filePath = path.resolve(webRoot, relativePath);
    if (filePath !== webRoot && !filePath.startsWith(`${webRoot}${path.sep}`)) {
      sendJson(response, { error: 'Not found' }, 404);
      return;
    }
    fs.readFile(filePath, (error, content) => {
      if (error) {
        sendJson(response, { error: 'Not found' }, 404);
        return;
      }
      const contentTypes = {
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
      };
      response.writeHead(200, {
        'content-type': contentTypes[path.extname(filePath)] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      response.end(content);
    });
  }

  const httpServer = http.createServer((request, response) => {
    serveWeb(request, response);
  });
  const gateway = new WebSocket.Server({ noServer: true });
  gateway.on('connection', (client) => {
    console.log('[resonance-asr-gateway] mini program client connected');
    let session = null;
    let authorized = !CONFIG.gatewayToken;
    client.on('message', async (data, isBinary) => {
      if (isBinary) {
        if (session) session.sendAudio(data);
        return;
      }
      let message;
      try {
        message = JSON.parse(data.toString('utf8'));
      } catch (error) {
        client.send(JSON.stringify({ type: 'error', message: 'Invalid gateway message' }));
        return;
      }
      if (message.type === 'start') {
        console.log('[resonance-asr-gateway] received start request');
        if (CONFIG.gatewayToken && message.token !== CONFIG.gatewayToken) {
          client.send(JSON.stringify({ type: 'error', message: 'Invalid gateway token' }));
          client.close();
          return;
        }
        authorized = true;
        try {
          session = new VolcengineSession(client);
          await session.open();
        } catch (error) {
          console.error('[resonance-asr-gateway] upstream connection failed:', error.message);
          client.send(JSON.stringify({ type: 'error', message: error.message }));
          client.close();
        }
      } else if (message.type === 'stop' && authorized && session) {
        session.finish();
      }
    });
    client.on('close', () => {
      console.log('[resonance-asr-gateway] mini program client disconnected');
      if (session) session.close();
    });
  });

  const captionGateway = new WebSocket.Server({ noServer: true });
  captionGateway.on('connection', (client) => {
    client.on('message', (data, isBinary) => {
      if (isBinary) return;
      let message;
      try {
        message = JSON.parse(data.toString('utf8'));
      } catch (error) {
        client.send(JSON.stringify({ type: 'error', message: 'Invalid caption message' }));
        return;
      }
      if (message.type === 'join') {
        if (CONFIG.gatewayToken && message.token !== CONFIG.gatewayToken) {
          client.send(JSON.stringify({ type: 'error', message: 'Invalid gateway token' }));
          client.close();
          return;
        }
        client.room = String(message.room || 'main').slice(0, 80);
        client.role = message.role === 'stage' ? 'stage' : 'control';
        if (!captionRooms.has(client.room)) captionRooms.set(client.room, new Set());
        captionRooms.get(client.room).add(client);
        client.send(JSON.stringify({ type: 'ready', room: client.room }));
        const roomState = client.room && captionRooms.get(client.room).state;
        if (roomState) client.send(JSON.stringify(roomState));
        return;
      }
      if (message.type !== 'caption' || !client.room) return;
      const room = captionRooms.get(client.room);
      if (!room) return;
      room.state = {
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
      for (const peer of room) {
        if (peer.readyState === WebSocket.OPEN) peer.send(JSON.stringify(room.state));
      }
    });
    client.on('close', () => {
      if (!client.room || !captionRooms.has(client.room)) return;
      const room = captionRooms.get(client.room);
      room.delete(client);
      if (room.size === 0) captionRooms.delete(client.room);
    });
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    const target = pathname === '/asr' ? gateway : pathname === '/caption' ? captionGateway : null;
    if (!target) {
      socket.destroy();
      return;
    }
    target.handleUpgrade(request, socket, head, (client) => target.emit('connection', client, request));
  });
  httpServer.listen(CONFIG.port, '0.0.0.0', () => {
    console.log(`[resonance-asr-gateway] listening on ws://127.0.0.1:${CONFIG.port}/asr`);
  });
  return httpServer;
}

function selfTest() {
  const init = makeInitPacket({ test: true });
  const packet = makeAudioPacket(Buffer.from('pcm-test'));
  const responsePayload = Buffer.from('{"result":{"text":"你好"}}');
  const parsed = parseUpstreamPacket(Buffer.concat([
    makeHeader(0x09),
    Buffer.alloc(4),
    uint32(responsePayload.length),
    responsePayload,
  ]));
  if (init.readUInt32BE(4) <= 0 || packet.length <= 12 || parsed.body.result.text !== '你好') {
    throw new Error('ASR protocol self-test failed');
  }
  const accumulator = new TranscriptAccumulator();
  if (accumulator.apply('哎哎', false, 3872) !== '哎哎' ||
      accumulator.apply('哎哎。', true, 3872) !== '哎哎。' ||
      accumulator.apply('行', false, 7932) !== '哎哎。行' ||
      accumulator.apply('这点小', false, 7932) !== '哎哎。这点小' ||
      accumulator.apply('这点小能放大', false, 7932) !== '哎哎。这点小能放大' ||
      accumulator.apply('这点小，能放大不？', true, 7932) !== '哎哎。这点小，能放大不？' ||
      accumulator.apply('你看到了现在。', true, 11072) !== '哎哎。这点小，能放大不？你看到了现在。') {
    throw new Error('ASR transcript accumulation self-test failed');
  }
  console.log('ASR protocol self-test ok');
}

if (require.main === module) {
  if (process.argv.includes('--self-test')) selfTest();
  else startGateway();
}

module.exports = { buildInitRequest, makeInitPacket, makeAudioPacket, parseUpstreamPacket, extractText };
