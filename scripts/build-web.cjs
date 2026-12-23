'use strict';

const { copyFileSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { Resvg } = require('@resvg/resvg-js');

const root = path.join(__dirname, '..');
const output = path.join(root, 'dist', 'web');
const serverRenderer = path.join(root, 'dist', 'render-web.cjs');
const source = name => path.join(root, 'src', name);
const common = {
  bundle: true,
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: { 'react-native': 'react-native-web' },
  mainFields: ['module', 'main'],
  resolveExtensions: ['.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json']
};

mkdirSync(output, { recursive: true });
buildSync({
  ...common,
  entryPoints: [path.join(__dirname, 'render-web.jsx')],
  platform: 'node',
  outfile: serverRenderer,
  external: ['react', 'react-dom', 'react-dom/server']
});
buildSync({
  ...common,
  entryPoints: [source('web-entry.jsx')],
  platform: 'browser',
  target: 'chrome80',
  outfile: path.join(output, 'mobile-app.js')
});

const { renderShell, brandIcon } = require(serverRenderer);
const html = readFileSync(source('mobile-app.html'), 'utf8');
const splash = readFileSync(source('startup-fragment.html'), 'utf8');
const startupScript = '<script>' + readFileSync(source('startup.js'), 'utf8') + '</script>';
writeFileSync(path.join(output, 'mobile-app.html'), html
  .replace('<!-- app-shell -->', () => renderShell())
  .replace('<!-- startup-fragment -->', () => splash)
  .replace('<!-- startup-script -->', () => startupScript));
require('./build-launcher.cjs');
copyFileSync(source('mobile-app.css'), path.join(output, 'mobile-app.css'));
const iconDirectory = path.join(output, 'pwa');
mkdirSync(iconDirectory, { recursive: true });
writeFileSync(path.join(output, 'favicon.svg'), brandIcon());
for (const [file, width, maskable] of [
  ['cpmv-180.png', 180, true], ['cpmv-192.png', 192, false],
  ['cpmv-512.png', 512, false], ['cpmv-maskable-512.png', 512, true]
]) {
  const renderer = new Resvg(brandIcon({ maskable }), { fitTo: { mode: 'width', value: width } });
  writeFileSync(path.join(iconDirectory, file), renderer.render().asPng());
}
console.log('Built CPMV Play React UI with Gluestack Button, Pressable and Icon.');
