// The test version of the portal, for GitHub Pages: no server and no database. Everything stays in the visitor's own browser: nothing is sent and the website does not change.
// On any other address this file does nothing, and the portal talks to its server. To remove it later: delete this file and the lines with "preview" in admin.js, pages.js, admin/index.html, admin.css and pages.css.
export const preview = /\.github\.io$/.test(location.hostname);
const root = new URL('../', import.meta.url), no = (text, code) => { throw Object.assign(new Error(text), { code }); };

/* ---------- keeping things in this browser ---------- */
const memory = new Map(); let box; // memory: for browsers that do not let a website keep anything
const store = () => box ??= new Promise((yes, not) => { const r = indexedDB.open('sharp-hd-preview', 1); r.onupgradeneeded = () => r.result.createObjectStore('kept'); r.onsuccess = () => yes(r.result); r.onerror = () => not(r.error); });
const act = async (mode, f) => { const t = (await store()).transaction('kept', mode), r = f(t.objectStore('kept')); return new Promise((yes, not) => { t.oncomplete = () => yes(r.result); t.onerror = t.onabort = () => not(t.error); }); };
const get = async k => { if (memory.has(k)) return memory.get(k); try { return await act('readonly', s => s.get(k)); } catch { return undefined; } };
const put = async (k, v) => { try { await act('readwrite', s => s.put(v, k)); memory.delete(k); } catch { memory.set(k, v); } };

const ago = hours => Math.floor(Date.now() / 1000 - hours * 3600);
const visitors = () => [
  { id: 'v1', time: ago(.4), name: 'Ahmed', phone: '050 000 0001', emirate: 'Ras Al Khaimah', product: 'Home lift', service: 'New lift', note: 'Villa with three floors. The drawings are ready.', sample: true },
  { id: 'v2', time: ago(5), name: 'Sara', phone: '050 000 0002', emirate: 'Dubai', product: 'Passenger or panoramic lift', service: 'Modernise an old lift', note: 'Office building with two lifts from 2004.', whatsapp: true, sample: true },
  { id: 'v3', time: ago(27), name: 'Facility manager', phone: '050 000 0003', emirate: 'Ajman', product: 'Escalator or moving walkway', service: 'Maintenance', note: '', answered: true, sample: true }];
const content = async () => await get('content') || { rev: 1, ...await fetch(new URL('data/content.json', root)).then(r => r.json()) };
const enquiries = async () => { let all = await get('enquiries'); if (!all) await put('enquiries', all = visitors()); return all; };
const address = blob => new Promise((yes, not) => { const r = new FileReader(); r.onload = () => yes(r.result); r.onerror = () => not(r.error); r.readAsDataURL(blob); }); // the picture itself, written as text

// what Our work and Brands show to somebody who has changed something in the preview. Everybody else sees the website as it is
export async function previewContent() { const c = await get('content'); return c && { projects: c.projects.filter(x => !x.hidden), brands: c.brands.filter(x => !x.hidden) }; }

// the test sign-in, scrambled. It only shows how signing in works: this file is public, so it protects nothing, and nothing private may be kept here
const TEST = 'c5239446e3545b07d3215819faa1ff8c53a570febcd17c9c1eaf2444997a6b5a';
const scramble = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(n => n.toString(16).padStart(2, '0')).join('');

// answers like the server in tools/portal.py
const OPEN = 'portal-preview'; let opened = false;
const isOpen = () => { try { return opened || !!sessionStorage.getItem(OPEN); } catch { return opened; } };
export async function previewApi(path, method, body) {
  const at = `${method} ${path}`;
  if (at === 'GET session') return { signedIn: isOpen(), preview: true };
  if (at === 'POST login') { if (await scramble(`${body.email.trim().toLowerCase()}:${body.password.trim()}`) !== TEST) no('This is not the test sign-in. Use the test email and password you received.', 401); opened = true; try { sessionStorage.setItem(OPEN, 1); } catch {} return {}; }
  if (at === 'POST logout') { opened = false; try { sessionStorage.removeItem(OPEN); } catch {} return {}; }
  if (at === 'POST reset') { for (const k of ['content', 'enquiries']) await put(k, undefined); return {}; }
  if (at === 'GET content') return content();
  if (at === 'PUT content') {
    if (body.rev !== (await content()).rev) no('The list was changed in another window. You now see the newest version. Please make your change again.', 409);
    const tidy = x => ({ ...x, name: x.name.trim().replace(/\s+/g, ' '), ...(x.lift && { lift: x.lift.trim().replace(/\s+/g, ' ') }) }), next = { rev: body.rev + 1, projects: body.projects.map(tidy), brands: body.brands.map(tidy) }; await put('content', next); return next;
  }
  if (at === 'POST photo') return { path: await address(body) };
  if (at === 'GET enquiries') return enquiries();
  if (at === 'POST enquiries') { const all = (await enquiries()).filter(q => !(body.delete && q.id === body.id)).map(q => q.id === body.id ? { ...q, answered: body.answered } : q); await put('enquiries', all); return all; }
  if (at === 'GET mail') return { to: '', problem: null };
  no('This is not part of the test version.', 404);
}
