'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { voiceRouter } = require('../src/voice-routes');
const { encodeWav } = require('../src/voice-capture');

test('voice accepts only same-origin PCM uploads and returns transcript without worker metadata', async t => {
  const calls = [];
  const server = express().use('/api/voice', voiceRouter({
    port: '7020',
    transcribe: async (url, request) => {
      calls.push(url);
      assert.equal(request.body.readUInt32LE(24), 16000);
      return Response.json({ text: 'Đảo Hải Tặc', internal: 'ignored' });
    }
  })).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const url = base + '/api/voice/transcribe';
  const body = encodeWav(new Float32Array(16000));
  const post = headers => fetch(url, { method: 'POST', body, headers });
  assert.deepEqual(await fetch(base + '/api/voice/status').then(r => r.json()), { available: true });
  assert.equal((await post({ 'Content-Type': 'audio/wav', Origin: 'https://other.example' })).status, 403);
  assert.equal((await post({ 'Content-Type': 'application/json' })).status, 415);
  const result = await post({ 'Content-Type': 'audio/wav', Origin: base });
  assert.deepEqual(await result.json(), { text: 'Đảo Hải Tặc' });
  assert.deepEqual(calls, ['http://127.0.0.1:7020/transcribe']);
});
