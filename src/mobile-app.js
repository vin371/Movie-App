const app = document.getElementById('app-content');
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async path => { const response = await fetch(path); if (!response.ok) throw Error(`API ${response.status}`); return response.json(); };
const getStreams = (movie, id, alternates = false) =>
  api(`/stream/${movie.type || 'movie'}/${encodeURIComponent(id)}.json?web=1${alternates ? '&alternates=1' : ''}`);

const icon = name => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"/></svg>`;
const libraryLabel = inLibrary => `${icon(inLibrary ? 'check' : 'bookmark')}${inLibrary ? 'Đã lưu' : 'Lưu vào tủ phim'}`;
const loading = message => `<div class="loading" role="status">${escapeHtml(message)}</div>`;

// Quản lý state tập trung
const state = {
  view: 'home',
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
  const entries = Object.entries(readStored('vietstream-progress', {})).filter(([key]) => key !== state.current.id).slice(-199);
  writeStored('vietstream-progress', Object.fromEntries([...entries, [state.current.id, { id, updated: Date.now() }]]));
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
  state.episodePage = currentPage;
  const start = currentPage * 25;
  target.innerHTML = `
    <div class="episode-panel">
    <div class="section-head"><h2>Chọn tập phim</h2><small>${videos.length} tập</small></div>
    ${selected >= 0 ? `<button class="primary" data-action="streams" data-id="${escapeHtml(last)}">▶ Xem tiếp: ${escapeHtml(videos[selected].title || `Tập ${selected + 1}`)}</button>` : ''}
    <div class="episode-tools">
      <form id="episode-jump"><label for="episode-number">Đến tập</label><input id="episode-number" type="number" inputmode="numeric" min="1" max="${videos.length}" placeholder="1–${videos.length}" required><button class="secondary">Xem ngay</button></form>
    </div>
    ${pages > 1 ? `<div class="episode-ranges" aria-label="Khoảng tập">${Array.from({length:pages},(_,i)=>`<button class="secondary" data-action="episode-range" data-index="${i}" aria-pressed="${i === currentPage}">${i*25+1}–${Math.min((i+1)*25,videos.length)}</button>`).join('')}</div>` : ''}
    <div class="episode-grid">${videos.slice(start, start + 25).map((v, i) => `<button class="episode-chip ${v.id === last ? 'is-current' : ''}" data-action="streams" data-id="${escapeHtml(v.id)}" ${v.id === last ? 'aria-current="true"' : ''}><small>Tập</small><span>${escapeHtml(v.episode || String(v.title || "").match(/\d+/)?.[0] || start + i + 1)}</span>${v.id === last ? '<small>Đang xem</small>' : ''}</button>`).join('')}</div>
    <div class="episode-pages"><button class="secondary" data-action="episode-prev" ${currentPage === 0 ? 'disabled' : ''}>← Trước</button><span>${start + 1}–${Math.min(start + 25, videos.length)} / ${videos.length}</span><button class="secondary" data-action="episode-next" ${currentPage === pages - 1 ? 'disabled' : ''}>Sau →</button></div>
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
    target.innerHTML = `<div class="audio-choice"><div><strong>Phiên bản âm thanh</strong><small>${showEpisodes ? 'Chọn phiên bản để hiện danh sách tập.' : 'Chọn phiên bản để xem ngay.'}</small></div>
      ${modes.length ? `<details class="audio-menu"><summary>${escapeHtml(state.selectedAudio || 'Chọn phiên bản')}${icon('next')}</summary>
        <div class="audio-options">${modes.map(mode => `<button class="row-button" data-action="audio-pick" data-mode="${escapeHtml(mode)}" aria-pressed="${mode === state.selectedAudio}">${escapeHtml(mode)}${icon(showEpisodes ? mode === state.selectedAudio ? 'check' : 'next' : 'play')}</button>`).join('')}</div>
      </details>` : '<div><p>Chưa có phiên bản khả dụng.</p><button class="secondary" data-action="audio-retry">Thử lại</button></div>'}</div>`;
    if (showEpisodes) renderEpisodes();
  } catch {
    if (state.current !== movie || state.view !== 'detail') return;
    target.innerHTML = '<p class="notice">Không tải được chế độ xem.</p><button class="secondary" data-action="audio-retry">Thử lại</button>';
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
    document.querySelector('.audio-menu summary')?.focus({ preventScroll: true });
    document.querySelector('.episode-panel .section-head')?.scrollIntoView?.({ block: 'nearest' });
  } else {
    streams(playbackId(movie), true, true);
  }
}

const saved = () => { try { return JSON.parse(localStorage.getItem('vietstream-library') || '[]'); } catch { return []; } };
const save = items => localStorage.setItem('vietstream-library', JSON.stringify(items));
const status = message => { app.innerHTML = loading(message); };
const error = (e) => { app.innerHTML = `<div class="page"><h1 class="page-title">Không tải được nội dung</h1><p class="notice">${escapeHtml(e.message)}</p><button class="primary" data-action="home">Thử lại</button></div>`; };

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
  clearInterval(state.carouselTimer);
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
      searchResultQuery: state.searchResultQuery
    });
  }
  state.view = view;
  const request = state.viewRequest = (state.viewRequest || 0) + 1;
  document.querySelectorAll('nav [data-view]').forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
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
    search(false);
  } else if (prev.view === 'new') {
    newest(false);
  } else if (prev.view === 'series') {
    series(false);
  } else if (prev.view === 'library') {
    library(false);
  } else if (prev.view === 'detail' && prev.lastDetail) {
    detail(prev.lastDetail.type, prev.lastDetail.id, false);
  } else {
    home(false);
  }
}

window.handleAndroidBack = function() {
  if (state.view === 'home' && state.history.length === 0) {
    return false;
  }
  goBack();
  return true;
};

function card(item) {
  const poster = item.poster || item.background;
  return `
    <button class="card" data-action="detail" data-id="${escapeHtml(item.id)}" data-type="${escapeHtml(item.type || 'movie')}">
      <div class="poster-frame">
        ${poster ? `<img class="poster" src="${escapeHtml(poster)}" alt="" loading="lazy" decoding="async">` : '<div class="poster"></div>'}
        <span class="card-play">${icon('play')}</span>
      </div>
      <div class="card-body">
        <div class="card-title">${escapeHtml(item.name)}</div>
        <div class="card-info">${escapeHtml(item.releaseInfo || item.year || (item.type === 'series' ? 'Phim bộ' : 'Phim lẻ'))}</div>
      </div>
    </button>`;
}

function movieRail(id, title, items) {
  if (!items.length) return '';
  return `<section id="${id}" aria-label="${title}">
    <div class="section-head"><h2>${title}</h2></div>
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
      <p>Hiện chưa tải được danh sách phim.</p><button class="primary" data-action="home">Thử lại</button>
    </div></div>`;
    return;
  }
  const films = [...new Map(state.items.map(film => [film.id, film])).values()].slice(0, 5);
  const links = [['featured','Nổi bật',films], ['latest','Phim mới',featured], ['movies','Phim lẻ',other], ['shows','Phim bộ',seriesList]];
  app.innerHTML = `<nav class="discovery-links" aria-label="Danh mục khám phá">${links.filter(([, , movies]) => movies.length).map(([id,title]) => `<button class="secondary" data-action="section" data-id="${id}">${title}</button>`).join('')}</nav>
    <section id="featured" aria-label="Phim nổi bật"><div class="featured-slide"></div>
    ${films.length > 1 ? `<div class="carousel-tools"><div class="carousel-dots">${films.map((film,i)=>`<button type="button" data-slide="${i}" aria-label="${escapeHtml(film.name)}"></button>`).join('')}</div><button class="secondary carousel-toggle">Tạm dừng</button></div>` : ''}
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
          <button class="primary" data-action="detail" data-id="${escapeHtml(hero.id)}" data-type="${escapeHtml(hero.type || 'movie')}">${icon('play')}Xem phim</button>
          <button class="secondary" data-action="library-toggle" aria-pressed="${inLibrary}" data-id="${escapeHtml(hero.id)}">${libraryLabel(inLibrary)}</button>
        </div>
      </div>
    </div>
  `;
}

function setupCarousel(films) {
  const carousel = document.getElementById('featured');
  const slide = carousel.querySelector('.featured-slide');
  const dots = [...carousel.querySelectorAll('[data-slide]')];
  const toggle = carousel.querySelector('.carousel-toggle');
  let index = 0;
  let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(next) {
    index = (next + films.length) % films.length;
    slide.innerHTML = heroMarkup(films[index]);
    dots.forEach((dot,i) => dot.setAttribute('aria-pressed', String(i === index)));
  }
  show(0);
  if (!toggle) return;
  function schedule() {
    clearInterval(state.carouselTimer);
    toggle.textContent = paused ? 'Tự chuyển' : 'Tạm dừng';
    if (!paused) state.carouselTimer = setInterval(() => {
      if (!document.hidden && !slide.matches(':focus-within') &&
          !(window.matchMedia('(hover: hover)').matches && carousel.matches(':hover'))) show(index + 1);
    }, 6000);
  }
  dots.forEach((dot,i) => dot.onclick = () => { show(i); schedule(); });
  toggle.onclick = () => { paused = !paused; schedule(); };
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
  schedule();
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
  app.innerHTML = `<div class="page"><h1 class="page-title">Tủ phim</h1><p class="page-subtitle">${items.length ? `${items.length} phim đã lưu` : 'Phim lưu trên thiết bị này.'}</p>${items.length ? `<div class="grid">${items.map(card).join('')}</div>` : `<div class="empty">${icon('bookmark')}<p>Tủ phim còn trống. Mở chi tiết phim và chọn “Lưu vào tủ phim”.</p><button class="primary" data-action="home">Khám phá phim</button></div>`}</div>`;
}

function search(push = true) {
  setView('search', push);
  const prevQuery = state.searchQuery || '';
  app.innerHTML = `
    <div class="page">
      <h1 class="page-title">Tìm kiếm</h1>
      <label class="search-control">
        ${icon('search')}
        <input type="search" class="search-input" id="search-box" aria-label="Tên phim" placeholder="Nhập tên phim…" autocomplete="off" value="${escapeHtml(prevQuery)}">
      </label>
      <div id="search-results"></div>
    </div>
  `;
  const input = document.getElementById('search-box');
  const output = document.getElementById('search-results');
  output.innerHTML = searchPrompt;

  if (state.searchResults.length && state.searchResultQuery === prevQuery.trim()) {
    output.innerHTML = searchResults(state.searchResults);
  }
  else if (prevQuery) runSearch(prevQuery);

  let timer;
  input.oninput = () => {
    state.searchQuery = input.value;
    writeStored('vietstream-search', input.value);
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (input.isConnected) runSearch(input.value.trim());
    }, 300);
  };
  input.focus();
}

const searchPrompt = `<div class="empty">${icon('search')}<p>Nhập tên tiếng Việt hoặc tên gốc của phim.</p></div>`;
const searchResults = items => `<p class="search-count" role="status">${items.length} kết quả</p><div class="grid">${items.map(card).join('')}</div>`;

async function runSearch(query) {
  state.searchQuery = query;
  writeStored('vietstream-search', query);
  const output = document.getElementById('search-results');
  if (!output) return;
  if (!query) {
    state.searchResults = [];
    output.innerHTML = searchPrompt;
    return;
  }
  output.innerHTML = loading('Đang tìm phim…');
  
  const configs = [
    ['movie', 'kkphim-phim-le'],
    ['series', 'kkphim-phim-bo'],
    ['movie', 'phim4k-phim-le'],
    ['movie', 'nguonc-phim-le']
  ];
  
  try {
    const results = await Promise.all(configs.map(async ([type, id]) => {
      try {
        return (await api(`/catalog/${type}/${id}/search=${encodeURIComponent(query)}.json`)).metas || [];
      } catch {
        return [];
      }
    }));

    if (!output.isConnected || document.getElementById('search-box')?.value.trim() !== query) return;
    
    const map = new Map();
    results.flat().forEach(item => {
      if (!map.has(item.id)) map.set(item.id, item);
    });
    const items = Array.from(map.values());

    state.searchResultQuery = query;
    state.searchResults = items;
    state.items.push(...items);
    output.innerHTML = items.length ? searchResults(items) : '<div class="empty">Không tìm thấy phim phù hợp. Hãy thử tên khác.</div>';
  } catch {
    output.innerHTML = '<div class="empty">Lỗi kết nối khi tìm kiếm. Vui lòng thử lại.</div>';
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
    app.innerHTML = `
      <div class="page">
        <button class="back" data-action="back">${icon('back')}Quay lại</button>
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
          ${m.description ? `<p class="description">${escapeHtml(m.description)}</p>` : ''}
          <div class="actions">
            <button class="secondary" data-action="library-toggle" aria-pressed="${inLibrary}" data-id="${escapeHtml(m.id)}">${libraryLabel(inLibrary)}</button>
          </div>
        </div>
        <section id="audio-picker"></section>
        ${showEpisodes ? '<section id="episode-browser"></section>' : ''}
      </div>
    `;
    if (showEpisodes) renderEpisodes();
    prepareAudioPicker(m);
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
        <button class="back" data-action="detail-back">${icon('back')}Chi tiết phim</button>
        <h1 class="page-title">${escapeHtml(m.name)}</h1>
        <p class="page-subtitle">Chọn nguồn phát</p>
        ${list?.length ? `
          ${modes.length > 1 ? `<div class="actions" role="group" aria-label="Lọc theo phiên bản âm thanh">
            <button class="secondary" data-action="audio-filter" data-mode="" aria-pressed="true">Tất cả</button>
            ${modes.map(mode => `<button class="secondary" data-action="audio-filter" data-mode="${escapeHtml(mode)}" aria-pressed="false">${escapeHtml(mode)}</button>`).join('')}
          </div>` : ''}
          <div class="source-list">${list.map((s, i) => `
            <button class="row-button" data-action="play" data-index="${i}" data-audio="${escapeHtml(audioMode(s))}">
              <div>
                <strong>${escapeHtml(s.name || `Nguồn ${i + 1}`)}</strong>
                ${s.title ? `<div class="source-description">${escapeHtml(s.title)}</div>` : ''}
              </div>
              ${icon('play')}
            </button>
          `).join('')}</div>
        ` : `<div class="empty"><p>${state.selectedAudio ? `Chưa có nguồn phát cho bản ${escapeHtml(state.selectedAudio)}.` : 'Phim này chưa có nguồn phát.'}</p>
          <button class="primary" data-action="streams" data-id="${escapeHtml(id)}">Thử lại</button></div>`}
      </div>
    `;
  } catch (e) {
    if (state.view !== 'streams' || request !== state.streamRequest) return;
    app.innerHTML = `<div class="page"><button class="back" data-action="detail-back">${icon('back')}Chi tiết phim</button>
      <p class="notice" role="alert">Không tải được nguồn phát. Kiểm tra kết nối rồi thử lại.</p>
      <button class="primary" data-action="streams" data-id="${escapeHtml(id)}">Thử lại</button></div>`;
  }
}

function play(index, push = true) {
  const source = state.streams[index];
  if (!source) return;
  setView('player', push);
  app.innerHTML = `
    <div class="page player-page">
      <button class="back" data-action="streams-back">${icon('back')}Chọn nguồn khác</button>
      <h1 class="page-title">${escapeHtml(state.current?.name)}</h1>
      <p class="page-subtitle" id="player-source">${escapeHtml(source.name || source.title)}</p>
      
      <div class="player-wrap" id="player-wrap">
        <div class="touch-blocker-overlay" id="touch-blocker"></div>
        <button class="web-overlay-lock-btn" id="web-overlay-lock" data-action="overlay-lock" aria-label="Khóa màn hình" aria-pressed="false">
          ${icon('lock')}<span>Khóa</span>
        </button>
      </div>
      <p class="notice" id="player-status" role="status" hidden></p>
      <button class="primary" id="player-start" hidden>${icon('play')}Bấm để phát</button>
      <button class="secondary" data-action="player-retry" id="player-retry" hidden>Thử lại</button>
      <a class="secondary" id="player-external" target="_blank" rel="noopener noreferrer" hidden>Mở nguồn trong trình duyệt</a>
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
  const links = new Set([preferred.url]);
  const alternatives = state.streams.filter(source => {
    if (!source.url || links.has(source.url) || audioMode(source) !== mode) return false;
    links.add(source.url);
    return true;
  });
  const sources = [preferred, ...alternatives];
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
          if (!source.url || links.has(source.url)) continue;
          links.add(source.url);
          sources.push(source);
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
      timeout ||= setTimeout(fail, 18000);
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

  attempt(preferred);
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
  panel.innerHTML = `<strong>Tiếp theo: ${escapeHtml(next.title || `Tập ${index + 2}`)}</strong><p class="next-countdown" role="status"></p><div class="actions"><button class="primary" id="next-now">Xem ngay</button><button class="secondary" id="next-cancel">Hủy tự chuyển</button></div>`;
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
  const button = document.querySelector('[data-action="library-toggle"]');
  if (button?.dataset.id === id) {
    const inLibrary = list.some(item => item.id === id);
    button.setAttribute('aria-pressed', String(inLibrary));
    button.innerHTML = libraryLabel(inLibrary);
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action],[data-view]');
  if (!button) return;
  const { action, view, id, type, index } = button.dataset;
  if (view) {
    event.preventDefault();
    ({ home, new: newest, series, search, library })[view]();
    return;
  }
  if (action === 'detail') detail(type, id);
  else if (action === 'audio-pick') selectAudio(button.dataset.mode);
  else if (action === 'section') document.getElementById(id)?.scrollIntoView({block:'start'});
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
  else if (action === 'episode-prev') renderEpisodes(state.episodePage - 1);
  else if (action === 'audio-retry') prepareAudioPicker(state.current);
  else if (action === 'episode-next') renderEpisodes(state.episodePage + 1);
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

document.getElementById('header-search').onclick = () => search();
document.querySelector('.brand').onclick = e => {
  e.preventDefault();
  home();
};

home(false);
