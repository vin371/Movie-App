'use strict';

const express = require('express');
const cors = require('cors');
const path = require('node:path');
const routes = require('./src/routes');
const { voiceRouter } = require('./src/voice-routes');
const { CONFIG } = require('./src/config');

const app = express();
const web = path.join(__dirname, 'dist', 'web');
app.disable('x-powered-by');
app.use(cors({ origin: true }));
// Revalidate the remotely served UI so installed WebViews receive web updates.
app.use((req, res, next) => {
  if (['/app', '/app/1', '/web', '/mobile-app.js', '/mobile-app.css', '/favicon.svg', '/pwa/install.js', '/pwa/manifest.webmanifest'].includes(req.path)) {
    res.set('Cache-Control', 'no-cache, must-revalidate');
  }
  next();
});
app.use('/api/voice', voiceRouter());
app.get('/voice-capture.js', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(__dirname, 'public', 'voice-capture.js')));
app.use('/pwa', express.static(path.join(web, 'pwa')));
app.use('/pwa', express.static(path.join(__dirname, 'public/pwa')));
app.get('/sw.js', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'public/sw.js'));
});
app.get('/hls.min.js', (req, res) => res.sendFile(require.resolve('hls.js/dist/hls.min.js')));
app.get('/favicon.svg', (req, res) => res.sendFile(path.join(web, 'favicon.svg')));
app.get('/download/VietStream.apk', (req, res) =>
  res.download(path.join(__dirname, 'downloads/VietStream-v1.5-debug.apk'), 'VietStream.apk'));
app.get('/download/VietStream-v1.2-debug.apk', (req, res) => res.redirect(302, '/download/VietStream.apk'));
app.get('/download/VietStream-v1.3-debug.apk', (req, res) => res.redirect(302, '/download/VietStream.apk'));
app.get('/download/VietStream-v1.4-debug.apk', (req, res) => res.redirect(302, '/download/VietStream.apk'));
app.get('/mobile-app.css', (req, res) => res.sendFile(path.join(web, 'mobile-app.css')));
app.get('/mobile-app.js', (req, res) => res.sendFile(path.join(web, 'mobile-app.js')));
app.get('/', (req, res) => res.redirect('/app'));
app.get(['/app', '/app/1', '/web'], (req, res) => res.sendFile(path.join(web, 'mobile-app.html')));
// Lightweight readiness probe: never waits on movie providers.
app.get('/api/startup-ready', (req, res) =>
  res.set('Cache-Control', 'no-store').json({ service: 'CPMV Play', ready: true }));
app.use(routes);

// bắt lỗi rẻ nhánh
app.use((err, req, res, next) => {
  console.error('[server] REQUEST_FAILED', req.method);
  if (!res.headersSent) res.status(500).json({ err: 'internal error' });
});

app.listen(CONFIG.port, () => {
  routes.startMovieIndex();
  console.log(`\n🎬 VietStream addon đang chạy.`);
  console.log(`   Manifest (dán vào Nuvio/Stremio): http://localhost:${CONFIG.port}/manifest.json`);
  console.log(`   Trang chủ: http://localhost:${CONFIG.port}/\n`);
});


