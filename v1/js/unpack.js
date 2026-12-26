// Runs beside the page, so scrolling never waits for it. Turns compressed pictures into plain pixels and motion blocks into maps, ready for the graphics card.
let canvas, pen;
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v) { f32[0] = v; const u = u32[0], s = u >>> 16 & 0x8000, e = (u >>> 23 & 255) - 112; return e <= 0 ? s : s | e << 10 | u >>> 13 & 1023; } // moves are small numbers: no need for infinities

async function pixels({ k, blob }) {
  const b = await createImageBitmap(blob), { width: w, height: h } = b;
  if (!canvas || canvas.width !== w || canvas.height !== h) { canvas = new OffscreenCanvas(w, h); pen = canvas.getContext('2d', { willReadFrequently: true, alpha: false }); }
  pen.drawImage(b, 0, 0); b.close(); const { buffer } = pen.getImageData(0, 0, w, h).data; postMessage({ k, w, h, data: buffer }, [buffer]);
}
async function moves({ k, block, w, h }) {
  const d = new Uint8Array(await new Response(new Blob([block]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), n = w * h, plane = (read, o) => {
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) o[p] = read(p) + (x ? o[p - 1] : 0) + (y ? o[p - w] : 0) - (x && y ? o[p - w - 1] : 0); return o; };
  const v = [0, 2, 4, 6].map(c => plane(p => d[c * n + p] | d[(c + 1) * n + p] << 8, new Int16Array(n))), seen = [8, 9].map(c => plane(p => d[c * n + p], new Uint8Array(n)));
  const go = new Uint16Array(n * 4), see = new Uint8Array(n * 2);
  for (let p = 0; p < n; p++) { const x = v[0][p], y = v[1][p], q = p * 4; go[q] = half(x / 6400); go[q + 1] = half(y / 6400); go[q + 2] = half((v[2][p] - x) / 6400); go[q + 3] = half((v[3][p] - y) / 6400); see[p * 2] = seen[0][p] * 17; see[p * 2 + 1] = seen[1][p] * 17; }
  postMessage({ k, w, h, go, seen: see }, [go.buffer, see.buffer]);
}
onmessage = ({ data }) => (data.blob ? pixels : moves)(data).catch(e => postMessage({ k: data.k, failed: String(e) }));
