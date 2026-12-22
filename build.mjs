import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const manifestUrl = new URL('./src/manifest.json', import.meta.url);
const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
const icon = await readFile(new URL(manifest.icons[32], manifestUrl), 'base64');
const release = 'https://github.com/khaled-0/convopin/releases/latest/download';
const metadata = `// ==UserScript==
// @name         ${manifest.name}
// @author       ${manifest.author}
// @namespace    convopin
// @updateURL    ${release}/convopin.meta.js
// @downloadURL  ${release}/convopin.user.js
// @version      ${manifest.version}
// @description  ${manifest.description}
// @icon         data:image/png;base64,${icon}
// @match        ${manifest.content_scripts[0].matches[0]}
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// @noframes
// ==/UserScript==`;

const options = { bundle: true, minify: true, target: ['chrome120', 'firefox128'], loader: { '.css': 'text' } };
await Promise.all([
  build({ ...options, entryPoints: ['src/updates.ts'], outfile: 'dist/chromium/updates.js' }),
  build({ ...options, entryPoints: ['src/extension.ts'], outfile: 'dist/chromium/convopin.js' }),
  build({ ...options, entryPoints: ['src/userscript.ts'], outfile: 'dist/convopin.user.js', banner: { js: metadata } }),
]);
await mkdir('dist/firefox', { recursive: true });
const firefox = { ...manifest, background: { scripts: ['updates.js'] }, browser_specific_settings: {
  gecko: { id: 'convopin@khaled-0', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } },
  gecko_android: { strict_min_version: '142.0' },
} };
await Promise.all([
  writeFile('dist/convopin.meta.js', metadata + '\n'),
  cp('dist/chromium/updates.js', 'dist/firefox/updates.js'),
  writeFile('dist/chromium/manifest.json', JSON.stringify(manifest, null, 2)),
  writeFile('dist/firefox/manifest.json', JSON.stringify(firefox, null, 2)),
  writeFile('dist/firefox/convopin.js', await readFile('dist/chromium/convopin.js')),
  cp('src/icons', 'dist/chromium/icons', { recursive: true }),
  cp('src/icons', 'dist/firefox/icons', { recursive: true }),
]);
