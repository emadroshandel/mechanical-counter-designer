// Build: bundle src/main.js (+ three.js) into ONE self-contained, offline-capable HTML file.
// Output: ./index.html (served by GitHub Pages) and dist/MechanicalCounterDesigner.html (download copy).
import { build } from 'esbuild';
import fs from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020', legalComments: 'none', loader: { '.wasm': 'binary' }, external: ['node:module'] });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// IBM Plex Sans / Mono (SIL OFL 1.1) embedded so the single file stays offline-capable
const F = (pkg, w) => fs.readFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-latin-${w}-normal.woff2`).toString('base64');
const face = (fam, pkg, w) => `@font-face{font-family:"${fam}";font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${F(pkg, w)}) format("woff2")}`;
const fonts = [400, 500, 600, 700].map(w => face('Plex Sans', 'ibm-plex-sans', w)).join('') + [500, 600].map(w => face('Plex Mono', 'ibm-plex-mono', w)).join('');
const html = fs.readFileSync('src/index.html', 'utf8').replace('/*FONTS*/', () => fonts).replace('<!--APP-->', () => `<script>${js}</script>`);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('index.html', html);
fs.writeFileSync('dist/MechanicalCounterDesigner.html', html);
console.log('index.html', (html.length / 1024).toFixed(0), 'KB');
