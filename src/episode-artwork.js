'use strict';

const { CONFIG } = require('./config');
const { cached, getJson } = require('./utils');

async function withEpisodeArtwork(meta, imdbId) {
  if (!/^tt\d+$/.test(imdbId || '')) return meta;
  const versions = meta.audioVersions || [];
  const videos = [...(meta.videos || []), ...versions.flatMap(version => version.videos)];
  if (!videos.some(video => !video.thumbnail)) return meta;

  const data = await cached(`episode-artwork:${imdbId}`, 6 * 3600 * 1000, () =>
    getJson(`${CONFIG.cinemetaUrl}/meta/series/${imdbId}.json`, { timeout: 2500 }));
  if (!Array.isArray(data?.meta?.videos)) return meta;

  const thumbnails = new Map();
  for (const video of data.meta.videos) {
    if (!/^https?:\/\//i.test(video?.thumbnail || '')) continue;
    thumbnails.set(`${video.season}:${video.episode}`, video.thumbnail);
  }

  const enrich = video => {
    const localSeason = Number(video.season) || 1;
    // Provider IDs number episodes within each part as season 1.
    const season = localSeason === 1 ? Number(meta.season) || 1 : localSeason;
    const thumbnail = video.thumbnail || thumbnails.get(`${season}:${video.episode}`);
    return thumbnail ? { ...video, thumbnail } : video;
  };
  return {
    ...meta,
    videos: meta.videos?.map(enrich),
    audioVersions: versions.map(version => ({ ...version, videos: version.videos.map(enrich) }))
  };
}

module.exports = { withEpisodeArtwork };
