'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MovieIndex, normalize, createMovieSearch } = require('../src/movie-search');
const { movieInfo } = require('../src/movie-info');
const { cdnVideoUrl } = require('../src/media-cdn');

const movies = [
  { id: 'kk_conan', name: 'Thám Tử Lừng Danh Conan: Vụ án tiền giả Ultra 30', originalName: 'Detective Conan: The Counterfeit Case of Ultra 30', alternateNames: ['名探偵コナン 30号殺人事件'], type: 'movie', year: 2026 },
  { id: 'kk_potter', name: 'Harry Potter Và Hòn Đá Phù Thủy', originalName: 'Harry Potter and the Sorcerer’s Stone', type: 'movie' },
  { id: 'kk_blue', name: 'Hành Tinh Xanh', originalName: 'The Blue Planet', type: 'series' },
  { id: 'kk_blue_2', name: 'Hành Tinh Xanh 2', originalName: 'Blue Planet II', type: 'series' },
  { id: 'other', name: 'Từ Địa Ngục Đến Connaught', type: 'movie' },
  { id: 'donna', name: 'Aunty Donna: Ngôi Nhà Vui Vẻ', type: 'series' },
  { id: 'conn', name: 'Eric C. Conn: Trò Lừa Lịch Sử', type: 'series' },
  { id: 'kk_show', name: 'Thám Tử Lừng Danh Conan', originalName: 'Detective Conan', type: 'series' }
];

test('title search ranks exact, incomplete, accentless, original and misspelled names', () => {
  const index = new MovieIndex();
  movies.forEach(movie => index.add(movie));
  for (const [query, id] of [
    ['vụ án tiền giả ultra 30', 'kk_conan'], ['vu an tien gia 30', 'kk_conan'],
    ['conna ultra', 'kk_conan'], ['conna', 'kk_show'], ['counterfiet case', 'kk_conan'], ['名探偵コナン', 'kk_conan'],
    ['hary poter', 'kk_potter'], ['harry pot', 'kk_potter'],
    ['hanh tinh xanh', 'kk_blue'], ['hanh tinh xanh 2', 'kk_blue_2'], ['detective conan', 'kk_show']
  ]) assert.equal(index.rank(normalize(query))[0]?.movie.id, id, query);
  assert.equal(index.rank('hary poter')[0].corrected, true);
  assert.equal(index.rank('harry pot')[0].corrected, false);
  assert.deepEqual(index.rank('conan 31'), []);
  assert.deepEqual(index.rank('zzxqvv'), []);
});

test('index updates replace stale title postings', () => {
  const index = new MovieIndex();
  index.add({ id: 'kk_one', name: 'Alpha' });
  index.add({ id: 'kk_one', name: 'Omega' });
  assert.equal(index.rank('omega')[0].movie.id, 'kk_one');
  assert.deepEqual(index.rank('alpha'), []);
});

test('source fallback keeps editions and seasons while deduplicating the same title', async () => {
  const works = [
    { slug: 'one', name: 'Blue Planet', type: 'series', year: 2001, season: 1 },
    { slug: 'two', name: 'Blue Planet', type: 'series', year: 2001, season: 2 }
  ];
  const provider = prefix => ({ search: async () => works, toMeta: work => ({ ...work, id: prefix + work.slug }) });
  const search = createMovieSearch({ kkphim: provider('kk_'), other: provider('other_') });
  const { items, suggestion } = await search.search('blue palnet');
  assert.deepEqual(items.map(movie => movie.id), ['kk_one', 'kk_two']);
  assert.equal(suggestion, 'Blue Planet');
});

test('movie info keeps valid release dates and credits and ignores source upload dates', () => {
  const local = { type: 'series', season: 3, released: '2026-02-29', created: '2026-01-01', director: ['Đang cập nhật'] };
  const catalog = { released: '2024-02-29T00:00:00Z', writer: ['Vince Gilligan'], director: ['Michelle MacLaren'], imdbRating: '9.5' };
  assert.equal(movieInfo(local).released, undefined);
  assert.deepEqual(movieInfo(local, catalog), {
    released: '2024-02-29', releaseSource: 'IMDb', seriesPremiere: true,
    writer: ['Vince Gilligan'], director: ['Michelle MacLaren'], cast: [], country: [], genres: [], imdbRating: 9.5
  });
  assert.equal(movieInfo({ ...local, released: '2025-03-01' }, catalog).seriesPremiere, false);
});

test('only unsigned video on the configured HTTPS origin goes to the CDN', () => {
  const route = value => cdnVideoUrl(value, 'https://media.example.com', 'https://cdn.example.com');
  assert.equal(route('https://media.example.com/test/master.m3u8'), 'https://cdn.example.com/test/master.m3u8');
  assert.equal(route('https://media.example.com/test/movie.mp4?token=abc'), undefined);
  assert.equal(route('https://media.example.com.attacker.test/test/movie.mp4'), undefined);
  assert.equal(route('https://media.example.com/test/index.html'), undefined);
});
