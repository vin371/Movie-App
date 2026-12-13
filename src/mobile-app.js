const { createElement } = require('react');
const UI = require('./web-ui.jsx');
const { render, unmountWithin } = require('./web-renderer');
const app = document.getElementById('app-content');
let pageKey = 0;
const renderPage = (Component, props) => render(app, createElement(Component, { ...props, key: ++pageKey }));
const show = (target, Component, props) => render(target, createElement(Component, props));

const api = async (path, options) => { const response = await fetch(path, options); if (!response.ok) throw Error(`API ${response.status}`); return response.json(); };
const getStreams = (movie, id, alternates = false) =>
  api(`/stream/${movie.type || 'movie'}/${encodeURIComponent(id)}.json?web=1${alternates ? '&alternates=1' : ''}`);

// Quản lý state tập trung
const state = {
  view: 'home',
  activeTab: 'home',
  items: [],
  current: null,
  streams: [],
  lastDetail: null,
  searchQuery: readStored('vietstream-search', ''),
  searchResults: [],
  history: [],
  wakeLock: null,
  isLocked: false,
  lockTimer: null
};

function readStored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeStored(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage may be full or disabled. */ }
}
function watchedEpisode() {
  return readStored('vietstream-progress', {})[state.current?.id];
}
function rememberEpisode(id) {
  const { id: movieId, name, type, poster, background, releaseInfo, year } = state.current;
  const entries = Object.entries(readStored('vietstream-progress', {})).filter(([key]) => key !== movieId).slice(-199);
  const movie = { id: movieId, name, type, poster, background, releaseInfo, year };
  writeStored('vietstream-progress', Object.fromEntries([...entries, [movieId, { id, movie, updated: Date.now() }]]));
}

function hasEpisodePicker(movie) {
  if (movie?.type !== 'series') return false;
  const videos = [movie.videos, ...(movie.audioVersions || []).map(version => version.videos)];
  let firstId;
  for (const list of videos) {
    for (const video of list || []) {
      if (!video?.id) continue;
      if (firstId && video.id !== firstId) return true;
      firstId = video.id;
    }
  }
  return false;
}

function playbackId(movie) {
  return movie.type === 'series' ? episodeVideos().find(video => video?.id)?.id || movie.id : movie.id;
}

function renderEpisodes(page) {
  const target = document.getElementById('episode-browser');
  if (!target || !hasEpisodePicker(state.current)) return;
  if (state.audioModes && !state.selectedAudio) {
    show(target, UI.Notice, { message: 'Chọn chế độ ở trên để mở danh sách tập.' });
    return;
  }
  const videos = episodeVideos().filter(video => video?.id);
  if (!videos.length) {
    show(target, UI.Notice, { message: 'Chưa có tập cho chế độ này.' });
    return;
  }
  const last = watchedEpisode()?.id;
  const selected = videos.findIndex(v => v.id === last);
  const pages = Math.ceil(videos.length / 25);
  const currentPage = Math.max(0, Math.min(pages - 1, page ?? Math.floor(Math.max(0, selected) / 25)));
  const onJump = event => {
    event.preventDefault();
    const input = event.currentTarget.elements['episode-number'];
    if (!input.reportValidity()) return;
    const number = Number(input.value);
    const episode = videos.find(video => Number(video.episode) === number) || videos[number - 1];
    if (episode) streams(episode.id, true, true);
  };
  show(target, UI.EpisodePicker, { videos, last, selected, pages, page: currentPage, onJump });
  const activeRange = target.querySelector('.episode-ranges [aria-pressed=true]');
  const ranges = activeRange?.parentElement;
  if (ranges) ranges.scrollLeft += activeRange.getBoundingClientRect().left - ranges.getBoundingClientRect().left - 4;
}

function episodeVideos() {
  const version = state.current?.audioVersions?.find(item => audioMode({name: item.name}) === state.selectedAudio);
  return version?.videos || state.current?.videos || [];
}

async function prepareAudioPicker(movie, knownModes) {
  const target = document.getElementById('audio-picker');
  show(target, UI.Loading, { message: 'Đang tải chế độ xem…' });
  try {
    let modes = knownModes || [...new Set((movie.audioVersions || []).map(item => audioMode({name:item.name})))];
    if (!modes.length) {
      const id = playbackId(movie);
      let result = await getStreams(movie, id);
      if (movie.type === 'movie' && !result.streams?.length) result = await getStreams(movie, id, true);
      modes = [...new Set((result.streams || []).map(audioMode))];
    }
    if (state.current !== movie || state.view !== 'detail') return;
    state.audioModes = modes;
    const previous = readStored(`vietstream-audio:${movie.id}`, null);
    state.selectedAudio = modes.includes(previous?.audio) ? previous.audio : '';
    const showEpisodes = hasEpisodePicker(movie);
    show(target, UI.AudioPicker, { modes, selected: state.selectedAudio, showEpisodes });
    if (showEpisodes) renderEpisodes();
  } catch {
    if (state.current !== movie || state.view !== 'detail') return;
    show(target, UI.AudioError);
  }
}

function selectAudio(mode) {
  const movie = state.current;
  const key = `vietstream-audio:${movie.id}`;
  const previous = readStored(key, null);
  state.selectedAudio = mode;
  state.audioPreference = previous?.audio === mode ? previous : {audio:mode};
  writeStored(key, state.audioPreference);
  if (hasEpisodePicker(movie)) {
    prepareAudioPicker(movie, state.audioModes);
    const heading = document.querySelector('.episode-panel .section-head');
    (document.querySelector('.audio-toggle') || heading)?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'nearest' });
  } else {
    streams(playbackId(movie), true, true);
  }
}

const saved = () => { try { return JSON.parse(localStorage.getItem('vietstream-library') || '[]'); } catch { return []; } };
function updateLibraryTab(items = saved()) {
  const count = document.getElementById('library-count');
  if (!count) return;
  count.hidden = !items.length;
  count.textContent = items.length > 99 ? '99+' : String(items.length);
  count.closest?.('button')?.setAttribute('aria-label', items.length ? `Tủ phim, ${items.length} phim đã lưu` : 'Tủ phim');
}

function backupMovie(movie) {
  if (typeof movie?.id !== 'string' || !movie.id || movie.id.length > 300 ||
      typeof movie.name !== 'string' || !movie.name.trim()) return null;
  const image = value => typeof value === 'string' && /^https?:\/\//i.test(value) ? value.slice(0, 2048) : undefined;
  return {
    id: movie.id, name: movie.name.slice(0, 500), type: movie.type === 'series' ? 'series' : 'movie',
    poster: image(movie.poster), background: image(movie.background),
    releaseInfo: typeof movie.releaseInfo === 'string' ? movie.releaseInfo.slice(0, 500) : undefined,
    year: typeof movie.year === 'number' ? movie.year : undefined
  };
}

function backupEpisode(progress) {
  if (typeof progress?.id !== 'string' || !progress.id || progress.id.length > 400) return null;
  return {
    id: progress.id, updated: Number.isFinite(progress.updated) ? progress.updated : 0,
    movie: backupMovie(progress.movie) || undefined
  };
}

function createBackup() {
  return JSON.stringify({
    format: 'cpmv-play-data-v1',
    library: saved().map(backupMovie).filter(Boolean),
    progress: Object.entries(readStored('vietstream-progress', {})).map(([id, item]) => [id, backupEpisode(item)])
  });
}

function restoreBackup(text) {
  if (text.length > 2000000) throw Error('Mã sao lưu quá dài.');
  let backup;
  try { backup = JSON.parse(text); } catch { throw Error('Mã sao lưu không hợp lệ.'); }
  if (backup?.format !== 'cpmv-play-data-v1' || !Array.isArray(backup.library) || !Array.isArray(backup.progress)) {
    throw Error('Mã sao lưu không hợp lệ.');
  }
  const movies = new Map(saved().map(movie => [movie.id, movie]));
  for (const raw of backup.library) {
    const movie = backupMovie(raw);
    if (movie && !movies.has(movie.id)) movies.set(movie.id, movie);
  }
  const progress = new Map(Object.entries(readStored('vietstream-progress', {})));
  for (const entry of backup.progress) {
    if (!Array.isArray(entry)) continue;
    const [id, raw] = entry;
    const item = backupEpisode(raw);
    if (typeof id !== 'string' || !id || id.length > 300 || !item || item.movie && item.movie.id !== id) continue;
    if (!progress.has(id) || item.updated > (progress.get(id)?.updated || 0)) progress.set(id, item);
  }
  const library = [...movies.values()];
  const history = [...progress].sort((a,b) => (b[1]?.updated || 0) - (a[1]?.updated || 0)).slice(0, 200);
  const libraryKey = 'vietstream-library';
  const oldLibrary = localStorage.getItem(libraryKey);
  try {
    localStorage.setItem(libraryKey, JSON.stringify(library));
    localStorage.setItem('vietstream-progress', JSON.stringify(Object.fromEntries(history)));
  } catch {
    if (oldLibrary === null) localStorage.removeItem(libraryKey);
    else localStorage.setItem(libraryKey, oldLibrary);
    throw Error('Thiết bị không lưu được dữ liệu. Mã sao lưu vẫn có thể dùng lại.');
  }
  updateLibraryTab(library);
  return { movies: library.length, watched: history.length };
}

async function copyBackup() {
  const code = document.getElementById('backup-code');
  const status = document.getElementById('backup-status');
  code.value = createBackup();
  status.hidden = false;
  try {
    await navigator.clipboard.writeText(code.value);
    status.textContent = 'Đã sao chép dữ liệu.';
  } catch {
    code.focus();
    code.select();
    status.textContent = 'Hãy sao chép mã đang được chọn.';
  }
}

const status = message => renderPage(UI.Loading, { message });
const error = (e) => renderPage(UI.PageError, { message: e.message });

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      state.wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch { /* ignore */ }
  if (window.VietStreamAndroid?.keepScreenOn) {
    window.VietStreamAndroid.keepScreenOn(true);
  }
}

function releaseWakeLock() {
  try {
    if (state.wakeLock) {
      state.wakeLock.release();
      state.wakeLock = null;
    }
  } catch { /* ignore */ }
  if (window.VietStreamAndroid?.keepScreenOn) {
    window.VietStreamAndroid.keepScreenOn(false);
  }
}

function setView(view, push = true) {
  clearTimeout(state.carouselTimer);
  state.stopVoice?.();
  if (view !== 'search') state.searchRequest?.abort();
  if (state.view === 'player') {
    state.stopSource?.();
    state.stopSource = null;
    state.playbackCleanup?.();
    state.playbackCleanup = null;
    state.isLocked = false;
    window.VietStreamAndroid?.lockOrientation?.(false);
    clearTimeout(state.lockTimer);
  }
  if (push && state.view && state.view !== view) {
    state.history.push({ 
      view: state.view, 
      lastDetail: state.lastDetail ? { ...state.lastDetail } : null,
      searchQuery: state.searchQuery,
      searchResults: [...state.searchResults],
      searchResultQuery: state.searchResultQuery,
      searchSuggestion: state.searchSuggestion
    });
  }
  state.view = view;
  const request = state.viewRequest = (state.viewRequest || 0) + 1;
  const tabs = [...document.querySelectorAll('nav [data-view]')];
  if (tabs.some(button => button.dataset.view === view)) state.activeTab = view;
  tabs.forEach(button => {
    const active = button.dataset.view === state.activeTab;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', view === state.activeTab ? 'page' : 'location');
    else button.removeAttribute('aria-current');
  });
  const moreSelected = ['series', 'cinema', 'watched'].includes(state.activeTab);
  document.querySelectorAll('nav [data-action="more"]').forEach(button => {
    button.classList.toggle('active', moreSelected);
    if (moreSelected) button.setAttribute('aria-current', 'location');
    else button.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);

  if (view === 'player') {
    requestWakeLock();
  } else {
    releaseWakeLock();
  }
  return request;
}

function goBack() {
  if (state.view === 'player') {
    if (state.lastDetail) {
      detail(state.lastDetail.type, state.lastDetail.id, false);
      return;
    }
  }
  if (state.view === 'streams') {
    if (state.lastDetail) {
      detail(state.lastDetail.type, state.lastDetail.id, false);
      return;
    }
  }

  const prev = state.history.pop();
  if (!prev) {
    home(false);
    return;
  }

  if (prev.view === 'search') {
    state.searchQuery = prev.searchQuery ?? state.searchQuery;
    state.searchResults = prev.searchResults || state.searchResults;
    state.searchResultQuery = prev.searchResultQuery;
    state.searchSuggestion = prev.searchSuggestion;
    search(false);
  } else if (prev.view === 'new') {
    newest(false);
  } else if (prev.view === 'series') {
    series(false);
  } else if (prev.view === 'cinema') {
    cinema(false);
  } else if (prev.view === 'watched') {
    watched(false);
  } else if (prev.view === 'library') {
    library(false);
  } else if (prev.view === 'detail' && prev.lastDetail) {
    detail(prev.lastDetail.type, prev.lastDetail.id, false);
  } else {
    home(false);
  }
}

window.handleAndroidBack = function() {
  const transfer = document.getElementById('data-dialog');
  if (transfer?.open) {
    transfer.close();
    return true;
  }
  const more = document.getElementById('more-dialog');
  if (more?.open) {
    more.close();
    return true;
  }
  if (state.view === 'home' && state.history.length === 0) {
    return false;
  }
  goBack();
  return true;
};

const catalog = async (type, id) => { 
  try { 
    return (await api(`/catalog/${type}/${id}.json`)).metas || []; 
  } catch { 
    return []; 
  } 
};

async function home(push = true) {
  const request = setView('home', push);
  status('Đang tải phim…');
  const [featured, other, seriesList] = await Promise.all([
    catalog('movie', 'kkphim-phim-le'),
    catalog('movie', 'phim4k-phim-le'),
    catalog('series', 'kkphim-phim-bo')
  ]);
  if (request !== state.viewRequest) return;
  state.items = [...featured, ...other, ...seriesList];
  if (!state.items.length) {
    renderPage(UI.PageError, { message: 'Hiện chưa tải được danh sách phim.' });
    return;
  }
  const films = [...new Map(state.items.map(film => [film.id, film])).values()].slice(0, 5);
  renderPage(UI.Home, { featured, movies: other, shows: seriesList });
  setupCarousel(films);
}

function setupCarousel(films) {
  const carousel = document.getElementById('featured');
  const slide = carousel.querySelector('.featured-slide');
  let index = 0;
  function show(next) {
    index = (next + films.length) % films.length;
    const movie = films[index];
    show(slide, UI.Hero, { movie, key: movie.id, saved: saved().some(item => item.id === movie.id) });
  }
  function schedule() {
    clearTimeout(state.carouselTimer);
    if (films.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    state.carouselTimer = setTimeout(() => {
      if (!carousel.isConnected) return;
      if (!document.hidden && !slide.matches(':focus-within')) show(index + 1);
      schedule();
    }, 6000);
  }
  show(0);
  if (films.length === 1) return;
  schedule();
  let start;
  slide.addEventListener('touchstart', event => { start = event.changedTouches[0]; }, {passive:true});
  slide.addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(end.clientY - start.clientY)) {
      show(index + (dx < 0 ? 1 : -1));
      schedule();
    }
    start = null;
  }, {passive:true});
}

async function newest(push = true) {
  const request = setView('new', push);
  status('Đang tải phim mới…');
  const items = await catalog('movie', 'kkphim-phim-le');
  if (request !== state.viewRequest) return;
  state.items = items;
  renderPage(UI.CatalogPage, { title: 'Phim mới', items, subtitle: 'Phim lẻ mới cập nhật', empty: 'Chưa tải được phim mới.' });
}

async function series(push = true) {
  const request = setView('series', push);
  status('Đang tải phim bộ…');
  try {
    const items = await catalog('series', 'kkphim-phim-bo');
    if (request !== state.viewRequest) return;
    state.items = items;
    renderPage(UI.CatalogPage, { title: 'Phim bộ', items, subtitle: items.length ? items.length + ' phim' : '', empty: 'Chưa có phim bộ từ nguồn hiện tại.' });
  } catch (e) {
    error(e);
  }
}

function library(push = true) {
  setView('library', push);
  const items = saved();
  renderPage(UI.CatalogPage, { title: 'Tủ phim', items, local: true,
    subtitle: items.length ? items.length + ' phim đã lưu' : 'Phim lưu trên thiết bị này.',
    empty: 'Tủ phim còn trống. Mở chi tiết phim và chọn “Lưu vào tủ phim”.' });
}

async function cinema(push = true) {
  const request = setView('cinema', push);
  status('Đang tải phim chiếu rạp…');
  const items = await catalog('movie', 'kkphim-chieu-rap');
  if (request !== state.viewRequest) return;
  state.items = items;
  renderPage(UI.CatalogPage, { title: 'Chiếu rạp', items, gridClass: 'grid tab-grid', empty: 'Chưa tải được phim chiếu rạp.' });
}

async function watched(push = true) {
  const request = setView('watched', push);
  status('Đang tải lịch sử xem…');
  const entries = Object.entries(readStored('vietstream-progress', {}))
    .sort((a,b) => (b[1]?.updated || 0) - (a[1]?.updated || 0)).slice(0, 20);
  const movies = await Promise.all(entries.map(async ([id, progress]) => {
    if (progress?.movie?.name) return progress.movie;
    try {
      const { meta } = await api(`/meta/movie/${encodeURIComponent(id)}.json?web=1`);
      return meta;
    } catch {
      return null;
    }
  }));
  if (request !== state.viewRequest) return;
  state.items = movies.filter(movie => movie?.id);
  renderPage(UI.CatalogPage, { title: 'Đã xem', items: state.items, gridClass: 'grid tab-grid', empty: 'Chưa có phim trong lịch sử xem.' });
}

function search(push = true) {
  setView('search', push);
  const prevQuery = state.searchQuery || '';
  renderPage(UI.SearchPage, { query: prevQuery });
  const input = document.getElementById('search-box');
  const output = document.getElementById('search-results');

  if (state.searchResults.length && state.searchResultQuery === prevQuery.trim()) {
    show(output, UI.SearchResults, { items: state.searchResults, suggestion: state.searchSuggestion });
  }
  else if (prevQuery) runSearch(prevQuery);

  let timer;
  input.oninput = () => {
    state.stopVoice?.();
    state.searchRequest?.abort();
    document.getElementById('voice-status').hidden = true;
    state.searchQuery = input.value;
    writeStored('vietstream-search', input.value);
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (input.isConnected) runSearch(input.value.trim());
    }, 350);
  };
}

function startVoiceSearch(button) {
  if (state.stopVoice) {
    state.stopVoice();
    return;
  }
  const input = document.getElementById('search-box');
  const status = document.getElementById('voice-status');
  const bridge = window.CPMVVoice;
  const Speech = !window.VietStreamAndroid && (window.SpeechRecognition || window.webkitSpeechRecognition);
  function message(text) {
    status.textContent = text;
    status.hidden = !text;
  }
  if (!bridge && !Speech) {
    message('Bạn có thể đọc tên phim bằng mic trên bàn phím hoặc mở CPMV Play bằng Chrome.');
    input.focus();
    return;
  }

  let cancel;
  let timeout;
  function finish(text, feedback = '') {
    if (state.stopVoice !== stop) return;
    state.stopVoice = null;
    clearTimeout(timeout);
    if (bridge) bridge.onmessage = null;
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', 'Tìm phim bằng giọng nói');
    show(document.getElementById('voice-icon'), UI.Icon, { name: 'mic' });
    message(feedback);
    if (!text?.trim() || !input.isConnected) return;
    input.value = text.trim().slice(0, 160);
    input.oninput();
  }
  function stop() {
    finish('');
    cancel?.();
  }
  state.stopVoice = stop;
  button.setAttribute('aria-pressed', 'true');
  button.setAttribute('aria-label', 'Dừng nghe');
  show(document.getElementById('voice-icon'), UI.Icon, { name: 'stop' });
  message(bridge ? 'Đang mở mic…' : 'Đang nghe…');
  timeout = setTimeout(() => {
    finish('', 'Chưa nghe được tên phim. Hãy thử lại.');
    cancel?.();
  }, bridge ? 60000 : 30000);

  try {
    if (bridge) {
      const id = String(state.voiceId = (state.voiceId || 0) + 1);
      bridge.onmessage = event => {
        let result;
        try { result = JSON.parse(event.data); } catch { return; }
        if (result?.id !== id) return;
        if (result.listening) message('Đang nghe…');
        else finish(result.text, result.error);
      };
      cancel = () => bridge.postMessage(`cancel:${id}`);
      bridge.postMessage(id);
      return;
    }
    const speaker = new Speech();
    speaker.lang = 'vi-VN';
    speaker.continuous = false;
    speaker.interimResults = false;
    speaker.onresult = event => finish(event.results[event.resultIndex || 0]?.[0]?.transcript);
    speaker.onend = () => finish('', 'Chưa nghe được tên phim. Hãy thử lại.');
    speaker.onerror = event => finish('', ['not-allowed', 'service-not-allowed'].includes(event.error)
      ? 'Hãy cho phép trình duyệt dùng mic rồi thử lại.'
      : 'Chưa nhận được giọng nói. Hãy thử lại hoặc gõ tên phim.');
    cancel = () => speaker.abort();
    speaker.start();
  } catch {
    finish('', 'Mic chưa sẵn sàng. Bạn có thể gõ tên phim.');
  }
}

async function runSearch(query) {
  state.searchQuery = query;
  writeStored('vietstream-search', query);
  const output = document.getElementById('search-results');
  if (!output) return;
  state.searchRequest?.abort();
  if (query.length < 2) {
    state.searchResults = [];
    state.searchSuggestion = '';
    state.searchResultQuery = '';
    render(output, null);
    return;
  }
  show(output, UI.Loading, { message: 'Đang tìm phim…' });
  const request = new AbortController();
  state.searchRequest = request;
  const isCurrent = () => output.isConnected && !request.signal.aborted && document.getElementById('search-box')?.value.trim() === query;
  try {
    const { items, suggestion } = await api(`/api/search?q=${encodeURIComponent(query)}`, { signal: request.signal });
    if (!isCurrent()) return;
    state.searchResultQuery = query;
    state.searchResults = items;
    state.searchSuggestion = suggestion;
    state.items = items;
    if (items.length) show(output, UI.SearchResults, { items, suggestion });
    else show(output, UI.Empty, { children: 'Không tìm thấy phim phù hợp. Hãy thử tên khác.' });
  } catch {
    if (isCurrent()) show(output, UI.Empty, { children: 'Lỗi kết nối khi tìm kiếm. Vui lòng thử lại.' });
  } finally {
    if (state.searchRequest === request) state.searchRequest = null;
  }
}

async function detail(type, id, push = true) {
  const request = setView('detail', push);
  status('Đang tải chi tiết phim...');
  try {
    const { meta: m } = await api(`/meta/${type}/${encodeURIComponent(id)}.json?web=1`);
    if (request !== state.viewRequest) return;
    m.type ||= type;
    state.current = m;
    state.audioModes = [];
    state.selectedAudio = '';
    state.lastDetail = { type: m.type, id };
    const showEpisodes = hasEpisodePicker(m);
    const inLibrary = saved().some(x => x.id === m.id);
    renderPage(UI.MovieDetail, { movie: m, showEpisodes, saved: inLibrary });
    show(document.getElementById('movie-facts'), UI.MovieFacts, { movie: m });
    if (showEpisodes) renderEpisodes();
    prepareAudioPicker(m);
    api(`/api/movie-info/${m.type}/${encodeURIComponent(m.id)}`).then(info => {
      const facts = document.getElementById('movie-facts');
      if (request === state.viewRequest && facts) show(facts, UI.MovieFacts, { movie: m, extra: info });
    }).catch(() => {});
  } catch (e) {
    if (request === state.viewRequest) error(e);
  }
}

function audioMode(source) {
  const label = String(source.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  if (/song\s*ngu/.test(label)) return 'Song ngữ';
  if (/long[\s-]*tieng|\b(?:dub|lt)\b/.test(label)) return 'Lồng tiếng';
  if (/thuyet[\s-]*minh|voice.?over|\btm\b/.test(label)) return 'Thuyết minh';
  if (/viet[\s-]*sub|phu[\s-]*de|\b(?:sub|vs)\b/.test(label)) return 'Vietsub';
  // Unknown versions must not be silently treated as Vietsub.
  return source.behaviorHints?.bingeGroup || source.name || 'Nguồn khác';
}

function preferredStream(list, preference) {
  if (!preference) return null;
  const matches = list.filter(source => audioMode(source) === preference.audio);
  return matches.find(source => source.url && source.name === preference.name)
    || matches.find(source => source.url) || matches[0] || null;
}

function rememberSource(source) {
  state.preferredSource = source.name;
  state.audioPreference = { audio: audioMode(source), name: source.name };
  writeStored(`vietstream-audio:${state.current.id}`, state.audioPreference);
}

async function streams(id, push = true, autoPlay = false, knownSources) {
  const request = state.streamRequest = (state.streamRequest || 0) + 1;
  const m = state.current;
  if (!m) return;
  setView('streams', push);
  state.episodeId = id;
  status('Đang tìm nguồn phát…');
  try {
    const hasRoute = () => state.view === 'streams' && state.current === m && state.episodeId === id && request === state.streamRequest;
    const available = knownSources || (await getStreams(m, id)).streams;
    if (!hasRoute()) return;
    const usable = (available || []).filter(source => source.url || source.externalUrl);
    let list = state.selectedAudio ? usable.filter(source => audioMode(source) === state.selectedAudio) : usable;
    if (!list.length && m.type === 'movie' && !knownSources) {
      const result = await getStreams(m, id, true);
      if (!hasRoute()) return;
      list = (result.streams || []).filter(source => (source.url || source.externalUrl)
        && (!state.selectedAudio || audioMode(source) === state.selectedAudio));
    }
    state.streams = list || [];
    const preference = readStored(`vietstream-audio:${m.id}`, null);
    const modes = [...new Set(state.streams.map(audioMode))];
    const preferred = preferredStream(list, state.selectedAudio ? { ...preference, audio: state.selectedAudio } : preference)
      || (modes.length === 1 ? preferredStream(list, { audio: modes[0] }) : null);
    if (autoPlay && preferred) {
      play(list.indexOf(preferred), false);
      return;
    }
    renderPage(UI.SourcesPage, { name: m.name, modes, selected: state.selectedAudio, retryId: id,
      sources: list.map(source => ({ name: source.name, title: source.title, audio: audioMode(source) })) });
  } catch (e) {
    if (state.view !== 'streams' || request !== state.streamRequest) return;
    renderPage(UI.SourcesPage, { failed: true, retryId: id });
  }
}

function play(index, push = true) {
  const source = state.streams[index];
  if (!source) return;
  setView('player', push);
  renderPage(UI.PlayerPage, { title: state.current?.name, source: source.name || source.title });
  const wrap = document.getElementById('player-wrap');
  const statusEl = document.getElementById('player-status');
  // Xử lý chạm vào video để hiện nút khóa và tự mờ đi sau 3.5 giây
  const showControlsTemporarily = () => {
    wrap.classList.add('show-lock');
    clearTimeout(state.lockTimer);
    state.lockTimer = setTimeout(() => {
      wrap.classList.remove('show-lock');
    }, 3500);
  };

  wrap.addEventListener('click', showControlsTemporarily);
  wrap.addEventListener('touchstart', showControlsTemporarily, { passive: true });

  if (source.externalUrl) {
    rememberSource(source);
    rememberEpisode(state.episodeId || state.current.id);
    const frame = document.createElement('iframe');
    frame.title = 'Trình phát phim';
    frame.allow = 'autoplay; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    frame.src = source.externalUrl;
    wrap.append(frame);
    const link = document.getElementById('player-external');
    link.href = source.externalUrl;
    link.hidden = false;
    statusEl.textContent = 'Nếu video không hiện trong app, hãy mở nguồn trong trình duyệt.';
    statusEl.hidden = false;
    return;
  }
  if (!source.url) {
    statusEl.hidden = false;
    statusEl.textContent = 'Nguồn này không có liên kết phát.';
    return;
  }

  const video = document.createElement('video');
  video.controls = true;
  video.autoplay = true;
  video.playsInline = true;
  wrap.append(video);
  setupNextEpisode(video, wrap);

  loadVideoSource(video, source, statusEl);
}

let hlsScript;

function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  hlsScript ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/hls.min.js';
    script.onload = () => resolve(window.Hls);
    script.onerror = () => {
      script.remove();
      reject(Error('Could not load HLS player'));
    };
    document.head.append(script);
  }).catch(error => {
    hlsScript = null;
    throw error;
  });
  return hlsScript;
}

function loadVideoSource(video, preferred, statusEl) {
  state.stopSource?.();
  const mode = audioMode(preferred);
  const links = new Set();
  function attemptsFor(source) {
    if (!source.url || links.has(source.url) || audioMode(source) !== mode) return [];
    const attempts = [];
    if (source.cdnUrl && !links.has(source.cdnUrl)) {
      attempts.push({ ...source, url: source.cdnUrl, viaCdn: true });
      links.add(source.cdnUrl);
    }
    links.add(source.url);
    return [...attempts, source];
  }
  const sources = [preferred, ...state.streams].flatMap(attemptsFor);
  const sourceLabel = document.getElementById('player-source');
  const startButton = document.getElementById('player-start');
  const retryButton = document.getElementById('player-retry');
  const externalLink = document.getElementById('player-external');
  const findEmbed = sources => sources.find(source => audioMode(source) === mode && (source.externalUrl || source.fallbackUrl));
  let embed = findEmbed(state.streams);
  let lookedForAlternates = false;
  let index = 0;
  let stopAttempt;
  let stopped = false;
  const isCurrentPlayer = () => !stopped && video.isConnected && state.view === 'player';

  function notice(message) {
    statusEl.textContent = message;
    statusEl.hidden = !message;
  }

  state.stopSource = () => {
    stopped = true;
    stopAttempt?.();
    startButton.hidden = true;
    startButton.onclick = null;
  };

  async function tryNext() {
    if (++index < sources.length) return attempt(sources[index]);
    const movie = state.current;
    if (movie.type === 'movie' && !lookedForAlternates) {
      lookedForAlternates = true;
      notice('Đang tìm nguồn dự phòng cùng phiên bản…');
      try {
        const { streams = [] } = await getStreams(movie, movie.id, true);
        if (!isCurrentPlayer()) return;
        const backups = streams.filter(source => audioMode(source) === mode);
        embed ||= findEmbed(backups);
        for (const source of backups) {
          const attempts = attemptsFor(source);
          if (!attempts.length) continue;
          sources.push(...attempts);
          state.streams.push(source);
        }
        if (index < sources.length) return attempt(sources[index]);
      } catch { /* Report playback failure and leave the recovery controls available. */ }
    }
    if (!isCurrentPlayer()) return;
    notice('Không phát được nguồn hiện tại. Hãy chọn nguồn khác hoặc thử lại.');
    retryButton.hidden = false;
    if (embed) {
      externalLink.href = embed.externalUrl || embed.fallbackUrl;
      externalLink.hidden = false;
    }
  }

  function attempt(source) {
    let active = true;
    let hls;
    let timeout;
    let recoveredMedia = false;
    let recorded = false;
    const isCurrent = () => active && isCurrentPlayer();
    const path = source.url.split(/[?#]/)[0];
    const direct = /.(?:mp4|m4v|webm|mov|ogv|mp3|m4a|wav|ogg|aac)$/i.test(path);
    const isHls = /.m3u8$/i.test(path);
    startButton.hidden = true;
    retryButton.hidden = true;
    externalLink.hidden = true;
    sourceLabel.textContent = source.name || source.title || 'Nguồn phát';
    notice(index ? 'Đang thử nguồn khác cùng phiên bản…' : 'Đang tải video…');

    function fail() {
      if (!isCurrent()) return;
      stopAttempt();
      tryNext();
    }

    function watchForTimeout() {
      timeout ||= setTimeout(fail, source.viaCdn ? 5500 : 18000);
    }

    function clearWatchdog() {
      clearTimeout(timeout);
      timeout = null;
    }

    function requestPlay() {
      video.play().catch(error => {
        if (!isCurrent() || error.name === 'AbortError') return;
        if (error.name === 'NotAllowedError') {
          clearWatchdog();
          notice('Bấm để bắt đầu phát video.');
          startButton.hidden = false;
          return;
        }
        fail();
      });
    }

    function started() {
      clearWatchdog();
      startButton.hidden = true;
      notice('');
      if (!recorded) {
        recorded = true;
        rememberSource(source);
        rememberEpisode(state.episodeId || state.current.id);
      }
    }

    function mediaError() {
      if (video.error) fail();
    }

    function waiting() {
      if (!video.paused) watchForTimeout();
    }

    stopAttempt = () => {
      if (!active) return;
      active = false;
      startButton.hidden = true;
      clearWatchdog();
      video.removeEventListener('canplay', requestPlay);
      video.removeEventListener('playing', started);
      video.removeEventListener('error', mediaError);
      video.removeEventListener('waiting', waiting);
      video.removeEventListener('pause', clearWatchdog);
      hls?.destroy();
      video.pause();
      video.removeAttribute('src');
      video.load();
    };

    startButton.onclick = requestPlay;
    video.addEventListener('canplay', requestPlay, { once: true });
    video.addEventListener('playing', started);
    video.addEventListener('error', mediaError);
    video.addEventListener('waiting', waiting);
    video.addEventListener('pause', clearWatchdog);
    watchForTimeout();

    function nativePlayback() {
      video.src = source.url;
    }

    if (direct) {
      nativePlayback();
      return;
    }

    loadHls().then(Hls => {
      if (!isCurrent()) return;
      if (!Hls?.isSupported()) return nativePlayback();
      hls = new Hls({ maxBufferLength: 45, maxMaxBufferLength: 90 });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!isCurrent() || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
          recoveredMedia = true;
          hls.recoverMediaError();
        } else if (!isHls && data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR) {
          hls.destroy();
          hls = null;
          nativePlayback();
        } else {
          fail();
        }
      });
      hls.loadSource(source.url);
      hls.attachMedia(video);
    }).catch(() => { if (isCurrent()) nativePlayback(); });
  }

  attempt(sources[0]);
}

async function advanceNextEpisode(next, video, wrap, panel, retry) {
  const movie = state.current;
  const previous = state.episodeId;
  const request = state.streamRequest = (state.streamRequest || 0) + 1;
  const countdown = panel.querySelector('.next-countdown');
  panel.hidden = false;
  countdown.textContent = 'Đang tải tập tiếp theo…';
  try {
    const result = await getStreams(movie, next.id);
    if (state.view !== 'player' || state.current !== movie || state.episodeId !== previous || !video.isConnected || state.streamRequest !== request) return;
    const list = (result.streams || []).filter(source => source.url && !source.externalUrl);
    const preference = state.audioPreference || readStored(`vietstream-audio:${movie.id}`, null);
    const source = preferredStream(list, preference) || (!preference ? list.find(item => item.name === state.preferredSource) || list[0] : null);
    if (!source && preference) throw Error(`Tập tiếp theo chưa có bản ${preference.audio}. Hãy chọn nguồn khác để tiếp tục.`);
    if (!source) throw Error('Chưa có nguồn phát trực tiếp. Bạn có thể thử lại hoặc chọn nguồn khác.');
    // Keep the same video element and fullscreen container across episodes.
    // Rebuilding either would close Android WebView's native fullscreen player.
    state.stopSource?.();
    state.stopSource = null;
    state.playbackCleanup?.();
    state.playbackCleanup = null;
    unmountWithin(panel);
    panel.remove();
    state.episodeId = next.id;
    state.streams = result.streams || [];
    setupNextEpisode(video, wrap);
    const statusEl = document.getElementById('player-status');
    statusEl.hidden = true;
    loadVideoSource(video, source, statusEl);
  } catch (e) {
    if (state.view !== 'player' || state.streamRequest !== request || !video.isConnected) return;
    countdown.textContent = `Không chuyển được tập: ${e.message}`;
    retry();
  }
}

function setupNextEpisode(video, wrap) {
  if (!hasEpisodePicker(state.current)) return;
  const videos = episodeVideos();
  const index = videos.findIndex(v => v.id === state.episodeId);
  const next = index >= 0 ? videos[index + 1] : null;
  if (!next) return;
  let cancelled = false;
  let advancing = false;
  const panel = document.createElement('aside');
  panel.className = 'next-episode';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Tập tiếp theo');
  wrap.append(panel);
  show(panel, UI.NextEpisode, { title: next.title || 'Tập ' + (index + 2) });
  const advance = () => {
    if (advancing || !video.isConnected || state.view !== 'player') return;
    advancing = true;
    advanceNextEpisode(next, video, wrap, panel, () => { advancing = false; });
  };
  panel.querySelector('#next-now').onclick = advance;
  panel.querySelector('#next-cancel').onclick = () => { cancelled = true; panel.hidden = true; };
  const update = () => {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    const remaining = video.duration - video.currentTime;
    panel.hidden = cancelled || remaining > 10 || remaining < 0;
    if (!panel.hidden) panel.querySelector('.next-countdown').textContent = `Tự chuyển sau ${Math.max(0, Math.ceil(remaining))} giây${video.paused ? ' · Đang tạm dừng' : ''}`;
  };
  const ended = () => { if (!cancelled) advance(); };
  video.addEventListener('timeupdate', update);
  video.addEventListener('pause', update);
  video.addEventListener('play', update);
  video.addEventListener('ended', ended);
  state.playbackCleanup = () => {
    video.removeEventListener('timeupdate', update);
    video.removeEventListener('pause', update);
    video.removeEventListener('play', update);
    video.removeEventListener('ended', ended);
    video.pause();
  };
}

function toggleOverlayLock() {
  state.isLocked = !state.isLocked;
  const lockBtn = document.getElementById('web-overlay-lock');
  const blocker = document.getElementById('touch-blocker');

  // Thông báo tới Native Android nếu đang chạy WebView
  if (window.VietStreamAndroid?.lockOrientation) {
    window.VietStreamAndroid.lockOrientation(state.isLocked);
  }

  if (state.isLocked) {
    if (lockBtn) {
      lockBtn.classList.add('locked');
      lockBtn.setAttribute('aria-pressed', 'true');
      show(document.getElementById('lock-label'), UI.LockLabel, { locked: true });
    }
    if (blocker) blocker.classList.add('active');
  } else {
    if (lockBtn) {
      lockBtn.classList.remove('locked');
      lockBtn.setAttribute('aria-pressed', 'false');
      show(document.getElementById('lock-label'), UI.LockLabel, { locked: false });
    }
    if (blocker) blocker.classList.remove('active');
  }
}

function toggleLibrary(id) {
  const item = state.current?.id === id ? state.current : state.items.find(x => x.id === id);
  if (!item) return;
  let list = saved();
  list = list.some(x => x.id === id) ? list.filter(x => x.id !== id) : [...list, item];
  writeStored('vietstream-library', list);
  updateLibraryTab(list);
  const button = document.querySelector('[data-action="library-toggle"]');
  if (button?.dataset.id === id) {
    const inLibrary = list.some(item => item.id === id);
    button.setAttribute('aria-pressed', String(inLibrary));
    show(document.getElementById('library-label'), UI.LibraryLabel, { saved: inLibrary });
  }
}

document.addEventListener('click', event => {
  const more = document.getElementById('more-dialog');
  const data = document.getElementById('data-dialog');
  if (event.target === data) {
    data.close();
    return;
  }
  if (event.target === more) {
    more.close();
    return;
  }
  const button = event.target.closest('[data-action],[data-view]');
  if (!button) return;
  const { action, view, id, type, index } = button.dataset;
  if (view) {
    event.preventDefault();
    if (more?.open) more.close();
    ({ home, new: newest, series, cinema, watched, search, library })[view]();
    return;
  }
  if (action === 'detail') detail(type, id);
  else if (action === 'more') more.showModal();
  else if (action === 'close-more') more.close();
  else if (action === 'transfer') {
    more.close();
    document.getElementById('backup-status').hidden = true;
    data.showModal();
  }
  else if (action === 'close-data') data.close();
  else if (action === 'copy-data') copyBackup();
  else if (action === 'restore-data') {
    const status = document.getElementById('backup-status');
    status.hidden = false;
    try {
      const counts = restoreBackup(document.getElementById('backup-code').value);
      status.textContent = `Đã khôi phục. Tủ phim có ${counts.movies} phim, lịch sử có ${counts.watched} mục.`;
      if (state.view === 'library') library(false);
      else if (state.view === 'watched') watched(false);
    } catch (error) {
      status.textContent = error.message;
    }
  }
  else if (action === 'voice-search') startVoiceSearch(button);
  else if (action === 'audio-pick') selectAudio(button.dataset.mode);
  else if (action === 'rail') {
    const rail = document.getElementById(id)?.querySelector('.rail');
    if (rail) rail.scrollBy({ left: Number(index) * rail.clientWidth, behavior: 'auto' });
  }
  else if (action === 'search-clear' || action === 'search-suggestion') {
    const input = document.getElementById('search-box');
    input.value = (button.dataset.query || '').slice(0, 160);
    input.oninput();
    input.focus();
  }
  else if (action === 'disclosure') {
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  }
  else if (action === 'episode-range') {
    renderEpisodes(Number(index));
    document.querySelector('.episode-ranges [aria-pressed=true]')?.focus({preventScroll:true});
  }
  else if (action === 'streams') streams(id, true, true);
  else if (action === 'play') play(Number(index));
  else if (action === 'player-retry') streams(state.episodeId, false, true);
  else if (action === 'audio-filter') {
    document.querySelectorAll('[data-action="audio-filter"]').forEach(filter => {
      filter.setAttribute('aria-pressed', String(filter === button));
    });
    document.querySelectorAll('[data-audio]').forEach(source => { source.hidden = !!button.dataset.mode && source.dataset.audio !== button.dataset.mode; });
  }
  else if (action === 'audio-retry') prepareAudioPicker(state.current);
  else if (action === 'library-toggle') toggleLibrary(id);
  else if (action === 'overlay-lock') toggleOverlayLock();
  else if (action === 'detail-back') {
    if (state.lastDetail) detail(state.lastDetail.type, state.lastDetail.id, false);
    else goBack();
  }
  else if (action === 'streams-back') {
    if (state.lastDetail) streams(state.episodeId || state.lastDetail.id, false, false, state.streams);
    else goBack();
  }
  else if (action === 'back') goBack();
  else if (action === 'home') home();
});

document.querySelector('.brand').onclick = e => {
  e.preventDefault();
  home();
};

updateLibraryTab();
const initialQuery = window.location?.search && new URLSearchParams(window.location.search).get('q');
if (initialQuery?.trim()) {
  state.searchQuery = initialQuery.trim().slice(0, 160);
  search(false);
} else home(false);
