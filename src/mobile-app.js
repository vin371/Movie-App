const { createElement } = require('react');
const UI = require('./web-ui.jsx');
const { makeShareLink, readShareLink, playbackIssue } = require('./frontend-experience');
const { render, unmountWithin } = require('./web-renderer');
const { openCapture } = require('./voice-capture');
const app = document.getElementById('app-content');
const appMode = window.VietStreamAndroid ? 'android'
  : (window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone) ? 'pwa' : 'browser';
const shellElement = document.getElementById('cpmv-shell');
const isWebSurface = appMode === 'browser' && /^\/web\/?$/.test(window.location?.pathname || '');
if (shellElement) {
  shellElement.dataset.mode = appMode;
  shellElement.dataset.surface = isWebSurface ? 'web' : 'app';
  if (!isWebSurface) shellElement.querySelector?.('.site-footer')?.remove();
}
const headerSearch = document.getElementById('site-search');
const headerSearchInput = headerSearch?.elements?.q;
let searchTimer;
let pageKey = 0;
const renderPage = (Component, props) => {
  render(app, createElement(Component, { ...props, key: ++pageKey }));
  if (Component !== UI.Loading && state.restoreScroll) {
    window.scrollTo(0, state.restoreScroll);
    state.restoreScroll = 0;
  }
};
const show = (target, Component, props) => render(target, createElement(Component, props));

const api = async (path, options) => {
  const response = await fetch(path, options);
  if (!response.ok) throw Object.assign(Error('API ' + response.status), { status: response.status });
  return response.json();
};

const issueText = {
  offline: 'Bạn đang mất kết nối mạng. Kết nối lại rồi thử tiếp.',
  connection: 'Không kết nối được dịch vụ. Hãy kiểm tra mạng rồi thử lại.',
  server: 'Máy chủ CPMV Play đang tạm gián đoạn. Hãy thử lại sau.',
  source: 'Nguồn phim này không phát được. Hãy thử lại hoặc đổi nguồn.'
};
const issueFor = error => playbackIssue(error, navigator.onLine);
const getStreams = (movie, id, alternates = false, signal) =>
  api(`/stream/${movie.type || 'movie'}/${encodeURIComponent(id)}.json?web=1${alternates ? '&alternates=1' : ''}`, signal ? { signal } : undefined);

const NEXT_SOURCE_TTL = 60_000;
let nextSources;
let manualEpisodeRequest;

function prefetchEpisodeSources(movie, id) {
  if (nextSources?.movie === movie && nextSources.id === id && nextSources.expires > Date.now()) return;
  nextSources?.controller.abort();
  const controller = new AbortController();
  const entry = { movie, id, controller, expires: Date.now() + NEXT_SOURCE_TTL };
  nextSources = entry;
  const timeout = setTimeout(() => controller.abort(), 8000);
  entry.result = getStreams(movie, id, false, controller.signal).then(result =>
    result.streams?.some(source => source.url || source.externalUrl) ? result : null
  ).catch(() => null).finally(() => clearTimeout(timeout));
}

async function episodeSources(movie, id, signal) {
  const cached = nextSources;
  if (cached?.movie === movie && cached.id === id && cached.expires > Date.now()) {
    const result = await cached.result;
    signal?.throwIfAborted();
    if (result) return result;
    if (nextSources === cached) nextSources = undefined;
  }
  return getStreams(movie, id, false, signal);
}

function activeEpisodeSwitch() {
  return manualEpisodeRequest?.movie === state.current && manualEpisodeRequest?.request === state.streamRequest
    ? manualEpisodeRequest : undefined;
}

function updateEpisodePending(id) {
  document.getElementById('player-episodes')?.querySelectorAll?.('[data-action="player-episode"]').forEach(button => {
    const pending = button.dataset.id === id;
    if (pending) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
    button.querySelector('.episode-pending').hidden = !pending;
  });
}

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
function rememberEpisode(id, position) {
  const { id: movieId, name, type, poster, background, releaseInfo, year, rating } = state.current;
  const history = readStored('vietstream-progress', {});
  const previous = history[movieId];
  const episodes = { ...previous?.episodes };
  const video = episodeVideos().find(item => item.id === id);
  const episodeTitle = video?.title || (video?.episode ? `Tập ${video.episode}` : '') || previous?.episodes?.[id]?.episodeTitle || '';
  const entry = { ...episodes[id], ...position, episodeTitle, updated: Date.now(), dismissed: false };
  delete episodes[id];
  episodes[id] = entry;
  const movie = { id: movieId, name, type, poster, background, releaseInfo, year, rating: rating ?? previous?.movie?.rating };
  const record = {
    id, movie, updated: Date.now(), episodeTitle,
    episodes: Object.fromEntries(Object.entries(episodes).slice(-200))
  };
  delete history[movieId];
  writeStored('vietstream-progress', Object.fromEntries([...Object.entries(history).slice(-199), [movieId, record]]));
}

function inProgress(entry) {
  if (!entry?.id || entry.dismissed) return [];
  const episodes = { ...entry.episodes };
  if (!episodes[entry.id]) episodes[entry.id] = { episodeTitle: entry.episodeTitle, updated: entry.updated };
  return Object.entries(episodes).filter(([, item]) => !item.dismissed && !item.completed)
    .reverse().sort((a, b) => (b[1].updated || 0) - (a[1].updated || 0))
    .map(([id, item]) => ({ ...item, id }));
}

function continueEntries() {
  return Object.values(readStored('vietstream-progress', {}))
    .filter(entry => entry.movie?.id)
    .map(entry => {
      const resumeEpisodes = inProgress(entry);
      return { ...entry, ...resumeEpisodes[0], resumeEpisodes };
    }).filter(entry => entry.resumeEpisodes.length)
    .sort((a, b) => b.updated - a.updated);
}

function historyEntries() {
  return Object.values(readStored('vietstream-progress', {}))
    .filter(entry => entry.movie?.id)
    .sort((a, b) => b.updated - a.updated)
    .map(entry => ({
      ...entry,
      resumeEpisodes: Object.entries({ [entry.id]: { episodeTitle: entry.episodeTitle }, ...entry.episodes })
        .reverse().map(([id, item]) => ({ ...item, id }))
    }));
}

function removeProgress(movieIds, episodes = []) {
  const history = readStored('vietstream-progress', {});
  movieIds.forEach(id => delete history[id]);
  for (const { movieId, episodeId } of episodes) {
    const record = history[movieId];
    if (!record) continue;
    if (record.episodes) delete record.episodes[episodeId];
    if (record.id === episodeId) {
      const remaining = Object.entries(record.episodes || {}).reverse()[0];
      if (!remaining) { delete history[movieId]; continue; }
      [record.id] = remaining;
      record.episodeTitle = remaining[1].episodeTitle;
      record.updated = remaining[1].updated || record.updated;
    }
  }
  writeStored('vietstream-progress', history);
  return { items: continueEntries(), history: historyEntries() };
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

function renderEpisodes(page, player = false, requestedSeason, jumpId) {
  const target = document.getElementById(player ? 'player-episodes' : 'episode-browser');
  if (!target || !hasEpisodePicker(state.current)) return;
  const all = episodeVideos();
  if (!all.length) return;
  const progress = watchedEpisode();
  const last = player ? state.episodeId : progress?.id;
  const bySeason = video => Number(video.season) || 1;
  const seasons = [...new Set(all.map(bySeason))];
  const season = requestedSeason ?? bySeason(all.find(video => video.id === last) || all[0]);
  const videos = all.filter(video => bySeason(video) === season);
  const selected = videos.findIndex(video => video.id === last);
  const pages = Math.ceil(videos.length / 25);
  const currentPage = Math.max(0, Math.min(pages - 1, page ?? Math.floor(Math.max(0, selected) / 25)));
  if (player) state.playerSeason = season;
  else { state.detailSeason = season; state.detailEpisodePage = currentPage; }
  const onJump = event => {
    event.preventDefault();
    const input = event.currentTarget.elements['episode-number'];
    const number = Number(input.value);
    const index = videos.findIndex((video, position) => (Number(video.episode) || position + 1) === number);
    if (index < 0) {
      input.setCustomValidity('Không có số tập này trong mùa đã chọn.');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    renderEpisodes(Math.floor(index / 25), player, season, videos[index].id);
  };
  show(target, UI.EpisodePicker, {
    videos, last, pages, page: currentPage, onJump, jumpId, player, pendingId: player ? activeEpisodeSwitch()?.id : undefined,
    onRange: event => renderEpisodes(Number(event.target.value), player, season), seasons, season, progress: progress?.episodes,
    artwork: state.current.background || state.current.poster,
    audioModes: state.audioModes, selectedAudio: state.selectedAudio, audioError: state.audioError, onAudio: selectAudio,
    onSeason: event => renderEpisodes(0, player, Number(event.target.value))
  });
  if (jumpId) {
    const row = target.querySelector('[data-jump-target="true"]');
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'center', inline: 'nearest' });
    return;
  }
  const episodeList = target.querySelector('.episode-list');
  const activeEpisode = episodeList?.querySelector('[aria-current="true"]');
  if (activeEpisode && episodeList.scrollHeight > episodeList.clientHeight) {
    episodeList.scrollTop = activeEpisode.offsetTop;
  }
}

function episodeVideos() {
  const movie = state.current;
  if (movie?.type !== 'series') return [];
  const videos = new Map();
  for (const video of [...(movie.videos || []), ...(movie.audioVersions || []).flatMap(version => version.videos || [])]) {
    if (!video?.id) continue;
    const existing = videos.get(video.id);
    if (!existing) videos.set(video.id, video);
    else if (!existing.thumbnail && video.thumbnail) videos.set(video.id, { ...existing, thumbnail: video.thumbnail });
  }
  return [...videos.values()].sort((a, b) => ((Number(a.season) || 1) - (Number(b.season) || 1)) ||
    ((Number(a.episode) || 0) - (Number(b.episode) || 0)));
}

async function prepareAudioPicker(movie, knownModes) {
  const showEpisodes = hasEpisodePicker(movie);
  const target = showEpisodes ? null : document.getElementById('audio-picker');
  if (target) show(target, UI.Loading, { message: 'Đang tải chế độ xem…' });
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
    state.selectedAudio = modes.includes(previous?.audio) ? previous.audio : modes.length === 1 ? modes[0] : '';
    state.audioError = false;
    if (showEpisodes) renderEpisodes(state.detailEpisodePage, false, state.detailSeason);
    else show(target, UI.AudioPicker, { modes, selected: state.selectedAudio, showEpisodes });
  } catch {
    if (state.current !== movie || state.view !== 'detail') return;
    state.audioError = true;
    if (showEpisodes) renderEpisodes(state.detailEpisodePage, false, state.detailSeason);
    else show(target, UI.AudioError);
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
    renderEpisodes(state.detailEpisodePage, false, state.detailSeason);
  } else {
    streams(playbackId(movie), true, true);
  }
}

const saved = () => { try { return JSON.parse(localStorage.getItem('vietstream-library') || '[]'); } catch { return []; } };
function updateLibraryTab(items = saved()) {
  UI.publishLibrary(items);
  document.querySelectorAll('[data-library-count]').forEach(count => {
    count.hidden = !items.length;
    count.textContent = items.length > 99 ? '99+' : items.length ? String(items.length) : '';
    count.closest('button').setAttribute('aria-label', items.length ? `Tủ phim, ${items.length} phim đã lưu` : 'Tủ phim');
  });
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
  state.stopVoice?.();
  if (push) state.restoreScroll = 0;
  if (view !== 'search') {
    clearTimeout(searchTimer);
    state.searchRequest?.abort();
  }
  if (state.view === 'player') {
    manualEpisodeRequest?.controller.abort();
    manualEpisodeRequest = undefined;
    state.saveProgress?.();
    state.stopSource?.();
    state.stopSource = null;
    state.playbackCleanup?.();
    state.playbackCleanup = null;
    state.isLocked = false;
    window.VietStreamAndroid?.lockOrientation?.(false);
    clearTimeout(state.lockTimer);
  }
  if (push && state.view && state.view !== view) {
    state.history.push(viewSnapshot());
    if (navigationId) {
      browserViews.splice(browserIndex, Infinity, viewSnapshot());
      browserIndex++;
      window.history.pushState({ navigationId, index: browserIndex }, '');
    }
  }
  state.view = view;
  const shell = document.getElementById('cpmv-shell');
  if (shell) shell.dataset.screen = view;
  const request = state.viewRequest = (state.viewRequest || 0) + 1;
  const tabs = [...document.querySelectorAll('nav [data-view]')];
  if (view === 'cinema-online') state.activeTab = 'cinema';
  else if (tabs.some(button => button.dataset.view === view)) state.activeTab = view;
  tabs.forEach(button => {
    const active = button.dataset.view === state.activeTab;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', view === state.activeTab ? 'page' : 'location');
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

const navigationId = window.history?.pushState ? Date.now() : null;
const browserViews = [];
let browserIndex = 0;

function viewSnapshot() {
  return {
    view: state.view,
    lastDetail: state.lastDetail,
    episode: state.episodeId,
    scroll: window.scrollY || 0,
    searchQuery: state.searchQuery,
    searchResults: state.searchResults,
    searchResultQuery: state.searchResultQuery,
    searchSuggestion: state.searchSuggestion
  };
}

function restoreView(previous = { view: 'home' }) {
  state.restoreScroll = previous.scroll || 0;
  if (previous.view === 'search') {
    state.searchQuery = previous.searchQuery ?? '';
    state.searchResults = previous.searchResults || [];
    state.searchResultQuery = previous.searchResultQuery;
    state.searchSuggestion = previous.searchSuggestion;
  }
  if (previous.lastDetail && ['detail', 'streams', 'player'].includes(previous.view)) {
    const { type, id } = previous.lastDetail;
    detail(type, id, false, previous.view === 'detail' ? null : previous.episode);
  } else {
    (views[previous.view] || home)(false);
  }
}

if (navigationId) {
  window.history.replaceState({ navigationId, index: 0 }, '');
  window.addEventListener('popstate', event => {
    const next = event.state;
    if (next?.navigationId !== navigationId) return;
    browserViews[browserIndex] = viewSnapshot();
    const previous = browserViews[next.index];
    if (!previous) return;
    browserIndex = next.index;
    state.history = browserViews.slice(0, browserIndex);
    restoreView(previous);
  });
}

function goBack() {
  const dialog = document.querySelector('dialog[open]:last-of-type') || document.querySelector('dialog[open]');
  if (dialog?.open) {
    dialog.close();
    return;
  }
  if (navigationId && browserIndex > 0) {
    window.history.back();
    return;
  }
  restoreView(state.history.pop());
}

window.handleAndroidBack = function() {
  if (state.view === 'home' && state.history.length === 0) return false;
  goBack();
  return true;
};

const catalog = async (type, id, skip = 0, signal) => {
  const result = await api(`/catalog/${type}/${id}.json?skip=${skip}`, { signal });
  if (!Array.isArray(result.metas)) throw Error('Danh mục không khả dụng');
  return result.metas;
};

function catalogFeed(type, id, items) {
  return {
    page: { items: items || [], offset: items ? 20 : 0, more: !items || items.length > 0 },
    load: (offset, signal) => catalog(type, id, offset, signal)
  };
}

async function home(push = true) {
  const request = setView('home', push);
  status('Đang tải phim…');
  const configs = {
    latest: ['movie', 'kkphim-phim-le'],
    movies: ['movie', 'phim4k-phim-le'],
    shows: ['series', 'kkphim-phim-bo'],
    cinema: ['movie', 'kkphim-chieu-rap']
  };
  // Start cinema in parallel, but do not delay the existing home if TMDB is slow.
  const nowPlaying = loadCinemaWeek({ week: 0, page: 1, timeline: true }).then(result => result.items.length || result.future || result.past
    ? { ...cinemaFeed(result.items), timeline: result }
    : loadCinema().then(cinemaFeed)).catch(() => loadCinema().then(cinemaFeed).catch(() => cinemaFeed([])));
  const results = await Promise.all(Object.entries(configs).map(async ([key, [type, id]]) =>
    [key, catalogFeed(type, id, await catalog(type, id).catch(() => []))]));
  if (request !== state.viewRequest) return;
  const feeds = Object.fromEntries(results);
  state.items = results.flatMap(([, feed]) => feed.page.items);
  if (!state.items.length) {
    const current = await nowPlaying;
    if (request !== state.viewRequest) return;
    if (!current.page.items.length) {
      renderPage(UI.PageError, { message: 'Hiện chưa tải được danh sách phim.' });
      return;
    }
    feeds.nowPlaying = current;
  }
  renderPage(UI.Home, {
    featured: [...new Map(state.items.filter(item => item.background).map(item => [item.id, item])).values()].slice(0, 5),
    movie: state.items.find(item => item.background) || state.items[0] || feeds.nowPlaying?.page.items[0],
    feeds, nowPlaying, loadTimeline: (cursor, signal) => loadCinemaWeek({ ...cursor, timeline: true }, signal)
  });
}

async function openCatalog(view, title, provider, push) {
  const request = setView(view, push);
  status('Đang tải phim…');
  try {
    const items = await catalog('movie', provider);
    if (request !== state.viewRequest) return;
    state.items = items;
    renderPage(UI.PagedCatalog, { title, source: catalogFeed('movie', provider, items), empty: 'Chưa có phim trong danh mục này.' });
  } catch (e) {
    if (request === state.viewRequest) error(e);
  }
}

const movies = (push = true) => openCatalog('movies', 'Phim lẻ', 'kkphim-phim-le', push);
const newest = (push = true) => openCatalog('new', 'Phim mới', 'kkphim-phim-le', push);
const cinemaFeed = items => ({ page: { items, offset: items.length, more: false } });
async function loadCinema() {
  const result = await api('/api/cinema');
  return Array.isArray(result.items) ? result.items : [];
}
function loadCinemaWeek({ week, page, timeline = false }, signal) {
  const endpoint = timeline ? 'timeline' : 'weeks';
  return api('/api/cinema/' + endpoint + '?' + new URLSearchParams({ week, page }), { signal });
}
async function cinema(push = true) {
  const request = setView('cinema', push);
  const options = { loadWeek: loadCinemaWeek, showCredits: !isWebSurface };
  status('Đang tải phim chiếu rạp…');
  try {
    const current = await loadCinema().catch(() => []);
    const items = current.length ? current : await catalog('movie', 'kkphim-chieu-rap');
    if (request !== state.viewRequest) return;
    state.items = items;
    renderPage(UI.CinemaCatalog, { ...options, source: current.length ? cinemaFeed(items) : catalogFeed('movie', 'kkphim-chieu-rap', items) });
  } catch {
    if (request !== state.viewRequest) return;
    renderPage(UI.CinemaCatalog, { ...options, source: cinemaFeed([]) });
  }
}
const followed = () => readStored('vietstream-following', []);
let seriesFilters = {};
const seriesFeeds = new Map();
const seriesOptions = new Map();

async function series(push = true) {
  const request = setView('series', push);
  if (!state.seriesFirstPage) {
    status('Đang tải phim bộ…');
    try {
      const items = await catalog('series', 'kkphim-phim-bo');
      if (request !== state.viewRequest) return;
      state.seriesFirstPage = items;
      items.forEach(item => seriesOptions.set(item.id, item));
    } catch (e) {
      if (request === state.viewRequest) error(e);
      return;
    }
  }
  state.items = [...seriesOptions.values(), ...followed()];
  renderPage(UI.SeriesPage, {
    filters: seriesFilters,
    updateFilters: filters => { seriesFilters = filters; seriesFeeds.clear(); },
    following: followed().map(item => ({ ...item, ...seriesOptions.get(item.id) })),
    options: seriesOptions,
    sourceFor(query) {
      if (!seriesFeeds.has(query)) {
        const feed = catalogFeed('series', 'kkphim-phim-bo', state.seriesFirstPage);
        if (seriesFeeds.size >= 8) seriesFeeds.delete(seriesFeeds.keys().next().value);
        seriesFeeds.set(query, feed);
      }
      return seriesFeeds.get(query);
    }
  });
}

async function library(push = true) {
  const request = setView('library', push);
  const items = saved();
  const tracked = followed();
  state.items = [...items, ...tracked];
  renderPage(UI.LibraryPage, { items, following: tracked, removeSaved });
  if (!tracked.length) return;
  const fresh = await Promise.all(tracked.slice(-12).map(async movie => {
    try {
      return (await api(`/meta/series/${encodeURIComponent(movie.id)}.json?web=1`)).meta;
    } catch { return null; }
  }));
  if (request !== state.viewRequest) return;
  const latest = new Map(fresh.filter(Boolean).map(item => [item.id, item]));
  const updated = followed().map(item => {
    const meta = latest.get(item.id);
    return meta ? { ...item, latestEpisode: meta.latestEpisode || item.latestEpisode } : item;
  });
  writeStored('vietstream-following', updated);
  state.items = [...saved(), ...updated];
  show(app, UI.LibraryPage, { items: saved(), following: updated, removeSaved, key: pageKey });
}

function resume(push = true) {
  setView('resume', push);
  renderPage(UI.ContinueShelf, { entries: continueEntries(), page: true, removeProgress });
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
  const records = readStored('vietstream-progress', {});
  for (const movie of state.items) {
    if (records[movie.id] && !records[movie.id].movie) records[movie.id].movie = movie;
  }
  writeStored('vietstream-progress', records);
  renderPage(UI.ContinueShelf, { entries: historyEntries(), page: true, history: true, removeProgress });
}

function visibleSearchInput() {
  return headerSearchInput?.getClientRects?.().length
    ? headerSearchInput : document.getElementById('search-box');
}

function changeSearch(value, { immediate = false, fromVoice = false } = {}) {
  const input = document.getElementById('search-box');
  if (!input) return;
  state.stopVoice?.();
  state.searchRequest?.abort();
  document.getElementById('voice-status').hidden = true;
  if (input.value !== value) input.value = value;
  if (headerSearchInput && headerSearchInput.value !== value) headerSearchInput.value = value;
  state.searchQuery = value;
  state.voiceQuery = fromVoice ? value.trim() : '';
  writeStored('vietstream-search', value);
  clearTimeout(searchTimer);
  if (immediate) runSearch(value.trim());
  else searchTimer = setTimeout(() => {
    if (input.isConnected && state.view === 'search') runSearch(value.trim());
  }, 350);
}

function search(push = true) {
  clearTimeout(searchTimer);
  setView('search', push);
  const prevQuery = state.searchQuery || '';
  if (headerSearchInput && headerSearchInput.value !== prevQuery) headerSearchInput.value = prevQuery;
  renderPage(UI.SearchPage, { query: prevQuery });
  const input = document.getElementById('search-box');
  const output = document.getElementById('search-results');

  if (state.searchResults.length && state.searchResultQuery === prevQuery.trim()) {
    show(output, UI.SearchResults, { items: state.searchResults, suggestion: state.searchSuggestion });
  }
  else if (prevQuery) runSearch(prevQuery);

  input.oninput = event => {
    if (!event?.isComposing) changeSearch(input.value);
  };
}

function startVoiceSearch(button) {
  if (state.view !== 'search' && headerSearch?.contains(button)) {
    state.searchQuery = headerSearchInput.value;
    search();
  }
  if (state.voiceCapture) return state.voiceCapture.submit?.();
  if (state.stopVoice) {
    state.stopVoice();
    return;
  }
  if (canCaptureVoice()) return recordVoiceSearch(button);
  startLegacyVoiceSearch(button);
}

function canCaptureVoice() {
  return typeof AudioContext !== 'undefined' && typeof AudioWorkletNode !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia && (!window.VietStreamAndroid || window.VietStreamAndroid.supportsVoiceCapture?.());
}

async function recordVoiceSearch(button) {
  const input = document.getElementById('search-box');
  const panel = document.getElementById('voice-session');
  const meter = document.getElementById('voice-level');
  const elapsed = document.getElementById('voice-elapsed');
  const cancel = document.getElementById('voice-cancel');
  const notice = document.getElementById('voice-status');
  const controls = [...new Set([button, ...document.querySelectorAll('[data-action="voice-search"]')])];
  const request = new AbortController();
  const session = {};
  state.voiceCapture = session;
  state.stopVoice = () => reset('');
  notice.hidden = true;
  panel.hidden = false;
  meter.value = 0;
  elapsed.textContent = '0:00';

  function setPhase(phase, text, label) {
    panel.dataset.phase = phase;
    document.getElementById('voice-session-status').textContent = text;
    for (const control of controls) {
      control.dataset.voiceState = phase;
      control.disabled = phase !== 'recording';
      control.setAttribute('aria-pressed', String(phase === 'recording'));
      control.setAttribute('aria-label', label);
      show(control.querySelector('[data-voice-icon]'), UI.Icon, { name: phase === 'recording' ? 'stop' : 'mic' });
    }
  }

  function reset(feedback) {
    if (state.voiceCapture !== session) return;
    request.abort();
    cancel.onclick = null;
    state.voiceCapture = null;
    state.stopVoice = null;
    panel.hidden = true;
    notice.hidden = !feedback;
    notice.textContent = feedback;
    for (const control of controls) {
      delete control.dataset.voiceState;
      control.disabled = false;
      control.setAttribute('aria-pressed', 'false');
      control.setAttribute('aria-label', 'Tìm phim bằng giọng nói');
      show(control.querySelector('[data-voice-icon]'), UI.Icon, { name: 'mic' });
    }
  }

  cancel.onclick = () => {
    reset('');
    button.focus({ preventScroll: true });
  };
  setPhase('opening', 'Đang mở mic…', 'Đang mở mic');
  try {
    const config = await api('/api/voice/status', { signal: request.signal });
    if (request.signal.aborted) return;
    if (!config.available) {
      reset('');
      startLegacyVoiceSearch(button);
      return;
    }
    let audioAtLimit;
    const capture = await openCapture(request.signal, (level, seconds) => {
      meter.value = level;
      elapsed.textContent = '0:' + String(Math.floor(seconds)).padStart(2, '0');
    }, () => {
      audioAtLimit = capture.finish();
      meter.value = 0;
      setPhase('recording', 'Đã thu 12 giây. Bấm mic để tìm.', 'Tìm phim từ đoạn đã thu');
    });
    if (request.signal.aborted) return;
    session.submit = async () => {
      session.submit = null;
      const audio = audioAtLimit || capture.finish();
      if (!audio) {
        reset('Đoạn thu quá ngắn. Hãy nói trọn tên phim rồi bấm lại.');
        return;
      }
      setPhase('processing', 'Đang nhận dạng tên phim…', 'Đang nhận dạng');
      try {
        const result = await api('/api/voice/transcribe', {
          method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: audio, signal: request.signal
        });
        if (request.signal.aborted) return;
        const query = result.text?.trim().slice(0, 160);
        if (!query) {
          reset('Chưa nghe rõ tên phim. Hãy thử lại hoặc nhập tên phim.');
          return;
        }
        reset('');
        if (!input.isConnected) return;
        changeSearch(query, { immediate: true, fromVoice: true });
        notice.textContent = 'Đã nghe “' + query + '”. Bạn có thể sửa tên phim nếu cần.';
        notice.hidden = false;
      } catch (error) {
        if (request.signal.aborted) return;
        reset(error.status === 429 ? 'Mic đang xử lý một lượt tìm khác. Hãy thử lại sau ít giây.'
          : 'Chưa nhận dạng được tên phim. Hãy thử lại hoặc nhập tên phim.');
      }
    };
    setPhase('recording', 'Đang nghe. Bấm mic lần nữa để tìm.', 'Dừng và tìm phim');
    button.focus({ preventScroll: true });
  } catch (error) {
    if (request.signal.aborted) return;
    reset(error.name === 'NotAllowedError' ? 'Hãy cho phép dùng mic rồi thử lại.'
      : 'Mic chưa sẵn sàng. Bạn vẫn có thể nhập tên phim.');
  }
}

function startLegacyVoiceSearch(button) {
  const input = document.getElementById('search-box');
  const status = document.getElementById('voice-status');
  const voiceIcon = button.querySelector('[data-voice-icon]');
  if (!input || !status || !voiceIcon) return;
  const bridge = window.CPMVVoice;
  const Speech = !window.VietStreamAndroid && (window.SpeechRecognition || window.webkitSpeechRecognition);
  function message(text) {
    status.textContent = text;
    status.hidden = !text;
  }
  if (!bridge && !Speech) {
    message('Bạn có thể đọc tên phim bằng mic trên bàn phím hoặc mở CPMV Play bằng Chrome.');
    visibleSearchInput()?.focus({ preventScroll: true });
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
    show(voiceIcon, UI.Icon, { name: 'mic' });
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
  show(voiceIcon, UI.Icon, { name: 'stop' });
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
    const result = await api(`/api/search?q=${encodeURIComponent(query)}`, { signal: request.signal });
    if (!isCurrent()) return;
    const { items } = result;
    let { suggestion } = result;
    if (!suggestion && state.voiceQuery === query && items.length) {
      const comparable = title => String(title || '').normalize('NFC').toLocaleLowerCase('vi')
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
      const first = items[0];
      if (![first.name, first.originalName].some(title => comparable(title) === comparable(query))) {
        suggestion = first.name;
      }
    }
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

async function detail(type, id, push = true, resumeId = null, fromShare = false) {
  if (/^tmdb_\d+$/.test(id)) {
    const request = setView('detail', push);
    status('Đang tải thông tin phim chiếu rạp…');
    try {
      const movie = await api('/api/cinema/' + id.slice(5));
      if (request !== state.viewRequest) return;
      state.current = movie;
      state.lastDetail = { type: 'movie', id };
      renderPage(UI.CinemaDetail, { movie });
    } catch {
      if (request === state.viewRequest) renderPage(UI.PageError, { message: 'Chưa tải được thông tin phim chiếu rạp.' });
    }
    return;
  }
  const request = resumeId && !fromShare && state.view !== 'detail' && !push ? ++state.viewRequest : setView('detail', push);
  status('Đang tải chi tiết phim...');
  try {
    const { meta: m } = await api(`/meta/${type}/${encodeURIComponent(id)}.json?web=1`);
    if (request !== state.viewRequest) return;
    m.type ||= type;
    state.current = m;
    state.audioModes = [];
    state.selectedAudio = '';
    state.audioError = false;
    state.detailSeason = undefined;
    state.detailEpisodePage = undefined;
    state.lastDetail = { type: m.type, id };
    const showEpisodes = hasEpisodePicker(m);
    const progress = watchedEpisode();
    const resumable = inProgress(progress)[0];
    const last = episodeVideos().find(video => video.id === resumable?.id);
    const resumeTitle = resumable
      ? (last ? `Xem tiếp ${last.title || `tập ${last.episode}`}` : 'Xem tiếp') : '';
    const shareWarning = fromShare && resumeId && !episodeVideos().some(video => video.id === resumeId);
    if (resumeId && !shareWarning) {
      await streams(resumeId === true ? resumable?.id || playbackId(m) : resumeId, fromShare || (push && state.view !== 'detail'), true);
      return;
    }
    renderPage(UI.MovieDetail, { movie: m, showEpisodes, resumeTitle, shareWarning, following: followed().some(item => item.id === m.id) });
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
  if (!m || !id) return;
  setView('streams', push);
  state.episodeId = id;
  status('Đang tìm nguồn phát…');
  try {
    const hasRoute = () => state.view === 'streams' && state.current === m && state.episodeId === id && request === state.streamRequest;
    const available = knownSources || (await getStreams(m, id)).streams;
    if (!hasRoute()) return;
    let usable = (available || []).filter(source => source.url || source.externalUrl);
    let list = state.selectedAudio ? usable.filter(source => audioMode(source) === state.selectedAudio) : usable;
    if (!list.length && m.type === 'movie' && !knownSources) {
      const result = await getStreams(m, id, true);
      if (!hasRoute()) return;
      usable = (result.streams || []).filter(source => source.url || source.externalUrl);
      list = state.selectedAudio ? usable.filter(source => audioMode(source) === state.selectedAudio) : usable;
    }
    const needsChoice = !list.length && usable.length > 0;
    if (needsChoice) list = usable;
    state.streams = list;
    state.availableStreams = usable;
    const preference = readStored(`vietstream-audio:${m.id}`, null);
    const modes = [...new Set(state.streams.map(audioMode))];
    const preferred = preferredStream(list, state.selectedAudio ? { ...preference, audio: state.selectedAudio } : preference)
      || (modes.length === 1 ? preferredStream(list, { audio: modes[0] }) : null);
    if (autoPlay && preferred && !needsChoice) {
      play(list.indexOf(preferred), false);
      return;
    }
    renderPage(UI.SourcesPage, { name: m.name, modes, selected: needsChoice ? '' : state.selectedAudio, retryId: id, trailerId: m.trailerId,
      sources: list.map(source => ({ name: source.name, title: source.title, audio: audioMode(source) })) });
  } catch (e) {
    if (state.view !== 'streams' || request !== state.streamRequest) return;
    renderPage(UI.SourcesPage, { failed: issueText[issueFor(e)], retryId: id, trailerId: m.trailerId });
  }
}

function play(index) {
  const source = state.streams[index];
  if (!source) return;
  setView('player', false);
  const series = hasEpisodePicker(state.current);
  renderPage(UI.PlayerPage, { title: state.current?.name, source: source.name || source.title, series, trailerId: state.current?.trailerId });
  const wrap = document.getElementById('player-wrap');
  const showControlsTemporarily = () => {
    wrap.classList.add('show-lock');
    clearTimeout(state.lockTimer);
    state.lockTimer = setTimeout(() => wrap.classList.remove('show-lock'), 3500);
  };
  wrap.addEventListener('click', showControlsTemporarily);
  wrap.addEventListener('touchstart', showControlsTemporarily, { passive: true });
  const choices = [...new Set([...(state.availableStreams || []), ...state.streams])];
  startPlayerSource(state.episodeId, choices, source);
}

function refreshPlayerEpisodes() {
  if (!hasEpisodePicker(state.current)) return;
  const videos = episodeVideos();
  const index = videos.findIndex(video => video.id === state.episodeId);
  const episode = videos[index];
  const label = document.getElementById('player-episode-title');
  label.textContent = episode
    ? [new Set(videos.map(item => Number(item.season) || 1)).size > 1 && `Mùa ${episode.season || 1}`, episode.title || (episode.episode && `Tập ${episode.episode}`)].filter(Boolean).join(' · ')
    : '';
  document.getElementById('previous-episode').disabled = index < 1;
  document.getElementById('following-episode').disabled = index < 0 || index >= videos.length - 1;
  renderEpisodes(undefined, true);
}

function startPlayerSource(id, sources, source) {
  const wrap = document.getElementById('player-wrap');
  const status = document.getElementById('player-status');
  manualEpisodeRequest?.controller.abort();
  manualEpisodeRequest = undefined;
  const oldVideo = wrap.querySelector('video');
  const oldFrame = wrap.querySelector('iframe');
  state.saveProgress?.();
  state.stopSource?.();
  state.stopSource = null;
  state.playbackCleanup?.();
  state.playbackCleanup = null;
  const nextPanel = wrap.querySelector('.next-episode');
  if (nextPanel) {
    unmountWithin(nextPanel);
    nextPanel.remove();
  }
  oldFrame?.remove();

  state.episodeId = id;
  state.retryEpisode = null;
  state.streams = sources;
  state.activeSource = source;
  state.selectedAudio = audioMode(source);
  refreshPlayerEpisodes();
  status.hidden = true;
  const trailer = document.getElementById('player-trailer');
  if (trailer) trailer.hidden = true;
  document.getElementById('player-source').textContent = source.name || source.title || 'Nguồn phát';
  for (const control of ['player-start', 'player-retry', 'player-external']) document.getElementById(control).hidden = true;

  if (source.externalUrl) {
    oldVideo?.remove();
    rememberSource(source);
    rememberEpisode(id);
    const frame = document.createElement('iframe');
    frame.title = 'Trình phát phim';
    frame.allow = 'autoplay; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    frame.src = source.externalUrl;
    wrap.append(frame);
    const link = document.getElementById('player-external');
    link.href = source.externalUrl;
    link.hidden = false;
    status.textContent = 'Nếu video không hiện trong app, hãy mở nguồn trong trình duyệt.';
    status.hidden = false;
    return;
  }

  const video = oldVideo || document.createElement('video');
  if (!oldVideo) {
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    wrap.append(video);
  }
  setupNextEpisode(video, wrap);
  loadVideoSource(video, source, status);
}

function showPlayerSources(id, sources, message) {
  const dialog = document.getElementById('source-dialog');
  state.sourceChoices = { id, sources };
  const selected = id === state.episodeId ? sources.indexOf(state.activeSource) : -1;
  show(document.getElementById('player-source-options'), UI.PlayerSources, {
    sources: sources.map(source => ({ name: source.name, audio: audioMode(source) })), selected, message
  });
  if (!dialog.open) dialog.showModal();
}

async function switchPlayerEpisode(id) {
  if (!id || id === state.episodeId || activeEpisodeSwitch()?.id === id) return;
  manualEpisodeRequest?.controller.abort();
  const movie = state.current;
  const controller = new AbortController();
  const request = state.streamRequest = (state.streamRequest || 0) + 1;
  const status = document.getElementById('player-status');
  const current = () => state.view === 'player' && state.current === movie && request === state.streamRequest;
  const pending = { movie, id, request, controller };
  manualEpisodeRequest = pending;
  updateEpisodePending(id);
  status.hidden = false;
  status.textContent = 'Đang mở tập đã chọn…';
  state.retryEpisode = null;
  document.getElementById('player-retry').hidden = true;
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const result = await episodeSources(movie, id, controller.signal);
    if (!current()) return;
    const sources = (result.streams || []).filter(source => source.url || source.externalUrl);
    const preference = state.activeSource
      ? { audio: audioMode(state.activeSource), name: state.activeSource.name }
      : state.audioPreference;
    const source = preferredStream(sources, preference);
    if (source) {
      manualEpisodeRequest = undefined;
      startPlayerSource(id, sources, source);
      return;
    }
    if (!sources.length) {
      state.retryEpisode = id;
      status.textContent = 'Tập này chưa có nguồn phát.';
      document.getElementById('player-retry').hidden = false;
      return;
    }
    status.hidden = true;
    showPlayerSources(id, sources, 'Tập này cần chọn phiên bản khác.');
  } catch (error) {
    if (!current()) return;
    state.retryEpisode = id;
    status.textContent = controller.signal.aborted ? 'Nguồn tập này phản hồi chậm. Hãy thử lại.' : issueText[issueFor(error)];
    document.getElementById('player-retry').hidden = false;
  } finally {
    clearTimeout(timeout);
    if (manualEpisodeRequest === pending) {
      manualEpisodeRequest = undefined;
      updateEpisodePending();
    }
  }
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
  const movieIsSeries = state.current?.type === 'series';
  const episodeId = state.episodeId || state.current?.id;
  const episodeProgress = () => watchedEpisode()?.episodes?.[episodeId];
  const sourceLabel = document.getElementById('player-source');
  const startButton = document.getElementById('player-start');
  const retryButton = document.getElementById('player-retry');
  const externalLink = document.getElementById('player-external');
  const findEmbed = sources => sources.find(source => audioMode(source) === mode && (source.externalUrl || source.fallbackUrl));
  let embed = findEmbed(state.streams);
  let lookedForAlternates = false;
  let backupError;
  let index = 0;
  let stopAttempt;
  let stopped = false;
  const isCurrentPlayer = () => !stopped && video.isConnected && state.view === 'player';

  function notice(message) {
    if (activeEpisodeSwitch()) return;
    statusEl.textContent = message;
    statusEl.hidden = !message;
  }

  state.stopSource = () => {
    stopped = true;
    stopAttempt?.();
    state.saveProgress = null;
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
      } catch (error) { backupError = error; }
    }
    if (!isCurrentPlayer()) return;
    const trailer = document.getElementById('player-trailer');
    notice(trailer ? 'Chưa phát được phim' : issueText[issueFor(backupError)]);
    if (trailer) trailer.hidden = false;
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
    let lastSaved = 0;
    const resume = episodeProgress();
    function restoreProgress() {
      if (!resume?.completed && resume?.position > 0 && resume.position < video.duration - 2) {
        video.currentTime = resume.position;
      }
    }
    function saveProgress(force = true) {
      if (!recorded || !Number.isFinite(video.duration) || video.duration <= 0 || !Number.isFinite(video.currentTime)) return;
      if (!force && Date.now() - lastSaved < 5000) return;
      const previous = episodeProgress();
      if (video.currentTime === 0 && previous?.position > 0) return;
      lastSaved = Date.now();
      const progress = {
        position: video.currentTime, duration: video.duration, completed: Boolean(video.ended)
      };
      rememberEpisode(episodeId, progress);
      const row = document.getElementById('player-episodes')?.querySelector('.episode-chip[aria-current="true"]');
      if (row?.dataset.id !== episodeId) return;
      const label = row.querySelector('.episode-watch-label');
      const bar = row.querySelector('.episode-watch-bar');
      if (label) {
        label.textContent = UI.episodeWatchLabel(label.dataset.runtime, progress);
        label.hidden = !label.textContent;
      }
      if (bar) {
        bar.max = progress.duration;
        bar.value = progress.completed ? progress.duration : progress.position;
        bar.hidden = !bar.value;
      }
    }
    const tick = () => saveProgress(false);
    const flush = () => saveProgress();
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
      flush();
      stopAttempt();
      tryNext();
    }

    function watchForTimeout() {
      const hasFallback = index + 1 < sources.length;
      const maxWait = source.viaCdn ? 5500 : movieIsSeries && hasFallback && !recorded ? 8000 : 18000;
      timeout ||= setTimeout(fail, maxWait);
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
        state.activeSource = source;
        rememberSource(source);
        rememberEpisode(episodeId);
      }
    }

    function mediaError() {
      if (video.error) fail();
    }

    function waiting() {
      if (!video.paused) watchForTimeout();
    }

    function paused() {
      if (recorded) clearWatchdog();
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
      video.removeEventListener('pause', paused);
      video.removeEventListener('loadedmetadata', restoreProgress);
      video.removeEventListener('timeupdate', tick);
      video.removeEventListener('seeked', flush);
      video.removeEventListener('pause', flush);
      video.removeEventListener('ended', flush);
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
    video.addEventListener('pause', paused);
    video.addEventListener('loadedmetadata', restoreProgress, { once: true });
    video.addEventListener('timeupdate', tick);
    video.addEventListener('seeked', flush);
    video.addEventListener('pause', flush);
    video.addEventListener('ended', flush);
    state.saveProgress = flush;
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
    const result = await episodeSources(movie, next.id);
    if (state.view !== 'player' || state.current !== movie || state.episodeId !== previous || !video.isConnected || state.streamRequest !== request) return;
    const list = (result.streams || []).filter(source => source.url && !source.externalUrl);
    const preference = state.audioPreference || readStored(`vietstream-audio:${movie.id}`, null);
    const source = preferredStream(list, preference) || (!preference ? list.find(item => item.name === state.preferredSource) || list[0] : null);
    if (!source && preference) throw Error(`Tập tiếp theo chưa có bản ${preference.audio}. Hãy chọn nguồn khác để tiếp tục.`);
    if (!source) throw Error('Chưa có nguồn phát trực tiếp. Bạn có thể thử lại hoặc chọn nguồn khác.');
    // Keep the same video element and fullscreen container across episodes.
    // Rebuilding either would close Android WebView's native fullscreen player.
    state.saveProgress?.();
    state.stopSource?.();
    state.stopSource = null;
    state.playbackCleanup?.();
    state.playbackCleanup = null;
    unmountWithin(panel);
    panel.remove();
    state.episodeId = next.id;
    state.streams = result.streams || [];
    refreshPlayerEpisodes();
    setupNextEpisode(video, wrap);
    const statusEl = document.getElementById('player-status');
    statusEl.hidden = true;
    loadVideoSource(video, source, statusEl);
  } catch {
    if (state.view !== 'player' || state.streamRequest !== request || !video.isConnected) return;
    countdown.textContent = 'Chưa phát được tập tiếp theo. Hãy thử lại hoặc chọn tập.';
    retry();
  }
}

function setupNextEpisode(video, wrap) {
  if (!hasEpisodePicker(state.current)) return;
  const videos = episodeVideos();
  const index = videos.findIndex(v => v.id === state.episodeId);
  const next = index >= 0 ? videos[index + 1] : null;
  if (!next) return;
  const movie = state.current;
  const prefetch = () => prefetchEpisodeSources(movie, next.id);
  let nearEnd = false;
  let cancelled = false;
  let advancing = false;
  const panel = document.createElement('aside');
  panel.className = 'next-episode';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Tập tiếp theo');
  wrap.append(panel);
  show(panel, UI.NextEpisode, { title: next.title || 'Tập ' + (index + 2) });
  const advance = () => {
    const switchingManually = Boolean(activeEpisodeSwitch());
    if (advancing || switchingManually || !video.isConnected || state.view !== 'player') return;
    advancing = true;
    advanceNextEpisode(next, video, wrap, panel, () => { advancing = false; });
  };
  panel.querySelector('#next-now').onclick = advance;
  panel.querySelector('#next-cancel').onclick = () => { cancelled = true; panel.hidden = true; };
  const update = () => {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    const remaining = video.duration - video.currentTime;
    if (!nearEnd && remaining > 0 && remaining <= 35) {
      nearEnd = true;
      prefetch();
    }
    if (advancing) return;
    panel.hidden = cancelled || remaining > 10 || remaining < 0;
    if (!panel.hidden) panel.querySelector('.next-countdown').textContent = `Tự chuyển sau ${Math.max(0, Math.ceil(remaining))} giây${video.paused ? ' · Đang tạm dừng' : ''}`;
  };
  const ended = () => { if (!cancelled) advance(); };
  video.addEventListener('playing', prefetch, { once: true });
  video.addEventListener('timeupdate', update);
  video.addEventListener('pause', update);
  video.addEventListener('play', update);
  video.addEventListener('ended', ended);
  state.playbackCleanup = () => {
    if (nextSources?.movie === movie && nextSources.id === next.id) {
      nextSources.controller.abort();
      nextSources = undefined;
    }
    video.removeEventListener('playing', prefetch);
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
  const item = state.current?.id === id ? state.current : state.items.find(x => x.id === id) || seriesOptions.get(id) || saved().find(x => x.id === id);
  if (!item) return;
  let list = saved();
  list = list.some(x => x.id === id) ? list.filter(x => x.id !== id) : [...list, item];
  writeStored('vietstream-library', list);
  updateLibraryTab(list);
}

function removeSaved(ids) {
  const previous = saved();
  const removed = previous.filter(item => ids.includes(item.id));
  const remaining = previous.filter(item => !ids.includes(item.id));
  writeStored('vietstream-library', remaining);
  updateLibraryTab(remaining);
  return { items: remaining, undo() {
    const latest = saved();
    const restored = [...latest, ...removed.filter(item => !latest.some(old => old.id === item.id))];
    writeStored('vietstream-library', restored);
    updateLibraryTab(restored);
    return restored;
  } };
}

function infoView(section, push = true) {
  if (!isWebSurface) return home(push);
  setView(section, push);
  renderPage(UI.SupportPage, { section });
}

function supportTextDialog({ title, description, text }) {
  const dialog = document.getElementById('support-dialog');
  document.getElementById('support-title').textContent = title;
  document.getElementById('support-description').textContent = description;
  document.getElementById('support-text').value = text;
  document.getElementById('support-feedback').textContent = '';
  if (!dialog.open) dialog.showModal();
}

function openReport() {
  if (state.view !== 'player') return;
  const dialog = document.getElementById('report-dialog');
  if (!dialog.open) dialog.showModal();
}

async function shareTitle() {
  const movie = state.current;
  if (!movie) return;
  const url = makeShareLink(window.location.href, movie, state.view === 'player' ? state.episodeId : null);
  if (!url) return;
  if (navigator.share) {
    try { await navigator.share({ title: movie.name, url }); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  supportTextDialog({ title: 'Chia sẻ liên kết', description: 'Sao chép liên kết để mở đúng phim hoặc tập.', text: url });
}

async function copySupport() {
  const input = document.getElementById('support-text');
  const feedback = document.getElementById('support-feedback');
  try {
    if (!navigator.clipboard?.writeText) throw Error('Clipboard unavailable');
    await navigator.clipboard.writeText(input.value);
    feedback.textContent = 'Đã sao chép.';
  } catch {
    input.focus();
    input.select();
    feedback.textContent = 'Nội dung đã được chọn. Dùng lệnh Sao chép của thiết bị.';
  }
}

const views = { home, new: newest, movies, series, cinema, 'cinema-online': cinema, watched, resume, search, library,
  about: push => infoView('about', push), help: push => infoView('help', push),
  more: push => infoView('more', push) };

document.addEventListener('click', event => {
  if (event.target.matches?.('.player-dialog')) {
    event.target.close();
    return;
  }
  const button = event.target.closest('[data-action],[data-view]');
  if (!button) return;
  const { action, view, id, type, index } = button.dataset;
  if (view && views[view]) {
    event.preventDefault();
    views[view]();
    return;
  }
  if (action === 'detail') detail(type, id);
  else if (action === 'cinema-play' && state.current?.onlineId === id) {
    state.current = { ...state.current, id };
    state.selectedAudio = '';
    streams(id, true, true);
  }
  else if (action === 'external-trailer') {
    if (/^[A-Za-z0-9_-]{11}$/.test(id) && window.VietStreamAndroid?.openTrailer) {
      event.preventDefault();
      window.VietStreamAndroid.openTrailer(id);
    }
  }
  else if (action === 'share-title') shareTitle();
  else if (action === 'report') openReport();
  else if (action === 'copy-support') copySupport();
  else if (action === 'resume') detail(type || 'movie', id, true, button.dataset.episode || true);
  else if (action === 'start-detail') {
    const progress = inProgress(watchedEpisode())[0];
    const id = progress?.id || playbackId(state.current);
    streams(id, true, true);
  }
  else if (action === 'follow-toggle') {
    const movie = state.current;
    const list = followed();
    const exists = list.some(item => item.id === id);
    writeStored('vietstream-following', exists ? list.filter(item => item.id !== id) : [...list, movie]);
    button.textContent = exists ? 'Theo dõi' : 'Đang theo dõi';
    button.setAttribute('aria-pressed', String(!exists));
  }
  else if (action === 'voice-search') startVoiceSearch(button);
  else if (action === 'audio-pick') selectAudio(button.dataset.mode);
  else if (action === 'rail') {
    const rail = document.getElementById(id)?.querySelector('.rail');
    if (rail) rail.scrollBy({ left: Number(index) * rail.clientWidth, behavior: 'auto' });
  }
  else if (action === 'search-clear' || action === 'search-suggestion') {
    const value = (button.dataset.query || '').slice(0, 160);
    if (state.view === 'search') changeSearch(value);
    else if (headerSearch?.contains(button)) headerSearchInput.value = '';
    visibleSearchInput()?.focus({ preventScroll: true });
  }
  else if (action === 'disclosure') {
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  }
  else if (action === 'streams') streams(id, true, true);
  else if (action === 'play') play(Number(index));
  else if (action === 'player-episode') {
    switchPlayerEpisode(id);
  }
  else if (action === 'player-neighbor') {
    const videos = episodeVideos();
    const current = videos.findIndex(episode => episode.id === state.episodeId);
    if (current >= 0) switchPlayerEpisode(videos[current + Number(index)]?.id);
  }
  else if (action === 'open-sources') showPlayerSources(state.episodeId, state.streams);
  else if (action === 'close-player-dialog') button.closest('dialog').close();
  else if (action === 'player-source') {
    const { id, sources } = state.sourceChoices;
    const source = sources[Number(index)];
    if (!source) return;
    state.streamRequest++;
    button.closest('dialog').close();
    startPlayerSource(id, sources, source);
  }
  else if (action === 'player-retry') {
    if (state.retryEpisode) switchPlayerEpisode(state.retryEpisode);
    else if (state.activeSource) startPlayerSource(state.episodeId, state.streams, state.activeSource);
  }
  else if (action === 'audio-filter') {
    document.querySelectorAll('[data-action="audio-filter"]').forEach(filter => {
      filter.setAttribute('aria-pressed', String(filter === button));
    });
    document.querySelectorAll('[data-audio]').forEach(source => { source.hidden = !!button.dataset.mode && source.dataset.audio !== button.dataset.mode; });
  }
  else if (action === 'audio-retry') prepareAudioPicker(state.current);
  else if (action === 'library-toggle') toggleLibrary(id);
  else if (action === 'library-remove') {
    const result = removeSaved([id]);
    const target = document.getElementById('collection-feedback');
    show(target, UI.UndoNotice, { notice: 'Đã bỏ lưu phim', undo() { result.undo(); render(target, null); } });
  }
  else if (action === 'overlay-lock') toggleOverlayLock();
  else if (action === 'detail-back' || action === 'back') goBack();
  else if (action === 'home') {
    event.preventDefault();
    home();
  }
});

if (headerSearchInput) {
  headerSearchInput.oninput = event => {
    if (state.view === 'search' && !event.isComposing) changeSearch(headerSearchInput.value);
  };
  headerSearch.onsubmit = event => {
    event.preventDefault();
    const value = headerSearchInput.value.trim();
    if (state.view === 'search') changeSearch(value, { immediate: true });
    else if (value) {
      state.searchQuery = value;
      writeStored('vietstream-search', value);
      search();
    }
    headerSearchInput.focus({ preventScroll: true });
  };
}

updateLibraryTab();
window.addEventListener?.('pagehide', () => state.saveProgress?.());
const initialQuery = window.location?.search && new URLSearchParams(window.location.search).get('q');
const initialShared = window.location?.search && readShareLink(window.location.search);
if (initialShared) detail(initialShared.type, initialShared.id, false, initialShared.episode, true);
else if (initialQuery?.trim()) {
  state.searchQuery = initialQuery.trim().slice(0, 160);
  search(false);
} else home(false);
