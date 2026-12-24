import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs'; import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
const at = (p) => resolve(import.meta.dirname, p);
// The model the game plays with. To ship a new one, point these at the new exports: the address changes with the contents, so every player gets it.
const BRAIN = { 'words.txt': '../twl15.txt', 'model.onnx': '../latest_model.onnx', 'imagine.onnx': '../latest_imagine.onnx' };
const data = Object.fromEntries(Object.entries(BRAIN).map(([k, p]) => [k, readFileSync(at(p))])), hash = createHash('sha1'); Object.values(data).forEach((b) => hash.update(b));
const dir = `brain/${hash.digest('hex').slice(0, 10)}/`, brain = {
  name: 'brain',
  configureServer(s) { s.middlewares.use((q, r, next) => { const f = data[q.url.split('?')[0].replace('/' + dir, '')]; if (!f) return next(); r.setHeader('Content-Length', f.length); r.end(f); }); },
  generateBundle() { for (const k in data) this.emitFile({ type: 'asset', fileName: dir + k, source: data[k] }); },
};
// these two let the browser give Subzero more than one processor core; the live host has to send them too
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
export default {
  plugins: [react(), brain], define: { __BRAIN__: JSON.stringify({ dir: '/' + dir, size: Object.fromEntries(Object.entries(data).map(([k, b]) => [k, b.length])) }) },
  server: { headers }, preview: { headers }, worker: { format: 'es' }, optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { rollupOptions: { input: { main: at('index.html'), play: at('play/index.html') } } },
};
