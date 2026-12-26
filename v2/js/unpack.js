// Runs beside the page, so scrolling never waits for it. Turns compressed pictures into plain pixels and opens the files with the 3D shapes.
let canvas, pen;

async function pixels({ k, blob }) {
  const b = await createImageBitmap(blob), { width: w, height: h } = b;
  if (!canvas || canvas.width !== w || canvas.height !== h) { canvas = new OffscreenCanvas(w, h); pen = canvas.getContext('2d', { willReadFrequently: true, alpha: false }); }
  pen.drawImage(b, 0, 0); b.close(); const { buffer } = pen.getImageData(0, 0, w, h).data; postMessage({ k, w, h, data: buffer }, [buffer]);
}
async function shapes({ k, file }) {
  const buffer = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), length = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
  head.base = 4 + length; postMessage({ k, head, buffer }, [buffer]);
}
onmessage = ({ data }) => (data.blob ? pixels : shapes)(data).catch(e => postMessage({ k: data.k, failed: String(e) }));
