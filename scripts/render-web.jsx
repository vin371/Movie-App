import React from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { Shell } from '../src/web-shell';

export * from '../src/web-ui';

export function renderShell() {
  return renderToString(<Shell />);
}

export function brandIcon({ maskable = false } = {}) {
  return renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
      <defs><linearGradient id="cpmv" x2="1" y2="1">
        <stop stopColor="#4e276c" /><stop offset="1" stopColor="#1c1029" />
      </linearGradient></defs>
      <rect width="64" height="64" rx={maskable ? 0 : 16} fill="url(#cpmv)" />
      <path d="M43 20 C33 11 17 18 17 32 C17 46 33 53 43 44" fill="none" stroke="#d8bdff" strokeWidth="5" strokeLinecap="round" />
      <path d="M33 23 L48 32 L33 41 Z" fill="#fcf5ff" stroke="#fcf5ff" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}
