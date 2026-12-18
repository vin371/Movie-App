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

test('diagnostics never include stream links or viewing position', () => {
  const { formatReport } = require('../src/frontend-experience');
  const report = formatReport({ name: 'Conan', id: 'kk_conan' }, { title: 'Episode 2' }, { name: 'KKphim https://token.test/secret', url: 'https://token.test/secret', position: 1234 });
  assert.match(report, /Conan/);
  assert.match(report, /Episode 2/);
  assert.match(report, /KKphim/);
  assert.doesNotMatch(report, /token\.test|1234/);
});

test('the shared shell adds a footer and keeps installation out of the header', () => {
  const shell = fs.readFileSync('src/web-shell.jsx', 'utf8');
  assert.doesNotMatch(shell.split('</header>')[0], /install-app|install-button/);
  assert.match(shell, /<footer[^>]*className="site-footer"/);
  assert.match(shell, /data-view="more"/);
});

test('Android handles HTTP errors only for the main frame', () => {
  const java = fs.readFileSync('android/app/src/main/java/com/vietstream/mobile/MainActivity.java', 'utf8');
  assert.match(java, /void onReceivedHttpError[\s\S]*?request\.isForMainFrame\(\)/);
});
