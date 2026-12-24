// only for the speed test: node_modules/.bin/vite --config brain-test/vite.config.js
import { brain, define } from '../vite.config.js';
export default { plugins: [brain], define, root: import.meta.dirname, publicDir: false, server: { port: 5199, strictPort: true, fs: { allow: ['..'] }, headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } }, optimizeDeps: { exclude: ['onnxruntime-web'] }, worker: { format: 'es' } };
