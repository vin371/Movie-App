const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');

process.env.PROVIDERS = 'kkphim,phim4k';
const { KKphimProvider } = require('../src/providers/kkphim');
const { Phim4kProvider } = require('../src/providers/phim4k');

test('animated feature with Full metadata is a playable movie even from an old series card', async t => {
  const slug = 'conan-full-fixture';
  const upstream = {
    slug, name: 'Phim hoạt hình dài', type: 'hoathinh', episode_current: 'Full', episode_total: 1
  };
  t.mock.method(KKphimProvider.prototype, 'request', async () => ({
    status: true,
    movie: upstream,
    episodes: [{server_name:'Vietsub',server_data:[
      {name:'Full',slug:'full',link_m3u8:'https://example.test/conan.m3u8'}
    ]}]
  }));
  const { providerMovieType } = require('../src/utils');
  assert.equal(providerMovieType(upstream), 'movie');
  assert.equal(providerMovieType({...upstream,episode_current:'Tập 1',episode_total:12}), 'series');
  assert.equal(providerMovieType({...upstream,episode_total:12}, [{items:[{name:'Full'}]}]), 'series');

  const server = express().use(require('../src/routes')).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { meta } = await fetch(`${base}/meta/series/kk_${slug}.json?web=1`).then(r => r.json());
  assert.equal(meta.type, 'movie');
  assert.equal(meta.videos, undefined);
  const legacy = await fetch(`${base}/meta/series/kk_${slug}.json`).then(r => r.json());
  assert.equal(legacy.meta.type, 'series');
  assert.equal(legacy.meta.videos[0].id, `kk_${slug}:1:1`);
  const { streams } = await fetch(`${base}/stream/movie/${meta.id}.json?web=1`).then(r => r.json());
  assert.equal(streams[0].url, 'https://example.test/conan.m3u8');
});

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
    return [{ name: 'Phim4K · Vietsub', url: 'https://example.test/film.m3u8', behaviorHints: { bingeGroup: 'source-vi', proxyHeaders: { request: { Authorization: 'test-secret' } } }, rawResponse: 'test-secret' }];
  });

  const server = express().use(require('../src/routes')).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/stream/movie/kk_fixture.json?web=1&alternates=1`);
  assert.equal(response.status, 200);
  const { streams } = await response.json();
  assert.deepEqual(lookups, ['matching']);
  assert.equal(streams[0].name, 'Phim4K · Vietsub');
  assert.deepEqual(streams[0].behaviorHints, { bingeGroup: 'source-vi' });
  assert.doesNotMatch(JSON.stringify(streams), /test-secret|rawResponse|proxyHeaders/);
});
