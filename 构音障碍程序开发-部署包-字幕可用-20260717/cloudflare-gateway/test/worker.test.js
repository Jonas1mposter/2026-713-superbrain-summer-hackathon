import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGateway,
  makeAudioPacket,
  makeInitPacket,
  parseUpstreamPacket,
} from '../src/index.js';

test('builds the ByteDance init packet with a gzip payload', async () => {
  const packet = await makeInitPacket({ request: { reqid: 'test' } });
  assert.deepEqual(Array.from(packet.subarray(0, 4)), [0x11, 0x10, 0x11, 0x00]);
  assert.ok(packet.length > 12);
});

test('builds a final audio packet with the final flag', async () => {
  const packet = await makeAudioPacket(new Uint8Array([1, 2, 3]), true);
  assert.deepEqual(Array.from(packet.subarray(0, 4)), [0x11, 0x22, 0x11, 0x00]);
  assert.ok(packet.length > 12);
});

test('parses a plain JSON ByteDance result packet', () => {
  const body = new TextEncoder().encode(JSON.stringify({ result: { text: '你好' } }));
  const packet = new Uint8Array(12 + body.length);
  packet.set([0x11, 0x91, 0x10, 0x00], 0);
  new DataView(packet.buffer).setUint32(8, body.length);
  packet.set(body, 12);
  const parsed = parseUpstreamPacket(packet);
  assert.equal(parsed.type, 'result');
  assert.equal(new TextDecoder().decode(parsed.body), JSON.stringify({ result: { text: '你好' } }));
});

test('does not expose ByteDance credentials in public config', async () => {
  const gateway = createGateway({
    VOLCENGINE_APP_ID: 'private-app-id',
    VOLCENGINE_ACCESS_TOKEN: 'private-access-token',
    ASR_GATEWAY_TOKEN: 'public-relay-token',
  });
  const response = await gateway.fetch(new Request('https://gateway.example/api/config'));
  const body = await response.json();
  assert.equal(body.liveAsrConfigured, true);
  assert.equal(body.gatewayToken, 'public-relay-token');
  assert.equal('appId' in body, false);
  assert.equal('accessToken' in body, false);
});

test('CaptionRoom relays captions between joined clients', async () => {
  const { CaptionRoom } = await import('../src/index.js');
  assert.equal(typeof CaptionRoom, 'function');

  const room = new CaptionRoom({}, { ASR_GATEWAY_TOKEN: 'public-relay-token' });
  const control = { readyState: 1, messages: [], send(value) { this.messages.push(JSON.parse(value)); } };
  const stage = { readyState: 1, messages: [], send(value) { this.messages.push(JSON.parse(value)); } };

  await room.handleClientMessage(control, JSON.stringify({
    type: 'join',
    room: 'main',
    role: 'control',
    token: 'public-relay-token',
  }));
  await room.handleClientMessage(stage, JSON.stringify({
    type: 'join',
    room: 'main',
    role: 'stage',
    token: 'public-relay-token',
  }));
  await room.handleClientMessage(control, JSON.stringify({
    type: 'caption',
    text: '公网同步测试',
    previous: '',
    transcript: ['公网同步测试'],
    active: true,
    partial: true,
  }));

  assert.equal(stage.messages.at(-1).type, 'caption');
  assert.equal(stage.messages.at(-1).text, '公网同步测试');
});
