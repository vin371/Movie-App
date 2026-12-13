'use strict';

const MIN_QUERY_LENGTH = 2;

function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFD')
    .replace(/\p{M}+/gu, '').replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function grams(term) {
  const text = `^${term}$`;
  const parts = new Set();
  for (let i = 0; i < text.length - 1; i++) parts.add(text.slice(i, i + 2));
  return parts;
}

// Adjacent transpositions count as one edit, as do insertions, deletions and substitutions.
function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  let beforePrevious;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
      }
    }
    beforePrevious = previous;
    previous = row;
  }
  return previous[b.length];
}

function addToPosting(index, key, value) {
  if (!index.has(key)) index.set(key, new Set());
  index.get(key).add(value);
}

class MovieIndex {
  constructor() {
    this.movies = new Map();
    this.postings = new Map();
    this.prefixes = new Map();
    this.ngrams = new Map();
    this.length = 0;
  }

  add(movie) {
    if (!movie?.id || !movie.name) return;
    const alternateNames = Array.isArray(movie.alternateNames) ? movie.alternateNames : [];
    const titles = [...new Set([movie.name, movie.originalName, ...alternateNames].filter(value => typeof value === 'string').map(normalize).filter(Boolean))];
    if (!titles.length) return;
    const previous = this.movies.get(movie.id);
    if (previous?.titles.join('|') === titles.join('|')) {
      previous.movie = { ...previous.movie, ...movie };
      return;
    }
    if (previous) {
      this.length -= previous.length;
      for (const term of previous.frequency.keys()) this.postings.get(term).delete(movie.id);
    }
    const frequency = new Map();
    for (const title of titles) {
      const counts = new Map();
      for (const term of title.split(' ').filter(term => term.length <= 36)) counts.set(term, (counts.get(term) || 0) + 1);
      for (const [term, count] of counts) frequency.set(term, Math.max(frequency.get(term) || 0, count));
    }
    const length = titles[0].split(' ').length;
    this.length += length;
    this.movies.set(movie.id, { movie, titles, frequency, length });
    for (const [term, count] of frequency) {
      if (!this.postings.has(term)) {
        this.postings.set(term, new Map());
        for (let i = 2; i <= Math.min(5, term.length); i++) addToPosting(this.prefixes, term.slice(0, i), term);
        for (const gram of grams(term)) addToPosting(this.ngrams, gram, term);
      }
      this.postings.get(term).set(movie.id, count);
    }
  }

  expand(term) {
    const matches = new Map([[term, 1]]);
    if (term.length < 2 || /^\d+$/.test(term)) return matches;
    const prefixes = this.prefixes.get(term.slice(0, 5)) || [];
    for (const word of prefixes) {
      if (word !== term && word.startsWith(term)) {
        matches.set(word, term.length <= 3 || word.length <= term.length + 2 ? 0.68 : 0.36);
      }
    }
    if (term.length < 3) return matches;
    const counts = new Map();
    for (const gram of grams(term)) {
      for (const word of this.ngrams.get(gram) || []) counts.set(word, (counts.get(word) || 0) + 1);
    }
    const maxEdits = term.length >= 7 ? 2 : 1;
    const candidates = [...counts].filter(([word]) => !matches.has(word) && Math.abs(word.length - term.length) <= maxEdits);
    candidates.sort(([a, aHits], [b, bHits]) => bHits - aHits || Math.abs(a.length - term.length) - Math.abs(b.length - term.length));
    for (const [word] of candidates.slice(0, 150)) {
      const distance = editDistance(term, word);
      if (distance > maxEdits) continue;
      let weight = distance === 1 ? 0.55 : 0.30;
      if (word[0] !== term[0]) weight *= 0.67;
      if (word.length < term.length) weight *= 0.75;
      matches.set(word, weight);
    }
    return matches;
  }

  rank(query) {
    const terms = [...new Set(query.split(' '))].slice(0, 16);
    const averageLength = this.length / this.movies.size || 1;
    const matchesByTerm = terms.map(term => {
      const hits = new Map();
      for (const [word, weight] of this.expand(term)) {
        const posting = this.postings.get(word);
        if (!posting?.size) continue;
        const idf = Math.log1p((this.movies.size - posting.size + 0.5) / (posting.size + 0.5));
        for (const [id, count] of posting) {
          const length = this.movies.get(id).length;
          const score = weight * idf * (count * 2.2) / (count + 1.2 * (0.25 + 0.75 * length / averageLength));
          const existing = hits.get(id);
          if (!existing || weight > existing.weight || (weight === existing.weight && score > existing.score)) {
            hits.set(id, { score, weight });
          }
        }
      }
      return hits;
    }).sort((a, b) => a.size - b.size);

    const results = [];
    for (const id of matchesByTerm[0]?.keys() || []) {
      const hits = matchesByTerm.map(posting => posting.get(id));
      if (hits.some(hit => !hit)) continue;
      const { movie, titles } = this.movies.get(id);
      const exact = titles.includes(query);
      const phrase = titles.some(title => ` ${title} `.includes(` ${query} `));
      const prefix = titles.some(title => {
        if (!title.startsWith(query)) return false;
        const suffix = title.slice(query.length).split(' ', 1)[0];
        return query.length <= 3 || suffix.length <= 2;
      });
      const weight = hits.reduce((sum, hit) => sum + hit.weight, 0) / terms.length;
      const relevance = hits.reduce((sum, hit) => sum + hit.score, 0);
      const score = (exact ? 60 : 0) + (phrase ? 16 : 0) + (prefix ? 9 : 0) + weight * 30 + relevance;
      results.push({ movie, score, exact, corrected: !titles.some(title => title.startsWith(query)) && hits.some(hit => hit.weight < 0.6) });
    }
    return results.sort((a, b) => b.score - a.score || Number(b.movie.year || 0) - Number(a.movie.year || 0) || a.movie.id.localeCompare(b.movie.id));
  }
}

function distinctResults(results, limit = 42) {
  const seen = new Map();
  const items = [];
  for (const result of results) {
    const { movie } = result;
    const key = `${movie.type}|${normalize(movie.originalName || movie.name)}|${movie.year || ''}|${movie.season || ''}`;
    const legacyKey = `${movie.type}|${normalize(movie.name)}|${movie.year || ''}|${movie.season || ''}`;
    const aliases = [key, legacyKey];
    if (movie.type === 'movie' && /^tt\d+$/.test(movie.imdbId)) aliases.push(movie.imdbId);
    if (aliases.some(alias => seen.has(alias) && seen.get(alias) !== movie.id)) continue;
    for (const alias of aliases) seen.set(alias, movie.id);
    items.push(result);
    if (items.length === limit) break;
  }
  return items;
}

function createMovieSearch(providers) {
  const index = new MovieIndex();
  const primary = providers.kkphim;
  const pending = new Map();
  // Bound the demand-driven portion. The archive contains approximately 31,000 independent film/series entries.
  const indexLimit = 50000;
  const kinds = ['phim-le', 'phim-bo', 'hoat-hinh'];
  const nextPage = new Map(kinds.map(kind => [kind, 1]));
  let refreshAfter = 0;

  function indexMovies(movies) {
    for (const movie of movies) if (index.movies.size < indexLimit || index.movies.has(movie.id)) index.add(movie);
  }

  async function warm() {
    if (!primary) return;
    if (Date.now() >= refreshAfter) {
      refreshAfter = Date.now() + 20 * 60 * 1000;
      await Promise.all(kinds.map(async kind => {
        for (let page = 1; page <= 4; page++) {
          const result = await primary.searchPage(kind, page);
          if (!result) break;
          indexMovies(result.metas);
          if (page >= result.pages) break;
        }
      }));
    }
    await Promise.all(kinds.map(async kind => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const page = nextPage.get(kind);
        if (page === null) break;
        const result = await primary.searchPage(kind, page, true);
        if (!result) break;
        indexMovies(result.metas);
        nextPage.set(kind, page >= result.pages ? null : page + 1);
      }
    }));
  }

  function start() {
    const tick = async () => {
      try { await warm(); } catch (error) { console.warn('[search] Catalog refresh failed:', error.message); }
      setTimeout(tick, 60000).unref();
    };
    void tick();
  }

  async function search(rawQuery) {
    const query = normalize(rawQuery);
    if (query.length < MIN_QUERY_LENGTH) return { items: [] };
    let results = index.rank(query);
    if (!results[0]?.exact && query.length >= 3) {
      let request = pending.get(query);
      if (!request && pending.size < 8) {
        // Search the source catalogs as the archive fills. Rare words can recover a title with a typo elsewhere.
        const anchors = [...new Set(query.split(' ').filter(word => word.length >= 4 && !/^\d+$/.test(word)))];
        anchors.sort((a, b) => (index.postings.get(a)?.size || Infinity) - (index.postings.get(b)?.size || Infinity) || b.length - a.length);
        const jobs = Object.values(providers).map(provider => [provider, rawQuery]);
        if (primary) {
          const probes = anchors.slice(0, 2).filter(word => word !== query);
          if (probes.length < 2 && anchors[0]?.length >= 5) probes.push(anchors[0].slice(0, Math.max(3, anchors[0].length - 2)));
          jobs.push(...probes.map(word => [primary, word]));
        }
        request = Promise.allSettled(jobs.map(async ([provider, term]) => {
          const hits = await provider.search(term);
          indexMovies((hits || []).filter(movie => movie?.slug).map(movie => provider.toMeta(movie)));
        })).finally(() => pending.delete(query));
        pending.set(query, request);
      }
      if (request) {
        let timer;
        await Promise.race([request, new Promise(resolve => { timer = setTimeout(resolve, 2400).unref(); })]);
        clearTimeout(timer);
        results = index.rank(query);
      }
    }
    const ranked = distinctResults(results);
    return { items: ranked.map(({ movie }) => movie), suggestion: ranked[0]?.corrected ? ranked[0].movie.name : undefined };
  }

  return { search, start };
}

module.exports = { createMovieSearch, MovieIndex, normalize };
