'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('a shared episode round-trips without watch history or streaming URLs', () => {
  const { makeShareLink, readShareLink } = require('../src/frontend-experience');
  const url = new URL(makeShareLink('https://example.test/app?q=private', { id: 'kk_conan', type: 'series' }, 'kk_conan:1:2'));
  assert.equal(url.pathname, '/app');
  assert.equal(url.searchParams.has('q'), false);
  assert.deepEqual(readShareLink(url.search), { type: 'series', id: 'kk_conan', episode: 'kk_conan:1:2' });
  assert.equal(readShareLink('?type=series&title=https%3A%2F%2Fexample.test'), null);
  assert.equal(readShareLink('?type=unknown&title=kk_conan'), null);
});

test('playback distinguishes offline from server failure and unusable sources', () => {
  const { playbackIssue } = require('../src/frontend-experience');
  assert.equal(playbackIssue({ status: 503 }, true), 'server');
  assert.equal(playbackIssue({ status: 403 }, false), 'offline');
  assert.equal(playbackIssue({ status: 403 }, true), 'source');
  assert.equal(playbackIssue(new TypeError('fetch failed'), true), 'connection');
});

test('the playback help shows practical guidance and no placeholder contact or logs', () => {
  const { renderShell } = require('../dist/render-web.cjs');
  const report = renderShell().match(/<dialog[^>]*id="report-dialog"[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(report, 'report has its own read-only dialog');
  assert.match(report, /thử lại hoặc chọn một nguồn phát khác/);
  assert.doesNotMatch(report, /<(?:textarea|input|form|a)\b|github|example\.com|API/i);
  assert.equal((report.match(/<button\b/g) || []).length, 1);
});

test('source selectors use viewer-friendly labels even for unrecognized provider data', () => {
  const { SourcesPage, PlayerSources } = require('../dist/render-web.cjs');
  const { createElement } = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const sources = [
    { name: 'Provider Alpha', title: 'https://example.com/private.m3u8', audio: 'Provider Alpha: HLS' },
    { name: 'Provider Beta', title: 'CDN diagnostics', audio: 'Provider Beta: HLS' }
  ];
  const page = renderToStaticMarkup(createElement(SourcesPage, { name: 'Tên phim', sources, modes: sources.map(source => source.audio) }));
  const picker = renderToStaticMarkup(createElement(PlayerSources, { sources, selected: 0 }));
  for (const html of [page, picker]) {
    assert.match(html, /Nguồn 1/);
    assert.match(html, /Phiên bản khác 2/);
    const visibleText = html.replace(/<[^>]*>/g, ' ');
    assert.doesNotMatch(visibleText, /Provider|\.m3u8|CDN diagnostics|\bHLS\b/);
  }
});

test('the footer keeps about and help without a More tab or install and report actions', () => {
  const { renderShell, SupportPage } = require('../dist/render-web.cjs');
  const { createElement } = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const shell = renderShell();
  const footer = shell.match(/<footer[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer);
  assert.match(footer, /<p class="footer-intro">/);
  assert.deepEqual([...footer.matchAll(/data-view="([^"]+)"/g)].map(match => match[1]), ['about', 'help']);
  assert.doesNotMatch(footer, /github|data-action="report"|install/i);
  assert.doesNotMatch(shell.split('</header>')[0], /install-app|install-button/);
  assert.doesNotMatch(shell, /data-view="more"/);
  const more = renderToStaticMarkup(createElement(SupportPage, { section: 'more', browser: true }));
  assert.deepEqual([...more.matchAll(/data-view="([^"]+)"/g)].map(match => match[1]), ['about', 'help']);
  assert.doesNotMatch(more, /data-action="report"|github|apk|install/i);
});

test('Android handles HTTP errors only for the main frame', () => {
  const java = fs.readFileSync('android/app/src/main/java/com/vietstream/mobile/MainActivity.java', 'utf8');
  assert.match(java, /void onReceivedHttpError[\s\S]*?request\.isForMainFrame\(\)/);
});

test('the compact Discover banner is scoped to installed app modes', () => {
  const css = fs.readFileSync('src/mobile-app.css', 'utf8');
  const compact = css.match(/#cpmv-shell:is\(\[data-mode="android"\], \[data-mode="pwa"\]\)\[data-screen="home"\] \.hero \{([^}]*)\}/)?.[1];
  assert.ok(compact, 'Android/PWA Discover has its own banner rules');
  assert.match(compact, /min-height:\s*clamp\(200px,\s*56vw,\s*240px\)/);
});
