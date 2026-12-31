'use strict';

const express = require('express');
const MAX_BYTES = 44 + 16000 * 12 * 2;

function voiceRouter({ port = process.env.PHOWHISPER_PORT, transcribe = fetch } = {}) {
  const router = express.Router();
  const enabled = /^\d{1,5}$/.test(port || '') && Number(port) > 0 && Number(port) <= 65535;
  let processing = false;
  router.get('/status', (_req, res) => res.set('Cache-Control', 'no-store').json({ available: enabled }));
  const raw = express.raw({ type: 'audio/wav', limit: MAX_BYTES });
  router.post('/transcribe', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!enabled) return res.sendStatus(503);
    const origin = req.get('origin');
    if (req.get('sec-fetch-site') === 'cross-site' ||
        (origin && origin !== 'https://' + req.get('host') && origin !== 'http://' + req.get('host'))) return res.sendStatus(403);
    if (!req.is('audio/wav')) return res.sendStatus(415);
    if (processing) return res.sendStatus(429);
    raw(req, res, error => error ? res.sendStatus(error.status === 413 ? 413 : 400) : next());
  }, async (req, res) => {
    if (processing) return res.sendStatus(429);
    if (!Buffer.isBuffer(req.body) || req.body.length <= 44) return res.sendStatus(400);
    processing = true;
    try {
      const reply = await transcribe(`http://127.0.0.1:${Number(port)}/transcribe`, {
        method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: req.body,
        signal: AbortSignal.timeout(25000)
      });
      if (!reply.ok) return res.sendStatus([400, 429].includes(reply.status) ? reply.status : 503);
      const { text } = await reply.json();
      return res.json({ text: typeof text === 'string' ? text.trim().slice(0, 160) : '' });
    } catch {
      return res.sendStatus(503);
    } finally {
      processing = false;
    }
  });
  return router;
}

module.exports = { voiceRouter };
