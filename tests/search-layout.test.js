'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const src = name => fs.readFileSync(path.join(__dirname, '..', 'src', name), 'utf8');

test('desktop results keep the header search and hide the duplicate page control', () => {
  const css = src('mobile-app.css');
  assert.ok(!css.includes('#cpmv-shell[data-screen="search"] .desktop-search { display: none; }'));
  assert.ok(css.includes('.search-page .search-control { display: none; }'));
  const form = src('web-shell.jsx').split('id="site-search"')[1].split('</form>')[0];
  for (const action of ['search-clear', 'voice-search']) assert.ok(form.includes('data-action="' + action + '"'));
});

test('results reuse the catalogue grid on desktop and use two columns on phones', () => {
  const css = src('mobile-app.css');
  assert.ok(!css.includes('.search-results-grid .card {'));
  assert.ok(css.split('@media (max-width: 720px)').some(s => s.includes('.search-results-grid { grid-template-columns: repeat(2,')));
  assert.ok(src('web-ui.jsx').includes('className="search-toolbar"'));
});
