'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
test('cinema feeds use Vietnam and deduplicate safe TMDB movies with no future releases', async () => {
  const { createCinema } = require('../src/cinema');
  let calls = 0;
  const cinema = createCinema({ token: 'test', today: () => '2026-12-23', request: async url => {
    calls++;
    assert.match(url, /region=VN/);
    assert.match(url, /language=vi-VN/);
    return { results: [{id: 42,title:'Phim',release_date:'2026-12-21'}, {id:42,title:'Duplicate',release_date:'2026-12-21'},{id:43,title:'Later',release_date:'2026-12-24'}] };
  }});
  assert.deepEqual((await cinema.list()).map(x=>x.id), ['tmdb_42']);
  await cinema.list();
  assert.equal(calls,1);
});
test('trailer chooses official Vietnamese YouTube video only, rejecting unsafe IDs', () => {
  const { selectTrailer } = require('../src/cinema');
  const video = (key,lang,official=true) => ({key,iso_639_1:lang,official,type:'Trailer',site:'YouTube'});
  assert.equal(selectTrailer([video('English____','en'),video('Vietnam____','vi'),video('NoOfficial_','vi',false),video('https://bad','vi')]), 'Vietnam____');
  assert.equal(selectTrailer([video('NoOfficial_','vi',false)]), null);
});
test('missing token returns no cinema movies without network requests', async () => {
  const { createCinema } = require('../src/cinema');
  const cinema = createCinema({token:'',request:()=>{throw Error('called')}});
  assert.deepEqual(await cinema.list(), []);
});
test('online matching requires exact IMDb identity and actual returned source', async () => {
  const { matchOnline } = require('../src/cinema');
  const provider = {prefix:'kk_',search:async()=>[{slug:'wrong',type:'movie',imdbId:'tt999'},{slug:'exact',type:'movie',imdbId:'tt123'}], streamsFromSlug:async slug=>slug==='exact'?[{url:'https://example.com/movie.m3u8'}]:[]};
  assert.equal(await matchOnline({name:'A',imdbId:'tt123'},[provider]),'kk_exact');
  assert.equal(await matchOnline({name:'A',imdbId:'tt456'},[provider]),null);
  provider.streamsFromSlug = async()=>[];
  assert.equal(await matchOnline({name:'A',imdbId:'tt123'},[provider]),null);
});
test('cinema detail never offers film playback without a matched online source',()=>{
  const { createElement } = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { CinemaDetail, CinemaCatalog } = require('../dist/render-web.cjs');
  const movie={id:'tmdb_42',name:'Phim mới',trailerId:'Vietnam____'};
  const html=renderToStaticMarkup(createElement(CinemaDetail,{movie,android:true}));
  assert.match(html,/Xem trailer/);
  assert.match(html,/aria-haspopup="dialog"/);
  assert.doesNotMatch(html,/<iframe/);
  assert.doesNotMatch(html,/Xem phim/);
  assert.match(renderToStaticMarkup(createElement(CinemaDetail,{movie:{...movie,trailerId:null,onlineId:'kk_exact'}})),/Xem phim/);
  const catalog=renderToStaticMarkup(createElement(CinemaCatalog,{source:{page:{items:[],more:false}}}));
  assert.match(catalog,/Phim chiếu rạp/);
  assert.doesNotMatch(catalog,/Đã có bản online/);
});

test('existing home catalogue renders without waiting for the independent cinema request', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const body = fs.readFileSync(require.resolve('../src/mobile-app.js'), 'utf8');
  const snippet = body.slice(body.indexOf('async function home('), body.indexOf('async function openCatalog('));
  let rendered;
  const item = { id:'kk_movie',name:'Phim online',type:'movie' };
  const ctx = { setView:()=>1, status:()=>{}, state:{viewRequest:1}, catalog:async()=>[item],
    catalogFeed:(type,id,items)=>({page:{items}}), cinemaFeed:items=>({page:{items}}),
    loadCinemaWeek:()=>new Promise(()=>{}), renderPage:(_component,props)=>{rendered=props}, UI:{Home:'Home'},
    continueEntries:()=>[], removeProgress:()=>{} };
  const home = vm.runInNewContext(snippet+';home',ctx);
  const result = await Promise.race([home(false).then(()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),50))]);
  assert.equal(result,true);
  assert.equal(rendered.movie.id,'kk_movie');
});

test('TMDB attribution appears only on the dedicated credits screen', () => {
  const {createElement} = require('react');
  const {renderToStaticMarkup} = require('react-dom/server');
  const {CinemaCatalog,SupportPage} = require('../dist/render-web.cjs');
  const html = renderToStaticMarkup(createElement(CinemaCatalog,{source:{page:{items:[],more:false}}}));
  assert.doesNotMatch(html,/Nguồn dữ liệu|tmdb-logo\.svg|not endorsed or certified by TMDB/);
  const about = renderToStaticMarkup(createElement(SupportPage,{section:'about'}));
  assert.doesNotMatch(about,/tmdb-logo\.svg|not endorsed or certified by TMDB/);
  const credits = renderToStaticMarkup(createElement(SupportPage,{section:'credits'}));
  assert.match(credits,/Bản quyền/);
  assert.match(credits,/tmdb-logo\.svg/);
  assert.match(credits,/not endorsed or certified by TMDB/);
});

test('the library links to credits without displaying provider attribution', () => {
  const { createElement } = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { LibraryPage } = require('../dist/render-web.cjs');
  const css = require('node:fs').readFileSync('src/mobile-app.css','utf8');
  assert.doesNotMatch(css, /\[data-surface="app"\][^{]*\.site-footer\s*\{/);
  const html = renderToStaticMarkup(createElement(LibraryPage, { items: [], following: [] }));
  assert.match(html, /data-view="credits"[^>]*>Bản quyền<\/button>/);
  assert.doesNotMatch(html, /tmdb-logo\.svg|TMDB|Giới thiệu|Trợ giúp/);
});

test('weekly cinema requests the Vietnamese release window and continues older after pagination', async () => {
  const { createCinema } = require('../src/cinema');
  const seen = [];
  const cinema = createCinema({ token: 'fixture', today: () => '2026-12-23', request: async url => {
    const { pathname, searchParams } = new URL(url);
    assert.equal(pathname, '/3/discover/movie');
    assert.equal(searchParams.get('region'), 'VN');
    assert.equal(searchParams.get('with_release_type'), '3|2');
    assert.equal(searchParams.get('sort_by'), 'release_date.desc');
    const start = searchParams.get('release_date.gte');
    seen.push(start);
    return { total_pages: 2, results: [
      { id: 7, title: 'Mở màn', release_date: start },
      { id: 8, title: 'Tuần sau', release_date: '2026-12-28' }
    ] };
  } });
  const first = await cinema.week(0, 1);
  assert.deepEqual([first.start, first.end], ['2026-12-21', '2026-12-23']);
  assert.deepEqual(first.items.map(movie => movie.id), ['tmdb_7']);
  assert.deepEqual(first.next, { week: 0, page: 2 });
  const final = await cinema.week(0, 2);
  assert.deepEqual(final.next, { week: 1, page: 1 });
  const prior = await cinema.week(1, 1);
  assert.deepEqual([prior.start, prior.end], ['2026-12-14', '2026-12-20']);
  assert.deepEqual(seen, ['2026-12-21', '2026-12-21', '2026-12-14']);
});

test('now-playing catalogue includes later pages and sorts newest releases first', async () => {
  const { createCinema } = require('../src/cinema');
  const dates = ['2026-12-01', '2026-12-19', '2026-12-23'];
  const cinema = createCinema({ token: 'fixture', today: () => '2026-12-26', request: async url => {
    const page = Number(new URL(url).searchParams.get('page'));
    return { total_pages: 3, results: [{ id: page, title: 'Phim ' + page, release_date: dates[page - 1] }] };
  } });
  assert.deepEqual((await cinema.list()).map(movie => movie.id), ['tmdb_3', 'tmdb_2', 'tmdb_1']);
});

test('cinema timeline merges this week with recent playing films, applies Moveek dates and uses reliable TMDB scores', async () => {
  const { createCinema } = require('../src/cinema');
  const movie = (id, title, release_date, votes, popularity) =>
    ({ id, title, release_date, vote_average: 7.4, vote_count: votes, popularity });
  const cinema = createCinema({
    token: 'fixture', today: () => '2026-12-23',
    moveekFeed: async () => ({ items: [
      { title: 'Suất Chiếu Mùa Đông', tmdbId: 4, releaseDate: '2026-12-25' },
      { title: 'Ngày cũ', releaseDate: '2026-12-20', nowPlaying: true }
    ] }),
    request: async url => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('now_playing')) return { results: [
        movie(2, 'Ngày Cũ', '2026-12-19', 4, 40), movie(3, 'Quá cũ', '2026-10-01', 50, 300)
      ] };
      if (pathname.endsWith('/4')) return movie(4, 'Suất Chiếu Mùa Đông', '2026-12-24', 15, 100);
      assert.equal(searchParams.get('region'), 'VN');
      assert.equal(searchParams.get('release_date.lte'), '2026-12-27');
      return { total_pages: 2, results: [movie(1, 'Phim mới', '2026-12-23', 100, 80)] };
    }
  });
  const result = await cinema.timeline(0, 1);
  assert.deepEqual(result.items.map(item => [item.id, item.released, item.rating, item.hot]), [
    ['tmdb_4', '2026-12-25', 7.4, true],
    ['tmdb_1', '2026-12-23', 7.4, true],
    ['tmdb_2', '2026-12-20', undefined, false]
  ]);
  assert.equal(result.items[2].nowPlaying, true);
  assert.equal(result.more, true);
});

test('future timeline uses the full Vietnamese week when Moveek is unavailable', async () => {
  const { createCinema } = require('../src/cinema');
  const cinema = createCinema({
    token: 'fixture', today: () => '2026-12-23',
    moveekFeed: async () => { throw new Error('unavailable'); },
    request: async url => {
      const { searchParams } = new URL(url);
      assert.equal(searchParams.get('release_date.gte'), '2026-12-28');
      assert.equal(searchParams.get('release_date.lte'), '2027-01-03');
      return { results: [{ id: 1, title: 'Sắp chiếu', release_date: '2027-01-01' }] };
    }
  });
  const result = await cinema.timeline(-1, 1);
  assert.equal(result.items[0].released, '2027-01-01');
});
