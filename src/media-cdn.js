'use strict';

function httpsOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.href === `${url.origin}/`) return url.origin;
  } catch { /* CDN configuration is optional. */ }
}

function cdnVideoUrl(value, sourceOrigin, cdnOrigin) {
  const source = httpsOrigin(sourceOrigin);
  const cdn = httpsOrigin(cdnOrigin);
  if (!source || !cdn || source === cdn || !value) return;
  try {
    const url = new URL(value);
    // Only public media on the configured, owned origin may be copied to the CDN.
    if (url.origin !== source || url.search || url.username || url.password || !/\.(m3u8|mp4|webm)$/i.test(url.pathname)) return;
    return `${cdn}${url.pathname}`;
  } catch { /* Keep the stream's original delivery path. */ }
}

module.exports = { cdnVideoUrl };
