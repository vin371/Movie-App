'use strict';

const { CONFIG } = require('./config');
const { cached, getJson } = require('./utils');

function day(value) {
  if (typeof value !== 'string') return undefined;
  const date = value.match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/)?.[1];
  if (!date) return undefined;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date ? date : undefined;
}

function names(value) {
  const entries = Array.isArray(value) ? value : [value];
  return [...new Set(entries.filter(entry => typeof entry === 'string').map(entry => entry.trim())
    .filter(entry => entry && !/^(?:đang cập nhật|cập nhật|unknown|n\/a|none|\?|-)$/i.test(entry)))];
}

function movieInfo(local, catalog = {}) {
  const preferred = field => {
    const entries = names(local[field]);
    return entries.length ? entries : names(catalog[field]);
  };
  const sourceDay = day(local.released);
  const released = sourceDay || day(catalog.released);
  const rating = Number(catalog.imdbRating);
  return {
    released,
    releaseSource: released && (sourceDay ? 'provider' : 'IMDb'),
    seriesPremiere: local.type === 'series' && Number(local.season) > 1 && !!released && !sourceDay,
    director: preferred('director'),
    writer: preferred('writer'),
    cast: preferred('cast'),
    country: preferred('country'),
    genres: preferred('genres'),
    imdbRating: rating > 0 && rating <= 10 ? rating : undefined
  };
}

async function loadMovieInfo(local, id) {
  const imdb = local.imdbId || id;
  if (typeof imdb !== 'string' || !/^tt\d+$/.test(imdb)) return movieInfo(local);
  const type = local.type === 'series' ? 'series' : 'movie';
  const response = await cached(`movie-info:${type}:${imdb}`, 6 * 3600 * 1000,
    () => getJson(`${CONFIG.cinemetaUrl}/meta/${type}/${imdb}.json`, { timeout: 3000 }));
  return { ...movieInfo(local, response?.meta), imdbId: imdb };
}

module.exports = { loadMovieInfo, movieInfo };
