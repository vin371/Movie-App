'use strict';

const validId = value => typeof value === 'string' && value.length <= 220 && /^[\p{L}\p{N}_:-]+$/u.test(value);
const validType = value => value === 'movie' || value === 'series';

function readShareLink(search) {
  const params = new URLSearchParams(search);
  const type = params.get('type'), id = params.get('title'), episode = params.get('episode');
  if (!validType(type) || !validId(id) || (episode && !validId(episode))) return null;
  return { type, id, episode: episode || null };
}

function makeShareLink(location, movie, episode) {
  if (!validType(movie?.type) || !validId(movie?.id)) return '';
  const url = new URL(location);
  url.pathname = url.pathname === '/web' ? '/web' : '/app';
  url.hash = '';
  url.search = '';
  url.searchParams.set('type', movie.type);
  url.searchParams.set('title', movie.id);
  if (validId(episode) && episode !== movie.id) url.searchParams.set('episode', episode);
  return url.href;
}

function playbackIssue(error, online) {
  if (online === false) return 'offline';
  if (error?.status >= 500 || error?.status === 429) return 'server';
  if (error && !error.status) return 'connection';
  return 'source';
}

function formatReport(movie, episode, source, issue) {
  const clean = value => String(value || '').replace(/https?:\/\/\S+/gi, '[URL removed]').replace(/\s+/g, ' ').trim().slice(0, 160);
  const fields = [
    ['Phim', movie?.name], ['Mã phim', movie?.id], ['Tập', episode?.title || episode?.episode || episode?.id],
    ['Nguồn', source?.name], ['Trạng thái', issue]
  ].filter(([, value]) => value).map(([label, value]) => label + ': ' + clean(value));
  return ['CPMV Play — Báo lỗi', ...fields, '', 'Mô tả lỗi:'].join('\n');
}

module.exports = { makeShareLink, readShareLink, playbackIssue, formatReport };
