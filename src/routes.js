'use strict';

const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const { CONFIG, PROVIDERS } = require('./config');
const cinemeta = require('./cinemeta');
const { cached, getJson, normTitle } = require('./utils');
const { router: hlsRouter, getBaseUrl, b64e } = require('./hls-proxy');
const { buildManifest, enabledProviders } = require('./manifest');
const { createMovieSearch } = require('./movie-search');
const { loadMovieInfo } = require('./movie-info');
const { createCinema, matchOnline, MAX_CINEMA_WEEKS, MAX_UPCOMING_WEEKS, MAX_TIMELINE_PAGES } = require('./cinema');
const cinema = createCinema();
const { withEpisodeArtwork } = require('./episode-artwork');
const { cdnVideoUrl } = require('./media-cdn');

// ---------- Khởi tạo provider ----------
const CTORS = {
  kkphim: 'KKphimProvider',
  ophim: 'OphimProvider',
  nguonc: 'NguoncProvider',
  vnstream: 'VnstreamProvider',
  phim4k: 'Phim4kProvider',
  tophim: 'TophimProvider'
};

const providers = {};
for (const cfg of enabledProviders()) {
  try {
    const mod = require(`./providers/${cfg.id}`);
    providers[cfg.id] = new mod[CTORS[cfg.id]](cfg);
  } catch (e) {
    console.warn('[provider] INIT_FAILED', cfg.id);
  }
}

const router = express.Router();
router.use(hlsRouter);
const movieSearch = createMovieSearch(providers);
router.startMovieIndex = movieSearch.start;

// ---------- Helpers ----------

function parseId(id) {
  const parts = String(id).split(':').filter(Boolean);
  const head = parts[0] || '';
  if (/^tt\d+/.test(head)) {
    return { imdbId: head, season: parseInt(parts[1], 10) || 1, episode: parseInt(parts[2], 10) || 1 };
  }
  for (const p of Object.values(providers)) {
    if (head.startsWith(p.prefix)) {
      return { provider: p, slug: head.slice(p.prefix.length), season: parseInt(parts[1], 10) || 1, episode: parseInt(parts[2], 10) || 1 };
    }
  }
  return null;
}

// extra dạng "genre=Hành Động&skip=20" (phần path, có thể đuôi .json)
function parseExtra(str) {
  const extra = {};
  String(str || '')
    .replace(/\.json$/i, '')
    .split('&')
    .filter(Boolean)
    .forEach((pair) => {
      const idx = pair.indexOf('=');
      if (idx < 0) return;
      const k = decodeURIComponent(pair.slice(0, idx));
      const v = decodeURIComponent(pair.slice(idx + 1));
      if (['search', 'genre', 'skip'].includes(k)) extra[k] = v;
    });
  return extra;
}

function shouldProxy(providerId) {
  const cfg = PROVIDERS[providerId];
  if (!cfg || !cfg.proxy) return false;
  const list = CONFIG.proxyProviders;
  if (list.includes('none')) return false;
  return list.includes('*') || list.includes(providerId);
}

function wrapProxy(stream, baseUrl) {
  const pid = stream._providerId;
  if (stream.url && shouldProxy(pid)) {
    const h = (stream.behaviorHints && stream.behaviorHints.proxyHeaders && stream.behaviorHints.proxyHeaders.request) || {};
    stream.url = `${baseUrl}/hls/manifest.m3u8?url=${b64e(stream.url)}&ref=${b64e(h.Referer || '')}&origin=${b64e(h.Origin || '')}`;
  }
  return stream;
}

function dedupe(streams) {
  const seen = new Set();
  return streams.filter((s) => {
    const url = s.url || s.externalUrl;
    const k = JSON.stringify([url, s.behaviorHints?.bingeGroup]);
    if (!url || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function alternateMovieStreams(provider, slug) {
  const movie = await cached(`meta:${provider.id}:${slug}`, 30 * 60 * 1000, () => provider.detail(slug));
  if (!movie || movie.type === 'series') return [];
  const titles = [movie.originalName, movie.name].filter(Boolean);
  const keys = new Set(titles.map(normTitle).filter(Boolean));
  const year = Number.parseInt(movie.year, 10);
  const imdb = /^tt\d+$/i.test(movie.imdbId) ? movie.imdbId.toLowerCase() : '';
  if (!titles.length || (!year && !imdb)) return [];

  const results = await Promise.allSettled(Object.values(providers).filter(other => other !== provider).map(async other => {
    for (const title of new Set(titles)) {
      const hits = await other.search(title);
      const match = (hits || []).find(item => {
        if (item.type === 'series') return false;
        const otherImdb = /^tt\d+$/i.test(item.imdbId) ? item.imdbId.toLowerCase() : '';
        if (imdb && otherImdb) return imdb === otherImdb;
        return year && Number.parseInt(item.year, 10) === year
          && [item.originalName, item.name].some(name => keys.has(normTitle(name)));
      });
      if (!match?.slug) continue;
      const streams = await other.streamsFromSlug(match.slug, 'movie', 1, 1);
      if (streams.length) return streams;
    }
    return [];
  }));
  return results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
}

// ---------- Routes ----------

router.get('/manifest.json', (req, res) => {
  res.json(buildManifest(getBaseUrl(req)));
});

router.get('/logo.svg', (req, res) => {
  res.type('image/svg+xml').send(
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#ff4d4d"/><stop offset="1" stop-color="#ffb347"/>
      </linearGradient></defs>
      <rect width="256" height="256" rx="52" fill="#12141c"/>
      <circle cx="128" cy="128" r="74" fill="url(#g)"/>
      <path d="M108 92 L172 128 L108 164 Z" fill="#12141c"/>
    </svg>`
  );
});

// ---------- Host plugin Nuvio trên chính server này ----------
// (tránh phụ thuộc raw.githubusercontent.com — hay bị chặn ở Việt Nam)
const PLUGIN_DIR = path.join(__dirname, '..', 'nuvio-plugin');

router.get('/nuvio-plugin/manifest.json', (req, res) => {
  const base = getBaseUrl(req);
  try {
    const m = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'manifest.json'), 'utf8'));
    (m.scrapers || []).forEach((s) => {
      if (s.logo) s.logo = `${base}/nuvio-plugin/logo.svg`;
    });
    res.json(m);
  } catch (e) {
    res.status(500).json({ err: 'plugin manifest missing' });
  }
});

router.use('/nuvio-plugin', express.static(PLUGIN_DIR));

router.get('/', (req, res) => {
  const base = getBaseUrl(req);
  const rows = Object.values(providers)
    .map((p) => `<li><b>${p.name}</b> <code>${p.cfg.apiUrl}</code>${p.cfg.proxy ? ' (qua proxy)' : ''}</li>`)
    .join('');
  res.type('html').send(
    `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>VietStream Addon</title>
     <style>body{font-family:system-ui;background:#12141c;color:#eee;max-width:680px;margin:48px auto;padding:0 16px}
     a{color:#ffb347}code{background:#1e2230;padding:2px 6px;border-radius:6px}</style></head><body>
     <h1>🎬 VietStream — Addon phim Việt cho Nuvio / Stremio</h1>
     <p>Cài addon bằng manifest URL:</p>
     <p><code>${base}/manifest.json</code></p>
     <h3>Nguồn đang bật</h3><ul>${rows}</ul>
     <p>Nguồn khác (đã tắt hoặc chết sẽ tự bỏ qua, không ảnh hưởng addon).</p>
     </body></html>`
  );
});

// /stream/movie/tt123.json hoặc /stream/series/tt123:1:2.json
router.get('/stream/:type/:id.json', async (req, res) => {
  const type = req.params.type === 'series' ? 'series' : 'movie';
  const parsed = parseId(req.params.id);
  const base = getBaseUrl(req);
  let streams = [];
  try {
    if (parsed && parsed.provider) {
      // ID có prefix nguồn (kk_..., nc_...) -> lấy trực tiếp, không cần Cinemeta
      streams = req.query.alternates === '1' && type === 'movie'
        ? await alternateMovieStreams(parsed.provider, parsed.slug)
        : await parsed.provider.streamsFromSlug(parsed.slug, type, parsed.season, parsed.episode);
    } else if (parsed) {
      // IMDb ID -> tra tên phim từ Cinemeta rồi hỏi từng nguồn
      const meta = await cinemeta.getMeta(type, parsed.imdbId);
      if (meta) {
        const results = await Promise.allSettled(
          Object.values(providers).map((p) =>
            p.resolveStream({
              imdbId: parsed.imdbId,
              title: meta.name,
              year: meta.year,
              type,
              season: parsed.season,
              episode: parsed.episode
            })
          )
        );
        for (const r of results) {
          if (r.status === 'fulfilled' && Array.isArray(r.value)) streams.push(...r.value);
        }
      }
    }
  } catch {
    console.warn('[stream] LOOKUP_FAILED', parsed?.provider?.id || 'catalog');
  }
  streams = dedupe(streams.map((s) => wrapProxy(s, base)));
  if (req.query.web === '1') {
    streams = streams.map(source => ({
      name: source.name,
      title: source.title,
      url: source.url,
      externalUrl: source.externalUrl,
      behaviorHints: { bingeGroup: source.behaviorHints?.bingeGroup },
      fallbackUrl: source._fallbackUrl,
      cdnUrl: cdnVideoUrl(source.url, process.env.VIDEO_CDN_SOURCE_ORIGIN, process.env.VIDEO_CDN_ORIGIN)
    }));
  }
  res.json({ streams, cacheMaxAge: 600 });
});

router.get('/api/cinema', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const items = await cinema.list();
  res.json({ items });
});
router.get('/api/cinema/weeks', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const week = req.query.week ?? '0';
  const page = req.query.page ?? '1';
  if (typeof week !== 'string' || !/^\d{1,2}$/.test(week) || Number(week) >= MAX_CINEMA_WEEKS ||
      typeof page !== 'string' || !/^[1-9]\d{0,2}$/.test(page) || Number(page) > 500) {
    return res.status(400).json({ error: 'Yêu cầu không hợp lệ' });
  }
  const result = await cinema.week(Number(week), Number(page));
  if (!result) return res.status(503).json({ error: 'Chưa tải được phim rạp' });
  res.json(result);
});
router.get('/api/cinema/timeline', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const week = req.query.week ?? '0';
  const page = req.query.page ?? '1';
  if (typeof week !== 'string' || !/^-?\d{1,2}$/.test(week) || Number(week) < -MAX_UPCOMING_WEEKS || Number(week) >= MAX_CINEMA_WEEKS ||
      typeof page !== 'string' || !/^[1-9]\d?$/.test(page) || Number(page) > MAX_TIMELINE_PAGES) {
    return res.status(400).json({ error: 'Yêu cầu không hợp lệ' });
  }
  const timeline = await cinema.timeline(Number(week), Number(page));
  if (!timeline) return res.status(503).json({ error: 'Chưa tải được phim rạp' });
  const nextWeek = direction => {
    const offset = Number(week) + direction;
    return offset >= -MAX_UPCOMING_WEEKS && offset < MAX_CINEMA_WEEKS ? { week: offset, page: 1 } : null;
  };
  const nextPage = timeline.more ? { week: Number(week), page: Number(page) + 1 } : null;
  res.json({ ...timeline, future: Number(week) < 0 && nextPage || nextWeek(-1), past: nextPage || nextWeek(1) });
});
router.get('/api/cinema/:id', async (req, res) => {
  const movie = await cinema.detail(req.params.id);
  if (!movie) return res.sendStatus(404);
  // An upstream slowdown must never block trailer access.
  let timer;
  const onlineId = await Promise.race([
    matchOnline(movie, Object.values(providers)),
    new Promise(resolve => { timer = setTimeout(() => resolve(null), 2500); })
  ]).finally(() => clearTimeout(timer));
  res.set('Cache-Control', 'no-store');
  res.json({ ...movie, onlineId });
});

router.get('/api/search', async (req, res, next) => {
  const query = req.query.q;
  res.set('Cache-Control', 'no-store');
  if (typeof query !== 'string' || query.length > 160) return res.status(400).json({ error: 'Invalid query' });
  try {
    res.json(await movieSearch.search(query.trim()));
  } catch (error) {
    next(error);
  }
});

router.get('/api/movie-info/:type/:id', async (req, res, next) => {
  const type = req.params.type === 'series' ? 'series' : 'movie';
  const parsed = parseId(req.params.id);
  if (!parsed) return res.sendStatus(404);
  try {
    const local = parsed.provider
      ? await cached(`meta:${parsed.provider.id}:${parsed.slug}`, 30 * 60 * 1000, () => parsed.provider.detail(parsed.slug))
      : { type };
    if (!local) return res.sendStatus(404);
    res.set('Cache-Control', 'public, max-age=300');
    res.json(await loadMovieInfo(local, parsed.imdbId));
  } catch (error) {
    next(error);
  }
});

// /catalog/movie/kkphim-phim-le.json và /catalog/movie/kkphim-phim-le/genre=X&skip=20.json
router.get('/catalog/:type/:id.json', (req, res, next) => {
  req._catalogId = req.params.id;
  req._extra = { ...req.query };
  next();
}, catalogSend);

router.get('/catalog/:type/:id/:extra', (req, res) => {
  req._catalogId = req.params.id;
  const fromPath = parseExtra(req.params.extra);
  req._extra = { ...req.query, ...fromPath };
  catalogSend(req, res);
});

async function catalogSend(req, res) {
  const type = req.params.type === 'series' ? 'series' : 'movie';
  const catalogId = String(req._catalogId || '').replace(/\.json$/i, '');
  const dash = catalogId.indexOf('-');
  const providerId = dash > 0 ? catalogId.slice(0, dash) : catalogId;
  const kind = dash > 0 ? catalogId.slice(dash + 1) : '';
  const p = providers[providerId];
  if (!p) return res.json({ metas: [] });

  const extra = req._extra || {};

  const key = `cat:${providerId}:${kind}:${type}:${extra.search || ''}|${extra.genre || ''}|${extra.skip || 0}`;
  const metas = await cached(key, 10 * 60 * 1000, () => p.listCatalog(kind, extra));
  const filtered = (metas || [])
    .filter((m) => m && m.id)
    .filter((m) => !m.type || m.type === type);
  if (process.env.DEBUG) console.log('[catalog] raw:', (metas || []).length, '-> filtered:', filtered.length);
  res.json({ metas: filtered, cacheMaxAge: 600 });
}

// /meta/series/kk_slug.json
router.get('/meta/:type/:id.json', async (req, res) => {
  const type = req.params.type === 'series' ? 'series' : 'movie';
  const parsed = parseId(req.params.id);
  if (!parsed) return res.status(404).json({ err: 'not found' });

  if (parsed.provider) {
    const d = await cached(`meta:${parsed.provider.id}:${parsed.slug}`, 30 * 60 * 1000, () =>
      parsed.provider.detail(parsed.slug)
    );
    if (!d) return res.status(404).json({ err: 'not found' });
    const legacySeries = req.query.web !== '1' && type === 'series' && d.type !== 'series';
    const meta = parsed.provider.buildMeta(legacySeries ? { ...d, type: 'series' } : d, { withVideos: true });
    const result = req.query.web === '1' && meta.type === 'series'
      ? await withEpisodeArtwork(meta, d.imdbId)
      : meta;
    return res.json({ meta: result, cacheMaxAge: 1800 });
  }

  // IMDb ID -> trả nguyên meta Cinemeta (dùng khi app chưa có Cinemeta)
  const raw = await cached(`cinemetaRaw:${type}:${parsed.imdbId}`, 6 * 3600 * 1000, () =>
    getJson(`${CONFIG.cinemetaUrl}/meta/${type}/${parsed.imdbId}.json`)
  );
  if (raw && raw.meta) return res.json({ meta: raw.meta, cacheMaxAge: 1800 });
  res.status(404).json({ err: 'not found' });
});

module.exports = router;
