// Fetches the packed files (see pack.js) piece by piece. Whatever has arrived stays on the device, so the next visit, or the next try, carries on from there.
const BOX = 'subzero-pieces', AT_ONCE = 4, QUIET = 12000; // a request that has gone silent this long is dropped and asked for again
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), within = (p, ms) => Promise.race([p, sleep(ms).then(() => { throw new Error('too slow'); })]);
/** list and piece size come from the build. tell({ k, weak }) hears how far along everything is, in percent, and whether the connection is struggling. */
export function fetcher({ list, piece, tell }) {
  const total = Object.values(list).reduce((a, f) => a + f.bytes, 0), got = new Map(), line = []; let going = 0, weak = false, last = '';
  const say = () => { let n = 0; got.forEach((v) => (n += v)); const k = Math.min(100, Math.floor((n / total) * 100)); if (last !== (last = k + '|' + weak)) tell({ k, weak }); };
  // storage can be refused, full or, on some phones, simply never answer. Then the game just downloads
  const box = within(caches.open(BOX), 3000).catch(() => null);
  box.then(async (b) => { const want = new Set(Object.values(list).map((f) => f.id)); for (const r of (await b?.keys()) || []) if (!want.has(r.url.split('/').at(-1).split('.')[0])) b.delete(r); for (const k of await caches.keys()) if (k.startsWith('subzero/brain')) caches.delete(k); }).catch(() => {}); // what older versions left
  async function once(url, size) {
    const stop = new AbortController(); let timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), QUIET); }; alive();
    try {
      const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw Object.assign(new Error(`${url}: ${r.status}`), { gone: r.status === 404 || r.status === 410 });
      const out = new Uint8Array(size); let n = 0; for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; alive(); if (n + value.length > size) throw new Error(url + ' is not the right size'); out.set(value, n); got.set(url, (n += value.length)); say(); }
      if (n !== size) throw new Error(url + ' stopped early'); return out;
    } finally { clearTimeout(timer); }
  }
  async function one(url, size) {
    const b = await box, kept = await within(Promise.resolve(b?.match(url)).then((r) => r?.arrayBuffer()), 3000).catch(() => null); if (kept?.byteLength === size) { got.set(url, size); say(); return new Uint8Array(kept); }
    for (let tries = 0; ; tries++) {
      try { const out = await once(url, size); if (weak) { weak = false; say(); } b?.put(url, new Response(out.slice())).catch(() => {}); return out; }
      catch (e) { got.set(url, 0); if (e.gone) throw e; if (tries) weak = true; say(); await Promise.race([sleep(Math.min(8000, 700 * 2 ** tries)), new Promise((r) => addEventListener('online', r, { once: true }))]); } // never gives up on a bad connection
    }
  }
  const next = () => { while (going < AT_ONCE && line.length) { const { url, size, ok, no } = line.shift(); going++; one(url, size).then(ok, no).finally(() => { going--; next(); }); } };
  const unzip = async (parts) => new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  /** The whole file, as it was before packing. Files come in the order they are asked for. */
  return async function get(name) {
    const { id, n, bytes, size, runs } = list[name], parts = Array.from({ length: n }, (_, i) => new Promise((ok, no) => line.push({ url: `/brain/${id}.${i}`, size: Math.min(piece, bytes - i * piece), ok, no }))); next();
    let body; const all = await Promise.all(parts); try { body = await unzip(all); } catch (e) { const b = await box; for (let i = 0; i < n; i++) b?.delete(`/brain/${id}.${i}`); throw e; } // damaged on the device: fetch it fresh next time
    return runs ? whole(body, runs, size) : body;
  };
}
/** Writes the 16-bit numbers back into the file as the 32-bit ones the network runs on. */
function whole(body, runs, size) {
  const n = runs.reduce((a, r) => a + r[1], 0), low = body.length - 2 * n, high = low + n, out = new Uint8Array(size), wide = new Uint8Array(4 * 65536), num = new DataView(wide.buffer); let from = 0, to = 0, k = 0;
  for (let i = 0; i < 65536; i++) { const e = (i >> 10) & 31, f = i & 1023; num.setFloat32(i * 4, (i >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024)), true); }
  for (const [s, c] of runs) { out.set(body.subarray(from, (from += s - to)), to); to = s; for (let i = 0; i < c; i++, k++, to += 4) { const h = (body[low + k] | (body[high + k] << 8)) * 4; out[to] = wide[h]; out[to + 1] = wide[h + 1]; out[to + 2] = wide[h + 2]; out[to + 3] = wide[h + 3]; } }
  out.set(body.subarray(from, low), to); return out;
}
