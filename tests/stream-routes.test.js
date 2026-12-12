const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');

process.env.PROVIDERS = 'kkphim,phim4k';
const { KKphimProvider } = require('../src/providers/kkphim');
const { Phim4kProvider } = require('../src/providers/phim4k');

test('movie backup route skips wrong editions and returns the matching alternate source', async t => {
  const lookups = [];
  t.mock.method(KKphimProvider.prototype, 'detail', async () => ({
    type: 'movie', name: 'Phim kiểm thử', originalName: 'Test Film', year: 2025, imdbId: 'tt12345'
  }));
  t.mock.method(Phim4kProvider.prototype, 'search', async () => [
    { slug: 'older', originalName: 'Test Film', year: 1990 },
    { slug: 'other-imdb', originalName: 'Test Film', year: 2025, imdbId: 'tt99999' },
    { slug: 'series', type: 'series', originalName: 'Test Film', year: 2025 },
    { slug: 'matching', originalName: 'Test Film', year: 2025 }
  ]);
  t.mock.method(Phim4kProvider.prototype, 'streamsFromSlug', async slug => {
    lookups.push(slug);
    return [{ name: 'Phim4K · Vietsub', url: 'https://example.test/film.m3u8' }];
  });

  const server = express().use(require('../src/routes')).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/stream/movie/kk_fixture.json?web=1&alternates=1`);
  assert.equal(response.status, 200);
  const { streams } = await response.json();
  assert.deepEqual(lookups, ['matching']);
  assert.equal(streams[0].name, 'Phim4K · Vietsub');
});
