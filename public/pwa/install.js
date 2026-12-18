'use strict';

// Keep PWA support without taking over the browser's own install menu.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
