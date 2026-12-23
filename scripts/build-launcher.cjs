'use strict';
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const output = path.join(root, 'dist', 'launcher');
mkdirSync(output, { recursive: true });
const source = name => readFileSync(path.join(root, 'src', name), 'utf8');
writeFileSync(path.join(output, 'index.html'), '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CPMV Play</title><body>' +
  source('startup-fragment.html').replace('id="cpmv-startup"', 'id="cpmv-startup" data-launcher="true"') + '<script>' + source('startup.js') + '</script></body></html>');
