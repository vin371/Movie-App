'use strict';
const { getJson } = require('./utils');
const TTL = 6 * 3600 * 1000;
const PLAYING_TTL = 20 * 60 * 1000;
const PLAYING_MAX_STALE = 24 * 3600 * 1000;
const PLAYING_MAX_PAGES = 10;
const image = path => typeof path === 'string' && /^\/[A-Za-z0-9_.-]+$/.test(path) ? 'https://image.tmdb.org/t/p/w500' + path : undefined;
const vietnamDate = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());
function selectTrailer(videos, originalLanguage) {
  const candidates = (Array.isArray(videos) ? videos : []).filter(v => v && v.official === true && v.type === 'Trailer' && v.site === 'YouTube' && typeof v.key === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v.key));
  return (candidates.find(v => v.iso_639_1 === 'vi') || candidates.find(v => v.iso_639_1 === originalLanguage) || candidates.find(v => v.iso_639_1 === 'en') || candidates[0])?.key || null;
}
function toMovie(m) {
  return {id: 'tmdb_' + m.id, type:'movie', cinema:true, name:m.title || m.original_title, originalName:m.original_title,
    poster:image(m.poster_path), background:image(m.backdrop_path), description:m.overview, year:m.release_date?.slice(0,4), released:m.release_date,
    popularity:Number(m.popularity) || 0, releaseInfo:m.release_date?.split('-').reverse().join('/')};
}
const MAX_CINEMA_WEEKS = 52;
function weekRange(date, offset) {
  const today = new Date(date + 'T00:00:00Z');
  const monday = new Date(today);
  monday.setUTCDate(today.getUTCDate() - (today.getUTCDay() + 6) % 7 - offset * 7);
  const end = new Date(monday);
  end.setUTCDate(monday.getUTCDate() + 6);
  const iso = day => day.toISOString().slice(0, 10);
  return { start: iso(monday), end: iso(end > today ? today : end) };
}

function createCinema({token=process.env.TMDB_ACCESS_TOKEN, today=vietnamDate, request=getJson}={}) {
  const cache = new Map();
  const pending = new Map();
  async function load(key, fn, ttl = TTL) {
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    if (pending.has(key)) return pending.get(key);
    const promise = Promise.resolve().then(fn).then(value=>{
      if(value !== null) {
        if(cache.size >= 200) cache.delete(cache.keys().next().value);
        cache.set(key,{value,expires:Date.now()+ttl});
      }
      return value;
    }).catch(()=>null).finally(()=>pending.delete(key));
    pending.set(key,promise);
    return promise;
  }
  const query = (path, params) => request('https://api.themoviedb.org/3'+path+'?'+new URLSearchParams(params), {
    headers:{Authorization:'Bearer '+token}, timeout:2300
  });
  async function list() {
    if (!token) return [];
    const date=today();
    const key = 'list:VN';
    const movies = await load(key, async () => {
      const playing = page => query('/movie/now_playing', { language: 'vi-VN', region: 'VN', page: String(page) });
      const first = await playing(1);
      if (!Array.isArray(first?.results)) return null;
      const totalPages = Math.max(1, Math.min(PLAYING_MAX_PAGES, Number(first.total_pages) || 1));
      const rest = await Promise.all(Array.from({ length: totalPages - 1 }, (_, index) => playing(index + 2)));
      if (rest.some(page => !Array.isArray(page?.results))) return null;
      const items = [first, ...rest].flatMap(page => page.results).filter(movie => Number.isSafeInteger(movie?.id)
        && movie.id > 0 && !movie.adult && (movie.title || movie.original_title)
        && /^\d{4}-\d{2}-\d{2}$/.test(movie.release_date) && movie.release_date <= date);
      return [...new Map(items.map(movie => [movie.id, toMovie(movie)])).values()]
        .sort((a, b) => b.released.localeCompare(a.released) || b.popularity - a.popularity);
    }, PLAYING_TTL);
    if (movies) return movies;
    const lastGood = cache.get(key);
    return lastGood && Date.now() - lastGood.expires < PLAYING_MAX_STALE ? lastGood.value : [];
  }
  async function week(offset, page) {
    if (!token) return null;
    const { start, end } = weekRange(today(), offset);
    return load(`week:${start}:${end}:${page}`, async () => {
      const data = await query('/discover/movie', {
        language: 'vi-VN', region: 'VN', include_adult: 'false',
        with_release_type: '3|2', sort_by: 'release_date.desc',
        'release_date.gte': start, 'release_date.lte': end, page: String(page)
      });
      if (!Array.isArray(data?.results)) return null;
      const movies = data.results.filter(movie => Number.isSafeInteger(movie?.id) && movie.id > 0
        && !movie.adult && (movie.title || movie.original_title)
        && /^\d{4}-\d{2}-\d{2}$/.test(movie.release_date) && movie.release_date >= start && movie.release_date <= end);
      const items = [...new Map(movies.map(movie => [movie.id, toMovie(movie)])).values()]
        .sort((a, b) => b.released.localeCompare(a.released) || b.popularity - a.popularity);
      const next = page < Math.min(500, Number(data.total_pages) || 1)
        ? { week: offset, page: page + 1 }
        : offset + 1 < MAX_CINEMA_WEEKS ? { week: offset + 1, page: 1 } : null;
      return { items, start, end, next };
    });
  }
  async function detail(id) {
    if (!token || !/^\d{1,10}$/.test(String(id))) return null;
    return load('detail:'+id,async()=>{
      const m=await query('/movie/'+id,{language:'vi-VN',append_to_response:'videos,external_ids,release_dates',include_video_language:'vi,en'});
      if (!m || m.adult || m.id!==Number(id) || !m.title) return null;
      let videos=Array.isArray(m.videos?.results) ? m.videos.results : [];
      let trailerUnavailable = !Array.isArray(m.videos?.results);
      if (!selectTrailer(videos,m.original_language) || !videos.some(v=>v.iso_639_1==='vi'&&selectTrailer([v]))) {
        const languages = [...new Set(['vi-VN', m.original_language || 'en-US', 'en-US'])];
        const extra = await Promise.all(languages.map(language => query('/movie/'+id+'/videos', { language }).catch(() => null)));
        videos = [...videos, ...extra.flatMap(result => Array.isArray(result?.results) ? result.results : [])];
        trailerUnavailable = extra.some(result => !Array.isArray(result?.results));
      }
      const local=m.release_dates?.results?.find(x=>x.iso_3166_1==='VN')?.release_dates?.filter(x=>[2,3].includes(x.type)&&x.release_date)?.map(x=>x.release_date.slice(0,10)).sort()[0];
      return {...toMovie(m),released:local||m.release_date,genres:(m.genres||[]).map(g=>g.name),runtime:m.runtime?m.runtime+' phút':undefined,
        imdbId:m.external_ids?.imdb_id||m.imdb_id, trailerId:selectTrailer(videos,m.original_language), trailerUnavailable};
    });
  }
  return {list,week,detail};
}
async function matchOnline(movie, providers) {
  if (!/^tt\d+$/.test(movie?.imdbId || '')) return null;
  const hits=await Promise.allSettled(providers.map(async p=>{
    for(const name of new Set([movie.name,movie.originalName].filter(Boolean))) {
      const candidates=await p.search(name);
      const exact=(candidates||[]).find(x=>x.type==='movie'&&x.imdbId===movie.imdbId&&x.slug);
      if(!exact) continue;
      const sources=await p.streamsFromSlug(exact.slug,'movie',1,1);
      if(sources?.some(s=>/^https?:\/\//.test(s.url||s.externalUrl||''))) return p.prefix+exact.slug;
    }
    return null;
  }));
  return hits.find(r=>r.status==='fulfilled'&&r.value)?.value||null;
}
module.exports={createCinema,selectTrailer,matchOnline,MAX_CINEMA_WEEKS};
