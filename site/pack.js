// Runs at build time: makes the files Subzero needs as small as they can travel, and cuts them into pieces.
// A piece that has arrived is kept on the player's device, so a lost connection only ever costs the piece it was on. src/brain/pieces.js puts them back together.
import { createHash } from 'node:crypto'; import { gzipSync } from 'node:zlib';
export const PIECE = 256 * 1024;
const varint = (b, p) => { let v = 0, m = 1, c; do { c = b[p++]; v += (c & 127) * m; m *= 128; } while (c & 128); return [v, p]; };
function* fields(b, s, end) { while (s < end) { const [k, p] = varint(b, s), wire = k & 7, f = Math.floor(k / 8); if (wire === 0) { const [v, q] = varint(b, p); yield { f, v }; s = q; } else if (wire === 2) { const [n, q] = varint(b, p); yield { f, s: q, e: q + n }; s = q + n; } else if (wire === 5 || wire === 1) s = p + (wire === 5 ? 4 : 8); else throw new Error('not an onnx file'); } }
/** Where the network's learned numbers sit in an .onnx file: [start, how many], each stored as a 32-bit float. */
function weights(b) {
  const out = []; for (const g of fields(b, 0, b.length)) if (g.f === 7) for (const t of fields(b, g.s, g.e)) if (t.f === 5) { let type, raw; for (const x of fields(b, t.s, t.e)) { if (x.f === 2) type = x.v; if (x.f === 9) raw = x; } if (type === 1 && raw && raw.e - raw.s >= 256) out.push([raw.s, (raw.e - raw.s) / 4]); }
  return out;
}
// a number as the bits of a 16-bit float, rounded to the nearest. By hand, because older versions of Node have no Float16Array
const to16 = (v) => { const a = Math.abs(v), sign = v < 0 || Object.is(v, -0) ? 32768 : 0; if (!a) return sign; const e = Math.max(-14, 31 - Math.clz32(Math.floor(a * 2 ** 14)) - 14), x = a / 2 ** (e - 10); let r = Math.floor(x); const d = x - r; if (d > 0.5 || (d === 0.5 && r & 1)) r++; return sign + (e + 14) * 1024 + r; };
/** The learned numbers travel as 16-bit floats, all their low bytes and then all their high bytes, because that compresses best. */
function halve(b) {
  const runs = weights(b), n = runs.reduce((a, r) => a + r[1], 0), half = new Uint16Array(n), rest = []; let k = 0, at = 0;
  for (const [s, c] of runs) { rest.push(b.subarray(at, s)); at = s + c * 4; for (let i = 0; i < c; i++) { const v = b.readFloatLE(s + i * 4); if (!(Math.abs(v) <= 65504)) throw new Error('a weight does not fit in 16 bits'); half[k++] = to16(v); } }
  rest.push(b.subarray(at)); const h = new Uint8Array(half.buffer), low = new Uint8Array(n), high = new Uint8Array(n); for (let i = 0; i < n; i++) { low[i] = h[i * 2]; high[i] = h[i * 2 + 1]; }
  return { runs, body: Buffer.concat([...rest, low, high]) };
}
/** files: { name: bytes }. Gives back what the page has to know, and every piece by its address. The address changes with the contents. */
export function pack(files) {
  const list = {}, pieces = {};
  for (const [name, b] of Object.entries(files)) {
    const { runs, body } = name.endsWith('.onnx') ? halve(b) : { body: b }, z = gzipSync(body, { level: 9 }), id = createHash('sha1').update(z).digest('hex').slice(0, 12), n = Math.ceil(z.length / PIECE);
    list[name] = { id, n, bytes: z.length, size: b.length, runs }; for (let i = 0; i < n; i++) pieces[`brain/${id}.${i}`] = z.subarray(i * PIECE, (i + 1) * PIECE);
  }
  return { list, pieces };
}
