import { readFileSync } from 'node:fs'; import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { PIECE, pack } from './pack.js';
import { licence, lists, words } from './lists.js';
const at = (p) => resolve(import.meta.dirname, p);
// The word lists (see lists.js), the model the game plays with, and the engine that runs it. To ship a new one, point these at the new exports: the address changes with the contents, so every player gets it, and only what changed is downloaded again.
const BRAIN = { 'words.txt': words, 'engine.wasm': 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', 'model.onnx': '../latest_model.onnx', 'imagine.onnx': '../latest_imagine.onnx' };
const { list, pieces } = pack(Object.fromEntries(Object.entries(BRAIN).map(([k, p]) => [k, Buffer.isBuffer(p) ? p : readFileSync(at(p))]))); export const define = { __BRAIN__: JSON.stringify({ list, piece: PIECE }), __LISTS__: JSON.stringify(lists) }, brain = {
  name: 'brain',
  configureServer(s) { s.middlewares.use((q, r, next) => { if (q.url === '/word-lists.txt') return r.end(ABOUT); const f = pieces[q.url.split('?')[0].slice(1)]; if (!f) return next(); r.setHeader('Content-Length', f.length); r.end(f); }); },
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'word-lists.txt', source: ABOUT }); for (const k in pieces) this.emitFile({ type: 'asset', fileName: k, source: pieces[k] }); },
};
const ABOUT = `The word lists in Subzero\n\n${lists.map((l) => `${l.name}, ${l.size.toLocaleString('en')} words. ${l.says}`).join('\n')}\n\nEveryday and International were made from the English Speller Database, with most abbreviations and slurs taken out.\nIts own notice follows.\n\n${licence}`;
// these two let the browser give Subzero more than one processor core; the live host has to send them too
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
// Vercel Web Analytics: counts visits, without cookies. Only in what Vercel itself builds, so trying the site out at home is never counted. It has to be enabled in the project's Analytics tab
const COUNT = process.env.VERCEL ? '<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script><script defer src="/_vercel/insights/script.js"></script>\n' : '';
// The site's own address, used in everything search engines and share previews read. When you get a domain, change it here only.
const SITE = 'https://subzero-ruddy.vercel.app', PAGES = ['/', '/play/'], found = {
  name: 'found', transformIndexHtml: (html) => html.replaceAll('%SITE%', SITE).replace('</head>', COUNT + '</head>'),
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n` });
    this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n` });
  },
};
// Every px size in the stylesheets grows with the screen (src/unit.css says by how much). Hairlines stay hairlines, and breakpoints stay where they are.
const grow = { postcssPlugin: 'grow', Declaration(d) {
  if (d.grown || d.prop === '--px' || ['property', 'font-face'].includes(d.parent.parent?.name) || ['property', 'font-face'].includes(d.parent.name) || !d.value.includes('px') || d.value.includes('data:')) return; d.grown = true;
  d.value = d.value.replace(/(?<![\w#.-])(-?)(\d*\.?\d+)px\b/g, (all, minus, n) => (+n < 2 ? all : `calc(${minus}${n} * var(--px))`));
} };
export default {
  css: { postcss: { plugins: [grow] } },
  plugins: [react(), brain, found], define,
  server: { headers }, preview: { headers }, worker: { format: 'es' }, optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { rollupOptions: { input: { main: at('index.html'), play: at('play/index.html') } } },
};
