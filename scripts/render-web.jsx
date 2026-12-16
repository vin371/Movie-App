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
      <rect width="64" height="64" rx={maskable ? 0 : 16} fill="#1a1920" />
      <path d="M43 20 C33 11 17 18 17 32 C17 46 33 53 43 44" fill="none" stroke="#b9a3f5" strokeWidth="5" strokeLinecap="round" />
      <path d="M33 23 L48 32 L33 41 Z" fill="#f4f2f7" stroke="#f4f2f7" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}
