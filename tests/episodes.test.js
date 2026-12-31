const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { renderToStaticMarkup } = require('react-dom/server');
const UI = require('../dist/render-web.cjs');

function fixture({ capture = require('../src/voice-capture') } = {}) {
  const elements = new Map();
  function element() {
    return { innerHTML: '', hidden: false, textContent: '', dataset: {},
      setAttribute() {}, focus() {}, append() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} },
      querySelector(id) { return elements.get(id) || elements.set(id, element()).get(id); } };
  }
  const storage = new Map();
  const context = vm.createContext({
    require: module => {
      if (module === './web-ui.jsx') return UI;
      if (module === './voice-capture') return capture;
      if (module === './frontend-experience') return require('../src/frontend-experience');
      if (module === './web-renderer') return {
        render: (target, content) => { target.innerHTML = renderToStaticMarkup(content); },
        unmountWithin() {}
      };
      return require(module);
    },
    document: { getElementById(id) { return elements.get(id) || elements.set(id, element()).get(id); },
      createElement: element, querySelector: element, querySelectorAll: () => [], addEventListener() {} },
    window: { scrollTo() {} }, navigator: {}, console, AbortController, URLSearchParams, setTimeout, clearTimeout, clearInterval,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key) }
  });
  vm.runInContext(fs.readFileSync('src/mobile-app.js', 'utf8').split('const initialQuery =')[0], context);
  return { context, elements, run: code => vm.runInContext(code, context) };
}

test('10,000 episodes render only 25; saved episode opens its correct page and stays highlighted', () => {
  const f = fixture();
  f.run(`state.current = {id:'series', type:'series', videos: Array.from({length:10000}, (_,i) => ({id:'ep'+(i+1), title:'Tập '+(i+1)}))}; rememberEpisode('ep9876'); renderEpisodes();`);
  const html = f.elements.get('episode-browser').innerHTML;
  assert.equal((html.match(/class="episode-chip[ "]/g) || []).length, 25);
  assert.match(html, /is-current[^]*data-id="ep9876" aria-current="true"/);
  assert.match(html, /<option value="395" selected="">/);
  assert.match(html, /Tập 9876/);
  assert.doesNotMatch(html, /episode-grid/);
  f.run('renderEpisodes(999999)');
  assert.match(f.elements.get('episode-browser').innerHTML, /<option value="399" selected="">/);
  assert.doesNotMatch(html, /data-action="episode-(prev|next)"/);
});

test('search text survives state recreation including clearing', () => {
  const f = fixture();
  f.run(`writeStored('vietstream-search', 'Conan');`);
  assert.equal(f.run(`readStored('vietstream-search', '')`), 'Conan');
  f.run(`writeStored('vietstream-search', '');`);
  assert.equal(f.run(`readStored('vietstream-search', 'fallback')`), '');
});

test('page errors never render upstream details', () => {
  const f = fixture();
  f.run(`error(Object.assign(new Error('API 502 at provider.example.test'), {status: 502}));`);
  const html = f.elements.get('app-content').innerHTML;
  assert.match(html, /Chưa tải được nội dung/);
  assert.doesNotMatch(html, /API|502|provider\.example\.test/);
});

test('home renders the first featured film together with the cinema rail', async () => {
  const f = fixture();
  f.context.fetch = async path => ({ ok: true, json: async () => ({
    metas: path.includes('chieu-rap') ? [{ id: 'cinema', name: 'Phim chiếu rạp' }]
      : [{ id: 'featured', name: 'Phim nổi bật đầu tiên', background: 'https://example.test/banner.jpg' }]
  }) });
  await f.run('home(false)');
  const html = f.elements.get('app-content').innerHTML;
  assert.match(html, /class="hero"[^]*<h1>Phim nổi bật đầu tiên<\/h1>/);
  assert.match(html, /id="cinema"[^]*Phim chiếu rạp/);
  assert.doesNotMatch(html, />Xem tiếp<\/h2>/);
});

test('movie cards display Ant Design status ribbons without source ratings', () => {
  const { createElement } = require('react');
  const { KKphimProvider } = require('../src/providers/kkphim');
  const provider = new KKphimProvider({ prefix: 'kk_' });
  const completed = provider.toMeta(provider.normalizeItem({
    slug: 'series', name: 'Một bộ phim', type: 'series', episode_current: 'Trọn bộ (12/12)',
    tmdb: { vote_average: '7.4', vote_count: '18' }
  }, 'series'));
  const movie = provider.toMeta(provider.normalizeItem({
    slug: 'movie', name: 'Một phim lẻ', type: 'single', quality: 'UHD',
    tmdb: { vote_average: 9, vote_count: 2 }
  }));
  const html = renderToStaticMarkup(createElement(UI.CatalogPage, { title: 'Phim', items: [completed, movie] }));
  assert.equal((html.match(/class="ant-ribbon ant-ribbon-placement-start movie-ribbon\b/g) || []).length, 2);
  assert.equal((html.match(/class="ant-ribbon-corner"/g) || []).length, 2);
  assert.match(html, /data-tone="complete"[^>]*>Trọn bộ/);
  assert.match(html, /data-tone="quality"[^>]*>4K/);
  assert.doesNotMatch(html, /movie-rating|Điểm 7,4 trên 10|Chưa có điểm/);
});

test('voice search requests Vietnamese speech and submits the transcript as a movie query', () => {
  const f = fixture();
  let recognition;
  f.context.window.SpeechRecognition = class {
    constructor() { recognition = this; }
    start() {}
    abort() {}
  };
  f.run(`search(false);
    input = document.getElementById('search-box');
    input.isConnected = true;
    submitted = null;
    input.oninput = () => { submitted = input.value; };
    startVoiceSearch(document.getElementById('voice-button'));`);
  assert.equal(recognition.lang, 'vi-VN');
  recognition.onresult({results:[[{transcript:' Conan '}]]});
  assert.equal(f.run('submitted'), 'Conan');
  assert.equal(f.run('state.stopVoice'), null);
  assert.doesNotMatch(f.elements.get('app-content').innerHTML, /Nhập tên tiếng Việt hoặc tên gốc/);
});

test('leaving search aborts speech and ignores a late result', () => {
  const f = fixture();
  let recognition;
  let aborted = false;
  f.context.window.webkitSpeechRecognition = class {
    constructor() { recognition = this; }
    start() {}
    abort() { aborted = true; }
  };
  f.run(`search(false);
    input = document.getElementById('search-box'); input.isConnected = true;
    submitted = false; input.oninput = () => { submitted = true; };
    startVoiceSearch(document.getElementById('voice-button'));
    setView('home');`);
  recognition.onresult({results:[[{transcript:'Phim khác'}]]});
  assert.equal(aborted, true);
  assert.equal(f.run('submitted'), false);
});

test('Android voice bridge replies to the matching request', () => {
  const f = fixture();
  let requestId;
  const bridge = { postMessage(id) { requestId = id; }, onmessage: null };
  f.context.window.CPMVVoice = bridge;
  f.context.window.VietStreamAndroid = {};
  f.run(`search(false);
    input = document.getElementById('search-box'); input.isConnected = true;
    submitted = ''; input.oninput = () => { submitted = input.value; };
    startVoiceSearch(document.getElementById('voice-button'));`);
  bridge.onmessage({ data: JSON.stringify({id:'unknown',text:'Không dùng'}) });
  assert.equal(f.run('submitted'), '');
  bridge.onmessage({ data: JSON.stringify({id:requestId,listening:true}) });
  assert.equal(f.elements.get('voice-status').textContent, 'Đang nghe…');
  bridge.onmessage({ data: JSON.stringify({id:requestId,text:'Người Nhện'}) });
  assert.equal(f.run('submitted'), 'Người Nhện');
  assert.equal(bridge.onmessage, null);
});

test('Android voice control sends a cancel message to the native recognizer', () => {
  const f = fixture();
  const requests = [];
  f.context.window.CPMVVoice = {postMessage: value => requests.push(value)};
  f.run(`search(false); startVoiceSearch(document.getElementById('voice-button')); state.stopVoice();`);
  assert.deepEqual(requests, ['1', 'cancel:1']);
  assert.equal(f.run('state.stopVoice'), null);
});

test('the shared shell puts categories in the header and offers no data transfer controls', () => {
  const html = UI.renderShell();
  assert.match(html, /<header[^>]*>[^]*class="desktop-nav"[^]*<\/header>/);
  assert.match(html, /data-view="library"/);
  assert.match(html, /class="bottom-nav"[^]*data-view="series"[^]*data-view="search"[^]*data-view="resume"[^]*data-view="library"/);
  assert.match(renderToStaticMarkup(require("react").createElement(UI.ContinueShelf, { entries: [], page: true })), /data-view="watched"/);
  assert.doesNotMatch(html, /sidebar|data-dialog|copy-data|restore-data|Sao lưu dữ liệu/);
});

test('saving a film updates the existing library key and keeps watching progress', () => {
  const f = fixture();
  f.run(`writeStored('vietstream-library', [{id:'a',name:'Phim A',type:'series'}]);
    writeStored('vietstream-progress', {a:{id:'a:1:3',updated:12}});
    state.current = {id:'b',name:'Phim B',type:'movie'};
    toggleLibrary('b');`);
  assert.equal(f.run("saved().map(movie => movie.id).join(',')"), 'a,b');
  assert.equal(f.run("readStored('vietstream-progress',{}).a.id"), 'a:1:3');
});

test('watched history works with existing episode records and displays newly played films', async () => {
  const f = fixture();
  f.context.fetch = async path => {
    assert.match(path, /meta\/movie\/old/);
    return {ok:true,json:async()=>({meta:{id:'old',name:'Phim cũ',type:'movie'}})};
  };
  f.run(`writeStored('vietstream-progress', {old:{id:'old',updated:1}});
    state.current={id:'new',name:'Phim mới',type:'movie'};
    rememberEpisode('new');`);
  await f.run('watched(false)');
  assert.match(f.elements.get('app-content').innerHTML, /Phim mới[\s\S]*Phim cũ/);
});

test('all episodes stay available before and after selecting an audio version', async () => {
  const f = fixture();
  f.run(`state.view='detail'; state.current={id:'show',type:'series',videos:[{id:'ep1'},{id:'ep2'}],audioVersions:[{name:'Vietsub',videos:[{id:'ep1'},{id:'ep2'}]},{name:'Lồng tiếng',videos:[{id:'ep1'}]}]}; state.audioModes=[]; state.selectedAudio='';`);
  await f.run('prepareAudioPicker(state.current)');
  assert.equal((f.elements.get('episode-browser').innerHTML.match(/class="episode-chip/g) || []).length, 2);
  f.run("selectAudio('Lồng tiếng')");
  assert.equal((f.elements.get('episode-browser').innerHTML.match(/class="episode-chip/g)||[]).length, 2);
  assert.equal(f.run(`readStored('vietstream-audio:show',null).audio`), 'Lồng tiếng');
});

function player(f, episode = 'ep1') {
  const handlers = {};
  const video = { duration: 120, currentTime: 109, paused: false, isConnected: true,
    addEventListener(name, fn) { handlers[name] = fn; }, removeEventListener(name) { delete handlers[name]; }, pause() {} };
  let panel;
  f.context.video = video;
  f.context.wrap = { append(p) { panel = p; } };
  f.run(`state.current = {id:'series', type:'series', videos:[{id:'ep1'},{id:'ep2'}]}; state.view='player'; state.episodeId='${episode}'; calls=[]; advanceNextEpisode=(...args)=>calls.push(args); setupNextEpisode(video,wrap);`);
  return { video, handlers, get panel() { return panel; } };
}

test('audio preference survives quality or provider changes and never falls back to another language', () => {
  const f = fixture();
  f.run(`state.current={id:'movie'}; rememberSource({name:'KKPhim 1080p · Lồng tiếng'});`);
  assert.equal(f.run(`readStored('vietstream-audio:movie', null).audio`), 'Lồng tiếng');
  f.run(`choices=[{name:'KKPhim HD · Vietsub'}, {name:'OPhim 720p · Lồng tiếng'}, {name:'KKPhim HD · Thuyết minh'}];`);
  assert.equal(f.run(`preferredStream(choices, state.audioPreference).name`), 'OPhim 720p · Lồng tiếng');
  assert.equal(f.run(`preferredStream([choices[0],choices[2]], state.audioPreference)`), null);
  assert.equal(f.run(`audioMode(choices[2])`), 'Thuyết minh');
});

test('opening episode with multiple audio versions presents choices instead of auto-playing first source', async () => {
  const f = fixture();
  f.context.fetch = async () => ({ok:true,json:async()=>({streams:[{name:'VN · Vietsub',url:'sub.m3u8'},{name:'VN · Lồng tiếng',url:'dub.m3u8'}]})});
  f.run(`state.current={id:'movie',type:'series'}; play=()=>{throw Error('Must offer audio choices')};`);
  await f.run(`streams('ep1',true,true)`);
  const html = f.elements.get('app-content').innerHTML;
  assert.match(html, /data-mode="Lồng tiếng"/);
  assert.match(html, /data-mode="Vietsub"/);
  assert.equal(f.run('state.view'), 'streams');
});

test('suggests at 10s, waits through pause/buffering, then advances exactly once at ended', () => {
  const f = fixture(); const p = player(f);
  p.handlers.timeupdate(); assert.equal(p.panel.hidden, true);
  p.video.currentTime = 110; p.handlers.timeupdate(); assert.equal(p.panel.hidden, false);
  p.video.paused = true; p.handlers.pause();
  assert.equal(f.run('calls.length'), 0);
  p.handlers.ended(); p.handlers.ended();
  assert.equal(f.run('calls.length'), 1);
  assert.equal(f.run('calls[0][0].id'), 'ep2');
  assert.equal(f.run('calls[0][1] === video'), true);
});

test('cancel prevents automatic next; navigating away removes listeners', () => {
  const f = fixture(); const p = player(f);
  f.elements.get('#next-cancel').onclick(); p.handlers.ended();
  assert.equal(f.run('calls.length'), 0);
  f.run('state.playbackCleanup()');
  assert.equal(Object.keys(p.handlers).length, 0);
});

test('last episode never suggests a nonexistent next episode', () => {
  const f = fixture(); const p = player(f, 'ep2');
  assert.equal(p.panel, undefined);
  assert.equal(Object.keys(p.handlers).length, 0);
});

 test('next episode changes source in place without rebuilding fullscreen video or navigation', async () => {
  const f = fixture();
  f.context.fetch = async () => ({ok:true,json:async()=>({streams:[{name:'VN',url:'next.m3u8'}]})});
  f.context.video = {isConnected:true};
  f.context.wrap = {};
  f.context.panel = {hidden:true,querySelector:()=>({textContent:''}),remove(){}};
  f.run(`state.view='player'; state.current={id:'series',type:'series'}; state.episodeId='ep1'; state.preferredSource='VN'; loaded=null; setupNextEpisode=()=>{}; loadVideoSource=(v,s)=>{loaded={v,s}}; setView=()=>{throw Error('Must not navigate or rebuild fullscreen')};`);
  await f.run(`advanceNextEpisode({id:'ep2'},video,wrap,panel,()=>{})`);
  assert.equal(f.run('state.episodeId'), 'ep2');
  assert.equal(f.run('loaded.v === video'), true);
  assert.equal(f.run('loaded.s.url'), 'next.m3u8');
});

test('a movie version opens the player flow immediately without an episode picker', async () => {
  const f = fixture();
  f.run(`state.view = 'detail'; state.current = {id:'film', type:'movie', audioVersions:[{name:'Vietsub', videos:[{id:'full'}]}]}; calls = []; streams = (...args) => calls.push(args);`);
  await f.run('prepareAudioPicker(state.current)');
  assert.match(f.elements.get('audio-picker').innerHTML, /data-mode="Vietsub"/);
  assert.match(f.elements.get('audio-picker').innerHTML, /Xem Vietsub/);
  assert.doesNotMatch(f.elements.get('audio-picker').innerHTML, /class="audio-menu"/);
  assert.equal(f.elements.has('episode-browser'), false);
  f.run("selectAudio('Vietsub')");
  assert.equal(JSON.stringify(f.run('calls')), '[["film",true,true]]');
});

test('a title tagged series with one video across audio versions plays its video directly', async () => {
  const f = fixture();
  f.run(`const full={id:'conan:1:1',title:'Tập 1'};
    state.view='detail';
    state.current={id:'conan',type:'series',videos:[full],audioVersions:[
      {name:'Vietsub',videos:[full]}, {name:'Lồng tiếng',videos:[full]}
    ]};
    calls=[]; streams=(...args)=>calls.push(args);`);
  await f.run('prepareAudioPicker(state.current)');
  assert.match(f.elements.get('audio-picker').innerHTML, /xem ngay/);
  assert.equal(f.elements.has('episode-browser'), false);
  f.run("selectAudio('Vietsub')");
  assert.equal(JSON.stringify(f.run('calls')), '[["conan:1:1",true,true]]');
});

test('detail renders the episode picker from returned metadata, independent of the card type', async () => {
  const f = fixture();
  const video = {id:'show:1:1',title:'Tập 1'};
  let second = null;
  f.context.fetch = async () => ({ok:true,json:async()=>({meta:{
    id:'show',type:'series',name:'Phim kiểm thử',videos:[video],audioVersions:[
      {name:'Vietsub',videos:second?[video,second]:[video]}
    ]
  }})});
  await f.run("detail('movie','show')");
  assert.doesNotMatch(f.elements.get('app-content').innerHTML, /id="episode-browser"/);
  second = {id:'show:1:2',title:'Tập 2'};
  await f.run("detail('movie','show')");
  assert.match(f.elements.get('app-content').innerHTML, /id="episode-browser"/);
  f.run("selectAudio('Vietsub')");
  assert.equal((f.elements.get('episode-browser').innerHTML.match(/class="episode-chip/g)||[]).length, 2);
});

test('opening a movie prefers a direct stream of the selected version over an embed', async () => {
  const f = fixture();
  f.context.fetch = async () => ({ok:true,json:async()=>({streams:[
    {name:'Embed · Vietsub', externalUrl:'https://example.test/player'},
    {name:'Direct · Vietsub', url:'https://example.test/live.m3u8'},
    {name:'Direct · Lồng tiếng', url:'https://example.test/dub.m3u8'}
  ]})});
  f.run(`state.current={id:'film',type:'movie'}; state.selectedAudio='Vietsub'; selected=null;
    writeStored('vietstream-audio:film', {audio:'Vietsub',name:'Embed · Vietsub'});
    play=index=>{selected=state.streams[index]};`);
  await f.run("streams('film', true, true)");
  assert.equal(f.run('selected.name'), 'Direct · Vietsub');
});

test('movie stream lookup requests backups when the primary lacks the selected audio', async () => {
  const f = fixture();
  const paths = [];
  f.context.fetch = async path => {
    paths.push(path);
    const backup = path.includes('alternates=1');
    return {ok:true,json:async()=>({streams:[
      {name: backup ? 'Nguồn dự phòng · Vietsub' : 'Lồng tiếng', url:'https://example.test/live.m3u8'}
    ]})};
  };
  f.run(`state.current={id:'film',type:'movie'}; state.selectedAudio='Vietsub'; selected=null;
    play=index=>{selected=state.streams[index]};`);
  await f.run("streams('film', true, true)");
  assert.equal(paths.length, 2);
  assert.equal(f.run('selected.name'), 'Nguồn dự phòng · Vietsub');
});

test('provider keeps remaining servers when one fails and does not substitute another episode', async () => {
  const BaseProvider = require('../src/providers/base');
  const provider = new BaseProvider({id:'test',name:'Test'});
  provider.extractStreamItem = async item => {
    if (item.m3u8 === 'broken') throw Error('server down');
    return {url:item.m3u8};
  };
  const result = await provider.streamsFromDetail({type:'series',servers:[
    {items:[{name:'Tập 2',m3u8:'broken'}]},
    {items:[{name:'Tập 1'},{name:'Tập 3',m3u8:'https://example.test/wrong.m3u8'}]},
    {items:[{name:'Tập 2',m3u8:'https://example.test/right.m3u8',embed:'https://example.test/player'}]}
  ]},{episode:2});
  assert.deepEqual(result.map(source => source.url), ['https://example.test/right.m3u8']);
  assert.equal(result[0]._fallbackUrl,'https://example.test/player');
});

test('uses HLS.js when Chromium reports tentative native HLS support', async () => {
  const f = fixture();
  let loaded;
  f.context.window.Hls = class {
    static isSupported() { return true; }
    static Events = { ERROR: 'error' };
    on() {}
    loadSource(url) { loaded = url; }
    attachMedia() {}
    destroy() {}
  };
  f.context.video = {
    isConnected: true, canPlayType: () => 'maybe', addEventListener() {}, removeEventListener() {},
    pause() {}, removeAttribute() {}, load() {}
  };
  f.run(`state.view='player';
    loadVideoSource(video, {name:'Vietsub',url:'https://example.test/film.m3u8'}, document.getElementById('player-status'));`);
  try {
    await Promise.resolve();
    assert.equal(loaded, 'https://example.test/film.m3u8');
    assert.equal(f.context.video.src, undefined);
  } finally {
    f.run('state.stopSource()');
  }
});

test('a failing video CDN falls back to the original URL for the selected audio version', () => {
  const f = fixture();
  const handlers = new Map();
  const media = {
    isConnected: true,
    addEventListener: (event, handler) => handlers.set(event, handler),
    removeEventListener: event => handlers.delete(event),
    pause() {}, removeAttribute() {}, load() {}
  };
  f.context.video = media;
  f.run(`state.view = 'player';
    const direct = {name:'Vietsub', url:'https://media.test/film.mp4', cdnUrl:'https://cdn.test/film.mp4'};
    state.streams = [{name:'Lồng tiếng',url:'https://media.test/dub.mp4'}, direct];
    loadVideoSource(video, direct, document.getElementById('player-status'));`);
  try {
    assert.equal(media.src, 'https://cdn.test/film.mp4');
    media.error = true;
    handlers.get('error')();
    assert.equal(media.src, 'https://media.test/film.mp4');
  } finally {
    f.run('state.stopSource()');
  }
});


test('permanently removing selected episodes resumes the latest remaining episode', () => {
  const f = fixture();
  f.run(`state.current = {id:'series', name:'Bộ phim', type:'series', videos:[
    {id:'ep1',title:'Tập 1'}, {id:'ep2',title:'Tập 2'}, {id:'ep3',title:'Tập 3'}
  ]};
  rememberEpisode('ep1', { position: 34, duration: 120 });
  rememberEpisode('ep2', { position: 65, duration: 120 });
  rememberEpisode('ep3', { position: 78, duration: 120 });
  result = removeProgress([], [{movieId:'series',episodeId:'ep3'}, {movieId:'series',episodeId:'ep2'}]);`);
  assert.equal(f.run('result.items[0].id'), 'ep1');
  assert.equal(f.run('watchedEpisode().episodes.ep3'), undefined);
  assert.equal(f.run('historyEntries()[0].resumeEpisodes.length'), 1);
  f.run("removeProgress(['series']);");
  assert.equal(f.run('continueEntries().length'), 0);
  assert.equal(f.run('watchedEpisode()'), undefined);
});

test('bulk removal and undo of saved movies leaves watching progress intact', () => {
  const f = fixture();
  f.run(`writeStored('vietstream-library', [{id:'a'}, {id:'b'}, {id:'c'}]);
    writeStored('vietstream-progress', {a:{id:'old',updated:1}});
    result = removeSaved(['a','c']);`);
  assert.equal(f.run("saved().map(item => item.id).join(',')"), 'b');
  assert.equal(f.run("readStored('vietstream-progress',{}).a.id"), 'old');
  assert.equal(f.run('result.undo().length'), 3);
});

test('next-episode playback reuses prefetched sources and retries an empty prefetch', async () => {
  const f = fixture();
  let requests = 0;
  let supplied = [];
  f.context.fetch = async () => {
    requests++;
    const streams = supplied;
    return { ok: true, json: async () => ({ streams }) };
  };
  f.run("state.current = { id: 'series', type: 'series' }; prefetchEpisodeSources(state.current, 'ep2');");
  await f.run('nextSources.result');
  supplied = [{ name: 'VN', url: 'next.m3u8' }];
  assert.equal((await f.run("episodeSources(state.current, 'ep2')")).streams[0].url, 'next.m3u8');
  assert.equal(requests, 2);
  f.run("prefetchEpisodeSources(state.current, 'ep3');");
  await f.run('nextSources.result');
  assert.equal((await f.run("episodeSources(state.current, 'ep3')")).streams[0].url, 'next.m3u8');
  assert.equal(requests, 3);
});

test('pressing the pending episode repeatedly keeps one lookup and a later selection wins', async () => {
  const f = fixture();
  const requests = [];
  f.context.fetch = (url, options) => new Promise(resolve => requests.push({ url, signal: options.signal, resolve }));
  f.run(`state.view='player'; state.current={id:'series',type:'series'}; state.episodeId='ep1';
    state.activeSource={name:'Nguồn · Vietsub'}; played=[]; startPlayerSource=(id)=>played.push(id);`);
  const first = f.run("switchPlayerEpisode('ep2')");
  await f.run("switchPlayerEpisode('ep2')");
  assert.equal(requests.length, 1);
  const latest = f.run("switchPlayerEpisode('ep3')");
  assert.equal(requests.length, 2);
  assert.equal(requests[0].signal.aborted, true);
  const source = { name: 'Nguồn · Vietsub', url: 'clip.m3u8' };
  requests[1].resolve({ ok: true, json: async () => ({ streams: [source] }) });
  await latest;
  requests[0].resolve({ ok: true, json: async () => ({ streams: [source] }) });
  await first;
  assert.deepEqual(Array.from(f.run('played')), ['ep3']);
});

test('PhoWhisper mic starts on the first click and sends audio only on the second click', async () => {
  const audio = new ArrayBuffer(100);
  const calls = [];
  const f = fixture({ capture: { openCapture: async () => ({ finish: () => audio }) } });
  f.context.AudioContext = function () {};
  f.context.AudioWorkletNode = function () {};
  f.context.navigator.mediaDevices = { getUserMedia() {} };
  f.context.fetch = async (path, options) => {
    calls.push({ path, options });
    return { ok: true, json: async () => path.endsWith('status') ? { available: true } : { text: 'Đảo Hải Tạc' } };
  };
  f.run(`state.view='search'; query=null; changeSearch=(text)=>{query=text};
    document.getElementById('search-box').isConnected=true;
    button=document.getElementById('voice-button');`);
  await f.run('startVoiceSearch(button)');
  assert.equal(calls.length, 1);
  assert.equal(f.elements.get('voice-session').dataset.phase, 'recording');
  await f.run('startVoiceSearch(button)');
  assert.equal(calls[1].options.method, 'POST');
  assert.equal(calls[1].options.body, audio);
  assert.equal(f.run('query'), 'Đảo Hải Tạc');
  assert.equal(f.elements.get('voice-session').hidden, true);
});

test('voice search suggests the nearest title when the recognised spelling differs', async () => {
  const f = fixture();
  f.context.fetch = async () => ({ ok: true, json: async () => ({
    items: [{ id: 'kk_dao-hai-tac', name: 'Đảo Hải Tặc', type: 'series', originalName: 'One Piece' }]
  }) });
  f.run("state.view='search'; state.voiceQuery='Đảo Hải Tạc'; document.getElementById('search-box').value='Đảo Hải Tạc'; document.getElementById('search-results').isConnected=true;");
  await f.run("runSearch('Đảo Hải Tạc')");
  assert.equal(f.run('state.searchSuggestion'), 'Đảo Hải Tặc');
});
