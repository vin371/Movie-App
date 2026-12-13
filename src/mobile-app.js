const app = document.getElementById('app-content');
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (path, options) => { const response = await fetch(path, options); if (!response.ok) throw Error(`API ${response.status}`); return response.json(); };
const getStreams = (movie, id, alternates = false) =>
  api(`/stream/${movie.type || 'movie'}/${encodeURIComponent(id)}.json?web=1${alternates ? '&alternates=1' : ''}`);

const icon = name => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"/></svg>`;
const libraryLabel = inLibrary => `${icon(inLibrary ? 'check' : 'bookmark')}${inLibrary ? 'Đã lưu' : 'Lưu vào tủ phim'}`;
const loading = message => `<div class="loading" role="status">${escapeHtml(message)}</div>`;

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
    target.innerHTML = '<p class="notice">Chọn chế độ ở trên để mở danh sách tập.</p>';
    return;
  }
  const videos = episodeVideos().filter(video => video?.id);
  if (!videos.length) {
    target.innerHTML = state.current?.type === 'series' ? '<p class="notice">Chưa có tập cho chế độ này.</p>' : '';
    return;
  }
  const last = watchedEpisode()?.id;
  const selected = videos.findIndex(v => v.id === last);
  const pages = Math.ceil(videos.length / 25);
  const currentPage = Math.max(0, Math.min(pages - 1, page ?? Math.floor(Math.max(0, selected) / 25)));
  const start = currentPage * 25;
  target.innerHTML = `
    <div class="episode-panel">
    <div class="section-head" tabindex="-1"><h2>${icon('series')} Chọn tập phim</h2><small>${videos.length} tập</small></div>
    ${selected >= 0 ? `<ui-button class="primary" data-action="streams" data-id="${escapeHtml(last)}">${icon('play')} Xem tiếp: ${escapeHtml(videos[selected].title || `Tập ${selected + 1}`)}</ui-button>` : ''}
    <div class="episode-tools">
      <form id="episode-jump"><label for="episode-number">Đến tập</label><input id="episode-number" type="number" inputmode="numeric" min="1" max="${videos.length}" placeholder="1–${videos.length}" required><ui-button class="secondary">Xem ngay</ui-button></form>
    </div>
    ${pages > 1 ? `<div class="episode-ranges" aria-label="Khoảng tập">${Array.from({length:pages},(_,i)=>`<ui-button class="secondary" data-action="episode-range" data-index="${i}" aria-pressed="${i === currentPage}">${i*25+1}–${Math.min((i+1)*25,videos.length)}</ui-button>`).join('')}</div>` : ''}
    <div class="episode-grid">${videos.slice(start, start + 25).map((v, i) => `<ui-pressable class="episode-chip ${v.id === last ? 'is-current' : ''}" data-action="streams" data-id="${escapeHtml(v.id)}" ${v.id === last ? 'aria-current="true"' : ''}><small>Tập</small><span>${escapeHtml(v.episode || String(v.title || "").match(/\d+/)?.[0] || start + i + 1)}</span>${v.id === last ? '<small>Đang xem</small>' : ''}</ui-pressable>`).join('')}</div>
    </div>`;
  const activeRange = target.querySelector('.episode-ranges [aria-pressed=true]');
  const ranges = activeRange?.parentElement;
  if (ranges) ranges.scrollLeft += activeRange.getBoundingClientRect().left - ranges.getBoundingClientRect().left - 4;
  document.getElementById('episode-jump').onsubmit = e => {
    e.preventDefault();
    const input = document.getElementById('episode-number');
    if (input.reportValidity()) {
      const number = Number(input.value);
      const episode = videos.find(v => Number(v.episode) === number) || videos[number - 1];
      if (episode) streams(episode.id, true, true);
    }
  };
}

function episodeVideos() {
  const version = state.current?.audioVersions?.find(item => audioMode({name: item.name}) === state.selectedAudio);
  return version?.videos || state.current?.videos || [];
}

async function prepareAudioPicker(movie, knownModes) {
  const target = document.getElementById('audio-picker');
  target.innerHTML = loading('Đang tải chế độ xem…');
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
    const selectedOnly = modes.length === 1 && showEpisodes && state.selectedAudio;
    let control;
    if (modes.length > 1) {
      control = `<div class="audio-menu">
        <ui-pressable class="audio-toggle" data-action="disclosure" aria-expanded="false" aria-controls="audio-options">${escapeHtml(state.selectedAudio || 'Chọn phiên bản')}${icon('down')}</ui-pressable>
        <div class="audio-options" id="audio-options" hidden>${modes.map(mode => `<ui-pressable class="row-button" data-action="audio-pick" data-mode="${escapeHtml(mode)}" aria-pressed="${mode === state.selectedAudio}">${escapeHtml(mode)}${icon(showEpisodes ? mode === state.selectedAudio ? 'check' : 'next' : 'play')}</ui-pressable>`).join('')}</div>
      </div>`;
    } else if (selectedOnly) {
      control = `<span class="audio-selected">${icon('check')}${escapeHtml(selectedOnly)}</span>`;
    } else if (modes.length === 1) {
      control = `<ui-button class="primary audio-direct" data-action="audio-pick" data-mode="${escapeHtml(modes[0])}">${icon(showEpisodes ? 'series' : 'play')}${showEpisodes ? 'Chọn' : 'Xem'} ${escapeHtml(modes[0])}</ui-button>`;
    } else {
      control = '<div><p>Chưa có phiên bản khả dụng.</p><ui-button class="secondary" data-action="audio-retry">Thử lại</ui-button></div>';
    }
    target.innerHTML = `<div class="audio-choice"><div class="audio-heading">${icon('audio')}<div><strong>Phiên bản âm thanh</strong><small>${showEpisodes ? 'Chọn phiên bản để xem danh sách tập.' : 'Chọn phiên bản để xem ngay.'}</small></div></div>${control}</div>`;
    if (showEpisodes) renderEpisodes();
  } catch {
    if (state.current !== movie || state.view !== 'detail') return;
    target.innerHTML = '<p class="notice">Không tải được chế độ xem.</p><ui-button class="secondary" data-action="audio-retry">Thử lại</ui-button>';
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
const status = message => { app.innerHTML = loading(message); };
const error = (e) => { app.innerHTML = `<div class="page"><h1 class="page-title">Không tải được nội dung</h1><p class="notice">${escapeHtml(e.message)}</p><ui-button class="primary" data-action="home">Thử lại</ui-button></div>`; };

// 1. Chống tắt màn hình khi đang phát video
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

function card(item) {
  const poster = item.poster || item.background;
  return `
    <ui-pressable class="card" data-action="detail" data-id="${escapeHtml(item.id)}" data-type="${escapeHtml(item.type || 'movie')}">
      <div class="poster-frame">
        ${poster ? `<img class="poster" src="${escapeHtml(poster)}" alt="" loading="lazy" decoding="async">` : '<div class="poster"></div>'}
        <span class="card-play">${icon('play')}</span>
      </div>
      <div class="card-body">
        <div class="card-title">${escapeHtml(item.name)}</div>
        <div class="card-info">${escapeHtml(item.releaseInfo || item.year || (item.type === 'series' ? 'Phim bộ' : 'Phim lẻ'))}</div>
      </div>
    </ui-pressable>`;
}

function movieRail(id, title, items) {
  if (!items.length) return '';
  return `<section id="${id}" aria-label="${title}">
    <div class="section-head"><h2>${title}</h2>
      ${items.length > 6 ? `<div class="section-controls">
        <ui-pressable class="icon-button" data-action="rail" data-id="${id}" data-index="-1" aria-label="Phim trước">${icon('prev')}</ui-pressable>
        <ui-pressable class="icon-button" data-action="rail" data-id="${id}" data-index="1" aria-label="Phim tiếp theo">${icon('next')}</ui-pressable>
      </div>` : ''}
    </div>
    <div class="rail">${items.map(card).join('')}</div>
  </section>`;
}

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
  const hero = state.items[0];
  if (!hero) {
    app.innerHTML = `<div class="page"><h1 class="page-title">Khám phá</h1><div class="empty">
      <p>Hiện chưa tải được danh sách phim.</p><ui-button class="primary" data-action="home">Thử lại</ui-button>
    </div></div>`;
    return;
  }
  const films = [...new Map(state.items.map(film => [film.id, film])).values()].slice(0, 5);
  app.innerHTML = `<section id="featured" aria-label="Phim nổi bật"><div class="featured-slide" id="featured-slide"></div>
    </section>
    ${movieRail('latest','Phim mới cập nhật',featured)}
    ${movieRail('movies','Phim lẻ',other)}
    ${movieRail('shows','Phim bộ',seriesList.slice(0,12))}`;
  setupCarousel(films);
}

function heroMarkup(hero) {
  const inLibrary = saved().some(item => item.id === hero.id);
  const artwork = hero.background || hero.poster;
  return `
    <div class="hero">
      ${artwork ? `<img class="hero-image" src="${escapeHtml(artwork)}" alt="" fetchpriority="high">` : ''}
      <div class="hero-content">
        <div class="eyebrow">Phim nổi bật</div>
        <h1>${escapeHtml(hero.name)}</h1>
        <div class="meta-line">
          <span class="meta-tag">${hero.type === 'series' ? 'Phim bộ' : 'Phim lẻ'}</span>
          <span>${escapeHtml(hero.releaseInfo || hero.year || '')}</span>
        </div>
        ${hero.description ? `<p class="hero-copy">${escapeHtml(hero.description)}</p>` : ''}
        <div class="actions">
          <ui-button class="primary" data-action="detail" data-id="${escapeHtml(hero.id)}" data-type="${escapeHtml(hero.type || 'movie')}">${icon('play')}Xem phim</ui-button>
          <ui-button class="secondary" data-action="library-toggle" aria-pressed="${inLibrary}" data-id="${escapeHtml(hero.id)}">${libraryLabel(inLibrary)}</ui-button>
        </div>
      </div>
    </div>
  `;
}

function setupCarousel(films) {
  const carousel = document.getElementById('featured');
  const slide = carousel.querySelector('.featured-slide');
  let index = 0;
  function show(next) {
    index = (next + films.length) % films.length;
    slide.innerHTML = heroMarkup(films[index]);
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
  app.innerHTML = `<div class="page"><h1 class="page-title">Phim mới</h1><p class="page-subtitle">Phim lẻ mới cập nhật</p>${items.length ? `<div class="grid">${items.map(card).join('')}</div>` : '<div class="empty">Chưa tải được phim mới.</div>'}</div>`;
}

async function series(push = true) {
  const request = setView('series', push);
  status('Đang tải phim bộ…');
  try {
    const items = await catalog('series', 'kkphim-phim-bo');
    if (request !== state.viewRequest) return;
    state.items = items;
    app.innerHTML = `<div class="page"><h1 class="page-title">Phim bộ</h1><p class="page-subtitle">${items.length ? `${items.length} phim` : ''}</p>${items.length ? `<div class="grid">${items.map(card).join('')}</div>` : '<div class="empty">Chưa có phim bộ từ nguồn hiện tại.</div>'}</div>`;
  } catch (e) {
    error(e);
  }
}

function library(push = true) {
  setView('library', push);
  const items = saved();
  app.innerHTML = `<div class="page"><h1 class="page-title">Tủ phim</h1><p class="page-subtitle">${items.length ? `${items.length} phim đã lưu` : 'Phim lưu trên thiết bị này.'}</p>${items.length ? `<div class="grid">${items.map(card).join('')}</div>` : `<div class="empty">${icon('bookmark')}<p>Tủ phim còn trống. Mở chi tiết phim và chọn “Lưu vào tủ phim”.</p><ui-button class="primary" data-action="home">Khám phá phim</ui-button></div>`}</div>`;
}

async function cinema(push = true) {
  const request = setView('cinema', push);
  status('Đang tải phim chiếu rạp…');
  const items = await catalog('movie', 'kkphim-chieu-rap');
  if (request !== state.viewRequest) return;
  state.items = items;
  app.innerHTML = `<div class="page"><h1 class="page-title">Chiếu rạp</h1>
    ${items.length ? `<div class="grid tab-grid">${items.map(card).join('')}</div>` : '<p class="empty">Chưa tải được phim chiếu rạp.</p>'}</div>`;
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
  app.innerHTML = `<div class="page"><h1 class="page-title">Đã xem</h1>
    ${state.items.length ? `<div class="grid tab-grid">${state.items.map(card).join('')}</div>` : '<p class="empty">Chưa có phim trong lịch sử xem.</p>'}</div>`;
}

function search(push = true) {
  setView('search', push);
  const prevQuery = state.searchQuery || '';
  app.innerHTML = `
    <div class="page">
      <h1 class="page-title">Tìm kiếm</h1>
      <div class="search-control">
        ${icon('search')}
        <input type="search" class="search-input" id="search-box" aria-label="Tên phim" placeholder="Nhập tên phim…" autocomplete="off" maxlength="160" value="${escapeHtml(prevQuery)}">
        <ui-pressable type="button" class="icon-button clear-search" data-action="search-clear" aria-label="Xóa tìm kiếm">${icon('clear')}</ui-pressable>
        <ui-pressable type="button" class="icon-button voice-button" data-action="voice-search" aria-label="Tìm phim bằng giọng nói" aria-pressed="false">${icon('mic')}</ui-pressable>
      </div>
      <p class="voice-status" id="voice-status" role="status" hidden></p>
      <div id="search-results"></div>
    </div>
  `;
  const input = document.getElementById('search-box');
  const output = document.getElementById('search-results');

  if (state.searchResults.length && state.searchResultQuery === prevQuery.trim()) {
    output.innerHTML = searchResults(state.searchResults, state.searchSuggestion);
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
    button.innerHTML = icon('mic');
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
  button.innerHTML = icon('stop');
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

const searchResults = (items, suggestion) => `
  ${suggestion ? `<div class="search-suggestion"><span>Có thể bạn muốn tìm</span>
    <ui-pressable class="suggestion-title" data-action="search-suggestion" data-query="${escapeHtml(suggestion)}">${escapeHtml(suggestion)}</ui-pressable>
  </div>` : ''}
  <p class="search-count" role="status">${items.length} kết quả</p><div class="grid">${items.map(card).join('')}</div>`;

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
    output.innerHTML = '';
    return;
  }
  output.innerHTML = loading('Đang tìm phim…');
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
    output.innerHTML = items.length ? searchResults(items, suggestion) : '<div class="empty">Không tìm thấy phim phù hợp. Hãy thử tên khác.</div>';
  } catch {
    if (isCurrent()) output.innerHTML = '<div class="empty">Lỗi kết nối khi tìm kiếm. Vui lòng thử lại.</div>';
  } finally {
    if (state.searchRequest === request) state.searchRequest = null;
  }
}

function movieFacts(movie, extra = {}) {
  const list = (values, limit = 8) => (Array.isArray(values) ? values : [values])
    .filter(value => typeof value === 'string' && value.trim() && !/^(?:đang cập nhật|cập nhật|unknown|n\/a|-|\?)$/i.test(value.trim()))
    .slice(0, limit).map(escapeHtml).join(', ');
  const date = extra.released;
  const release = date
    ? `<time datetime="${escapeHtml(date)}">${escapeHtml(date.split('-').reverse().join('/'))}</time>${extra.releaseSource === 'IMDb' ? '<span class="movie-fact-note">Theo IMDb</span>' : ''}`
    : (/^\d{4}$/.test(movie.year) ? escapeHtml(movie.year) : '');
  const facts = [
    [extra.seriesPremiere ? 'Khởi chiếu loạt phim' : date ? 'Ngày phát hành' : 'Năm phát hành', release],
    ['Tên gốc', movie.originalName !== movie.name ? list(movie.originalName) : ''],
    ['Tên khác', list(movie.alternateNames, 3)],
    ['Đạo diễn', list(extra.director ?? movie.director)],
    ['Biên kịch / Tác giả', list(extra.writer ?? movie.writer)],
    ['Diễn viên', list(extra.cast ?? movie.cast)],
    ['Thể loại', list(extra.genres ?? movie.genres)],
    ['Quốc gia', list(extra.country ?? movie.country)],
    ['IMDb', extra.imdbRating && /^tt\d+$/.test(extra.imdbId) ? `<a href="https://www.imdb.com/title/${extra.imdbId}/" target="_blank" rel="noopener noreferrer">${escapeHtml(extra.imdbRating)}/10</a>` : '']
  ].filter(([, value]) => value);
  return facts.length ? `<h2>Thông tin phim</h2><dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>` : '';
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
    app.innerHTML = `
      <div class="page detail-page">
        <ui-button class="back" data-action="back">${icon('back')}Quay lại</ui-button>
        <div class="detail">
          ${m.poster || m.background ? `<img class="detail-poster" src="${escapeHtml(m.poster || m.background)}" alt="">` : '<div class="detail-poster"></div>'}
          <div class="detail-heading">
            <div class="eyebrow">${m.type === 'series' ? 'Phim bộ' : 'Phim lẻ'}</div>
            <h1>${escapeHtml(m.name)}</h1>
            <div class="meta-line">
              ${m.releaseInfo || m.year ? `<span class="meta-tag">${escapeHtml(m.releaseInfo || m.year)}</span>` : ''}
              ${m.runtime ? `<span>${escapeHtml(m.runtime)}</span>` : ''}
            </div>
          </div>
          <div class="actions">
            <ui-button class="secondary" data-action="library-toggle" aria-pressed="${inLibrary}" data-id="${escapeHtml(m.id)}">${libraryLabel(inLibrary)}</ui-button>
          </div>
        </div>
        <section id="audio-picker"></section>
        ${m.description ? `<section class="synopsis">
          <ui-pressable class="synopsis-toggle" data-action="disclosure" aria-expanded="false" aria-controls="synopsis-text">Nội dung ${icon('down')}</ui-pressable>
          <p class="description" id="synopsis-text" hidden>${escapeHtml(m.description)}</p>
        </section>` : ''}
        ${showEpisodes ? '<section id="episode-browser"></section>' : ''}
        <section class="movie-facts" id="movie-facts">${movieFacts(m)}</section>
      </div>
    `;
    if (showEpisodes) renderEpisodes();
    prepareAudioPicker(m);
    api(`/api/movie-info/${m.type}/${encodeURIComponent(m.id)}`).then(info => {
      const facts = document.getElementById('movie-facts');
      if (request === state.viewRequest && facts) facts.innerHTML = movieFacts(m, info);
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
    app.innerHTML = `
      <div class="page">
        <ui-button class="back" data-action="detail-back">${icon('back')}Chi tiết phim</ui-button>
        <h1 class="page-title">${escapeHtml(m.name)}</h1>
        <p class="page-subtitle">Chọn nguồn phát</p>
        ${list?.length ? `
          ${modes.length > 1 ? `<div class="actions" role="group" aria-label="Lọc theo phiên bản âm thanh">
            <ui-button class="secondary" data-action="audio-filter" data-mode="" aria-pressed="true">Tất cả</ui-button>
            ${modes.map(mode => `<ui-button class="secondary" data-action="audio-filter" data-mode="${escapeHtml(mode)}" aria-pressed="false">${escapeHtml(mode)}</ui-button>`).join('')}
          </div>` : ''}
          <div class="source-list">${list.map((s, i) => `
            <ui-pressable class="row-button" data-action="play" data-index="${i}" data-audio="${escapeHtml(audioMode(s))}">
              <div class="source-label">${icon('source')}<div>
                <strong>${escapeHtml(s.name || `Nguồn ${i + 1}`)}</strong>
                ${s.title ? `<div class="source-description">${escapeHtml(s.title)}</div>` : ''}
              </div></div>
              ${icon('play')}
            </ui-pressable>
          `).join('')}</div>
        ` : `<div class="empty"><p>${state.selectedAudio ? `Chưa có nguồn phát cho bản ${escapeHtml(state.selectedAudio)}.` : 'Phim này chưa có nguồn phát.'}</p>
          <ui-button class="primary" data-action="streams" data-id="${escapeHtml(id)}">Thử lại</ui-button></div>`}
      </div>
    `;
  } catch (e) {
    if (state.view !== 'streams' || request !== state.streamRequest) return;
    app.innerHTML = `<div class="page"><ui-button class="back" data-action="detail-back">${icon('back')}Chi tiết phim</ui-button>
      <p class="notice" role="alert">Không tải được nguồn phát. Kiểm tra kết nối rồi thử lại.</p>
      <ui-button class="primary" data-action="streams" data-id="${escapeHtml(id)}">Thử lại</ui-button></div>`;
  }
}

function play(index, push = true) {
  const source = state.streams[index];
  if (!source) return;
  setView('player', push);
  app.innerHTML = `
    <div class="page player-page">
      <ui-button class="back" data-action="streams-back">${icon('back')}Chọn nguồn khác</ui-button>
      <div class="player-heading"><div><h1 class="page-title">${escapeHtml(state.current?.name)}</h1>
      <p class="page-subtitle" id="player-source">${escapeHtml(source.name || source.title)}</p></div></div>
      
      <div class="player-wrap" id="player-wrap">
        <div class="touch-blocker-overlay" id="touch-blocker"></div>
        <ui-pressable class="web-overlay-lock-btn" id="web-overlay-lock" data-action="overlay-lock" aria-label="Khóa màn hình" aria-pressed="false">
          ${icon('lock')}<span>Khóa</span>
        </ui-pressable>
      </div>
      <p class="notice" id="player-status" role="status" hidden></p>
      <div class="actions player-actions"><ui-button class="primary" id="player-start" hidden>${icon('play')}Bấm để phát</ui-button>
      <ui-button class="secondary" data-action="player-retry" id="player-retry" hidden>Thử lại</ui-button>
      <a class="secondary" id="player-external" target="_blank" rel="noopener noreferrer" hidden>Mở nguồn trong trình duyệt</a></div>
    </div>
  `;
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
  panel.innerHTML = `<strong>Tiếp theo: ${escapeHtml(next.title || `Tập ${index + 2}`)}</strong><p class="next-countdown" role="status"></p><div class="actions"><ui-button class="primary" id="next-now">Xem ngay</ui-button><ui-button class="secondary" id="next-cancel">Hủy tự chuyển</ui-button></div>`;
  wrap.append(panel);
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
      lockBtn.innerHTML = `${icon('unlock')}<span>Mở khóa</span>`;
    }
    if (blocker) blocker.classList.add('active');
  } else {
    if (lockBtn) {
      lockBtn.classList.remove('locked');
      lockBtn.setAttribute('aria-pressed', 'false');
      lockBtn.innerHTML = `${icon('lock')}<span>Khóa</span>`;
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
    button.innerHTML = libraryLabel(inLibrary);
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
