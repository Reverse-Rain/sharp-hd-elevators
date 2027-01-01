// The website and its portal on Cloudflare. Answers the same addresses under /api/ as tools/portal.py does on the laptop under /v2/api/.
//   DB      D1 database: services, projects, clients, brands, enquiries, sign-ins (schema.sql)
//   PHOTOS  Workers KV: the photos and logos the client puts in
//   ASSETS  the files of the website, put together by build.mjs
//   PORTAL_KEY  a secret: scrambles the passwords and encrypts the password of the mailbox. Without it nobody can sign in
import { send, MailProblem } from './smtp.js';
import { deep, fill, fillList, find } from '../v2/js/services.js';
import site from './site.json';

const EMIRATES = ['Ras Al Khaimah', 'Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Fujairah'];
const UPLOAD = /^uploads\/[0-9a-f]{20}\.(webp|jpg|png)$/, OWN = /^(images\/(work|services|clients|brands)\/[\w-]+\.webp|\.\.\/shared\/brands\/[\w-]+\.svg)$/;
const TYPES = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' }, HOURS = 12, COOKIE = '__Host-portal';

class Problem extends Error { constructor(code, text) { super(text); this.code = code; } }
const now = () => Math.floor(Date.now() / 1000), bytes = text => new TextEncoder().encode(text);
const hex = b => [...new Uint8Array(b)].map(n => n.toString(16).padStart(2, '0')).join(''), random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const hash = async data => hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? bytes(data) : data));
const line = (value, label, longest = 80) => { const v = typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').split(/\s+/).filter(Boolean).join(' ') : ''; if (!v) throw new Problem(400, `${label} is missing.`); if (v.length > longest) throw new Problem(400, `${label} is too long.`); return v; };

// longer text keeps its line breaks. Nothing at all is fine too
const words = (value, label, longest) => { const v = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : ''; if (v.length > longest) throw new Problem(400, `${label} is too long.`); return v; };
const pairs = (value, label) => { const v = value ?? []; if (!Array.isArray(v) || v.length > 24 || !v.every(Array.isArray)) throw new Problem(400, `${label} could not be read.`); return v.map(([a, b]) => [line(a, label, 80), b ? line(b, label, 240) : '']); };

/* ---------- the secret ---------- */
function secret(env) { if (!env.PORTAL_KEY || env.PORTAL_KEY.length < 32) throw new Problem(503, 'The portal is not set up yet.'); return env.PORTAL_KEY; }
const seal = async (env, text) => hex(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', bytes('seal:' + secret(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), bytes(text)));
const lock = async (env, use) => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', bytes('mail:' + secret(env))), 'AES-GCM', false, [use]);
const pack = b => { let s = ''; for (const n of new Uint8Array(b)) s += String.fromCharCode(n); return btoa(s); }, unpack = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function hide(env, text) { const iv = crypto.getRandomValues(new Uint8Array(12)); return `${pack(iv)}.${pack(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lock(env, 'encrypt'), bytes(text)))}`; }
async function reveal(env, text) { const [iv, data] = text.split('.').map(unpack); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await lock(env, 'decrypt'), data)); }

/* ---------- limits: how often somebody did something in the last minutes ---------- */
const visitor = (env, request) => seal(env, 'visitor:' + (request.headers.get('CF-Connecting-IP') || 'local'));
async function often(env, kind, who, minutes) { return (await env.DB.prepare('SELECT COUNT(*) AS n FROM tries WHERE kind = ? AND who = ? AND at > ?').bind(kind, who, now() - minutes * 60).first()).n; }
const noted = (env, kind, ...who) => env.DB.batch([env.DB.prepare('DELETE FROM tries WHERE at < ?').bind(now() - 3600), ...who.map(w => env.DB.prepare('INSERT INTO tries (kind, who, at) VALUES (?, ?, ?)').bind(kind, w, now()))]);

/* ---------- signing in ---------- */
// the browser stretches the password first (600,000 rounds, see admin.js) and never sends the password itself. Here it is scrambled once more
const EMAIL = /^[\w.+-]+@([a-z\d-]+\.)+[a-z]{2,}$/i;
const typed = d => { const email = line(d.email, 'The email', 120).toLowerCase(); if (!EMAIL.test(email)) throw new Problem(400, 'Check the email address.'); if (typeof d.password !== 'string' || !/^[0-9a-f]{64}$/.test(d.password)) throw new Problem(400, 'Reload the page and try again.'); return email; };
const same = (a, b) => { let off = a.length ^ b.length; for (let i = 0; i < a.length; i++) off |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length); return !off; };
async function who(env, request) {
  const key = new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(request.headers.get('Cookie') || '')?.[1]; if (!key) return {};
  const id = await hash(key), s = await env.DB.prepare('SELECT email FROM sessions WHERE key = ? AND until > ?').bind(id, now()).first(); return s ? { id, email: s.email } : {};
}
async function enter(env, email) {
  const key = random(32); await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE until < ?').bind(now()), env.DB.prepare('INSERT INTO sessions (key, email, until) VALUES (?, ?, ?)').bind(await hash(key), email, now() + HOURS * 3600)]);
  return [{ signedIn: true, email }, `${COOKIE}=${key}; Path=/; Max-Age=${HOURS * 3600}; HttpOnly; Secure; SameSite=Strict`];
}
async function login(env, request, d) {
  const from = await visitor(env, request); if (await often(env, 'login', from, 5) >= 8) throw new Problem(429, 'Too many wrong tries. Wait five minutes, then try again.');
  const email = typed(d), box = await seal(env, 'email:' + email); if (await often(env, 'login', box, 5) >= 25) throw new Problem(429, 'Too many wrong tries. Wait five minutes, then try again.');
  const kept = await env.DB.prepare('SELECT password FROM admins WHERE email = ?').bind(email).first(), right = same(await seal(env, `password:${email}:${d.password}`), kept?.password || 'none');
  if (!right) { await noted(env, 'login', from, box); throw new Problem(401, 'The email or password is not right.'); } return enter(env, email);
}
// an invitation works once. Used with an email that already has a sign-in, it sets a new password and signs that person out everywhere
async function setup(env, request, d) {
  const from = await visitor(env, request); if (await often(env, 'login', from, 5) >= 8) throw new Problem(429, 'Too many wrong tries. Wait five minutes, then try again.');
  const email = typed(d), password = await seal(env, `password:${email}:${d.password}`), used = typeof d.invite === 'string' && /^[0-9a-f]{48}$/.test(d.invite) && (await env.DB.prepare('DELETE FROM invites WHERE key = ? AND until > ?').bind(await hash(d.invite), now()).run()).meta.changes === 1;
  if (!used) { await noted(env, 'login', from); throw new Problem(403, 'This invitation is no longer valid. Ask for a new one.'); }
  await env.DB.batch([env.DB.prepare('INSERT INTO admins (email, password, at) VALUES (?, ?, ?) ON CONFLICT (email) DO UPDATE SET password = excluded.password, at = excluded.at').bind(email, password, now()), env.DB.prepare('DELETE FROM sessions WHERE email = ?').bind(email)]); return enter(env, email);
}

/* ---------- services, projects, clients and brands ---------- */
const KINDS = ['services', 'projects', 'clients', 'brands'], own = async (env, request) => (await env.ASSETS.fetch(new URL('/data/content.json', request.url))).json(); // the list that came with the website
async function content(env, request) {
  const kept = await env.DB.prepare('SELECT rev, data FROM content ORDER BY rev DESC LIMIT 1').first(); if (kept) { const c = JSON.parse(kept.data); return { ...(KINDS.every(k => c[k]) ? {} : await own(env, request)), ...c, rev: kept.rev }; } // a part that is newer than the last save starts from the website's own list
  return { ...await own(env, request), rev: 1 }; // the first time: start from what the website shows
}
async function save(env, request, sent) {
  const old = await content(env, request), changed = 'Somebody else saved a change in the meantime. You now see the newest version. Please make your change again.'; if (sent.rev !== old.rev) throw new Problem(409, changed);
  const list = k => { const v = sent[k]; if (!Array.isArray(v) || v.length > 300 || !v.every(x => x && typeof x === 'object' && !Array.isArray(x))) throw new Problem(400, 'The list could not be read.'); return v; };
  const known = new Set(KINDS.flatMap(k => old[k].map(x => x.photo || x.logo)).filter(Boolean)), fresh = [];
  const picture = (v, label) => { if (typeof v !== 'string' || !(UPLOAD.test(v) || OWN.test(v)) || (!known.has(v) && !UPLOAD.test(v))) throw new Problem(400, `${label} is missing.`); if (!known.has(v)) fresh.push([v, label]); return v; };
  const spot = f => Array.isArray(f) && f.length === 2 && f.every(n => typeof n === 'number' && n >= 0 && n <= 100) ? f.map(Math.round) : [50, 50];
  const flags = (x, ...names) => Object.fromEntries(names.filter(n => x[n] === true).map(n => [n, true])), id = x => typeof x.id === 'string' && /^[\w-]{1,40}$/.test(x.id) ? x.id : random(6);
  const projects = list('projects').map(p => {
    const year = p.year || ''; if (year && !(Number.isInteger(year) && year >= 1970 && year <= new Date().getFullYear() + 1)) throw new Problem(400, 'Check the year.'); if (!EMIRATES.includes(p.emirate)) throw new Problem(400, 'Choose the Emirate.');
    return { id: id(p), name: line(p.name, 'The building name'), lift: line(p.lift, 'The lift type'), emirate: p.emirate, year, photo: picture(p.photo, 'The photo'), focus: spot(p.focus), ...flags(p, 'sample', 'hidden') };
  }), brands = list('brands').map(b => ({ id: id(b), name: line(b.name, 'The brand name'), logo: picture(b.logo, 'The logo'), ...flags(b, 'colour', 'sample', 'hidden') })), clients = list('clients').map(c => ({ id: id(c), name: line(c.name, 'The name of the client'), text: words(c.text, 'The text', 240), logo: picture(c.logo, 'The logo'), ...flags(c, 'sample', 'hidden') }));
  // the address of a service is made from its name once and then stays, so links to it keep working
  const taken = new Set(['page']), slug = (x, name) => { const from = typeof x.slug === 'string' && /^[a-z\d]+(-[a-z\d]+)*$/.test(x.slug) && x.slug.length <= 60 ? x.slug : name.toLowerCase().normalize('NFKD').replace(/[^a-z\d]+/g, '-').slice(0, 50).replace(/^-+|-+$/g, '') || 'service'; let s = from; for (let n = 2; taken.has(s); n++) s = `${from}-${n}`; taken.add(s); return s; };
  const services = list('services').map(s => { const name = line(s.name, 'The name'); return { id: id(s), slug: slug(s, name), kind: s.kind === 'lift' ? 'lift' : 'work', name, text: line(s.text, 'The short text', 300), intro: words(s.intro, 'The full text', 4000), points: pairs(s.points, 'The features'), specs: pairs(s.specs, 'The specifications'), ...(s.photo && { photo: picture(s.photo, 'The photo'), focus: spot(s.focus) }), ...flags(s, 'sample', 'hidden') }; });
  const next = { services, projects, clients, brands };
  for (const l of Object.values(next)) if (new Set(l.map(x => x.id)).size !== l.length) throw new Problem(400, 'The same entry was sent twice.');
  for (const [name, label] of fresh) if (!await env.DB.prepare('SELECT 1 FROM photos WHERE name = ?').bind(name).first()) throw new Problem(400, `${label} is missing.`);
  const rev = old.rev + 1; try { await env.DB.prepare('INSERT INTO content (rev, data, at) VALUES (?, ?, ?)').bind(rev, JSON.stringify(next), now()).run(); } catch (e) { if (/UNIQUE|constraint/i.test(e.message)) throw new Problem(409, changed); throw e; } // two saves at the same moment: only one gets the number
  await env.DB.prepare('DELETE FROM content WHERE rev < ?').bind(rev - 50).run(); return { rev, ...next };
}
// what visitors get: only what is switched on
const visible = c => Object.fromEntries(KINDS.map(k => [k, c[k].filter(x => !x.hidden).map(({ hidden, ...x }) => x)]));
const shown = async (env, request) => Response.json(visible(await content(env, request)), { headers: { 'Cache-Control': 'no-cache' } });

/* ---------- the pages with the services: written here, so that search engines read them too ---------- */
async function services(env, request, url, path) {
  const slug = path.slice(10).replace(/\/$/, ''), go = (to, code) => Response.redirect(new URL(to, url.origin).href, code); if (slug && !path.endsWith('/')) return go(path + '/' + url.search, 301);
  let list; try { list = visible(await content(env, request)).services; } catch (e) { console.error(path, e.message); list = (await own(env, request)).services; } // should the database not answer, visitors still get the website's own list
  const s = slug && find(list, slug); if (slug && !s) return go('/services/', 302); // deleted, hidden or never there
  const page = await env.ASSETS.fetch(new URL(s ? '/services/page/' : '/services/', url.origin)), html = await page.text(), address = (site.address || url.origin).replace(/\/$/, ''), headers = new Headers(page.headers); for (const h of ['ETag', 'Content-Length', 'Last-Modified']) headers.delete(h); headers.set('Cache-Control', 'private, max-age=10');
  return new Response(s ? fill(html, s, list, address) : fillList(html, list), { headers });
}
async function sitemap(env, request, url) {
  const map = await env.ASSETS.fetch(new URL('/sitemap.xml', url.origin)), xml = await map.text(), list = await content(env, request).then(c => visible(c).services).catch(() => []);
  return new Response(xml.replace('</urlset>', () => list.filter(deep).map(s => `  <url><loc>${(site.address || url.origin).replace(/\/$/, '')}/services/${s.slug}/</loc></url>\n`).join('') + '</urlset>'), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-cache' } });
}

/* ---------- photos and logos ---------- */
async function photo(env, request) {
  const data = await request.arrayBuffer(), b = new Uint8Array(data), text = (from, to) => String.fromCharCode(...b.subarray(from, to)); if (b.length > 8_000_000) throw new Problem(413, 'This file is too large.');
  const kind = text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP' ? 'webp' : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpg' : text(1, 4) === 'PNG' && b[0] === 0x89 ? 'png' : null; if (!kind) throw new Problem(400, 'This file is not a photo the website can show.');
  const name = `uploads/${(await hash(data)).slice(0, 20)}.${kind}`; await env.PHOTOS.put(name, data); await env.DB.prepare('INSERT OR IGNORE INTO photos (name, at) VALUES (?, ?)').bind(name, now()).run(); return { path: name };
}
async function picture(env, name) {
  const data = UPLOAD.test(name) && await env.PHOTOS.get(name, 'stream'); if (!data) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return new Response(data, { headers: { 'Content-Type': TYPES[name.split('.').pop()], 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } }); // the name comes from the picture itself, so it never changes
}

/* ---------- enquiries from the website ---------- */
const enquiries = async env => (await env.DB.prepare('SELECT * FROM enquiries ORDER BY time DESC, rowid DESC LIMIT 500').all()).results.map(({ whatsapp, answered, ...q }) => ({ ...q, ...(whatsapp && { whatsapp: true }), ...(answered && { answered: true }) }));
// anybody may send one, so everything is checked and nobody can send many
async function ask(env, ctx, request, d) {
  if (d.leave_empty) return; // visitors cannot see this field: only a robot fills it in
  const phone = line(d.phone, 'The phone number', 40), digits = phone.replace(/\D/g, '').length; if (digits < 7 || digits > 16 || !/^[\d\s()+./-]+$/.test(phone)) throw new Problem(400, 'Check the phone number.'); if (!EMIRATES.includes(d.emirate)) throw new Problem(400, 'Choose the Emirate.');
  const note = (typeof d.note === 'string' ? d.note : '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/[^\S\n]+/g, ' ').trim().slice(0, 2000), q = { name: line(d.name, 'The name'), phone, emirate: d.emirate, product: line(d.product, 'The product'), service: line(d.service, 'The service'), note }, whatsapp = d.whatsapp === true;
  const twin = await env.DB.prepare('SELECT id FROM enquiries WHERE time > ? AND name = ? AND phone = ? AND emirate = ? AND product = ? AND service = ? AND note = ?').bind(now() - 600, q.name, q.phone, q.emirate, q.product, q.service, q.note).first();
  if (twin) { if (whatsapp) await env.DB.prepare('UPDATE enquiries SET whatsapp = 1 WHERE id = ?').bind(twin.id).run(); return; } // the same enquiry again, for example first sent here and then on WhatsApp
  const from = await visitor(env, request); if (await often(env, 'ask', from, 10) >= 10 || await often(env, 'ask', 'all', 10) >= 100) throw new Problem(429, 'Too many enquiries were sent. Please call us instead.');
  await noted(env, 'ask', from, 'all'); await env.DB.prepare('INSERT INTO enquiries (id, time, name, phone, emirate, product, service, note, whatsapp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(random(8), now(), q.name, q.phone, q.emirate, q.product, q.service, q.note, +whatsapp).run();
  ctx.waitUntil(tell(env, q, whatsapp).catch(e => console.error('alert', e.message))); // the visitor does not wait for the email
}
async function sort(env, d) {
  const id = typeof d.id === 'string' ? d.id : '', done = d.delete === true ? await env.DB.prepare('DELETE FROM enquiries WHERE id = ?').bind(id).run() : await env.DB.prepare('UPDATE enquiries SET answered = ? WHERE id = ?').bind(+(d.answered === true), id).run();
  if (!done.meta.changes) throw new Problem(404, 'This enquiry was deleted in the meantime.'); return enquiries(env);
}

/* ---------- an email for every new enquiry ---------- */
const settings = async env => JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE name = 'mail'").first())?.value || 'null');
const keep = (env, m) => env.DB.prepare("INSERT INTO settings (name, value) VALUES ('mail', ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value").bind(JSON.stringify(m)).run();
const mail = async env => { const m = await settings(env) || {}; return { to: m.to || '', from: m.from || '', host: m.host || '', problem: m.problem || null }; }; // everything but the password: the browser never gets that back
async function tell(env, q, whatsapp) {
  const m = await settings(env); if (!m) return; const once = random(16);
  const text = [`Name: ${q.name}`, `Phone: ${q.phone}`, `Emirate: ${q.emirate}`, `Product: ${q.product}`, `Service: ${q.service}`, ...(q.note ? ['', q.note] : []), ...(whatsapp ? ['', 'The visitor also opened WhatsApp with this enquiry.'] : []), '', 'This enquiry is also in the website portal.'].join('\n');
  const report = async problem => { const s = await settings(env); if (s && s.password === m.password && s.to === m.to && (s.problem || null) !== problem) await keep(env, { ...s, problem }); };
  for (const pause of [0, 3, 7]) { // a short break in the connection is no reason to lose the email. Cloudflare ends the work after 30 seconds, so the problem is noted before each new try
    if (pause) await new Promise(r => setTimeout(r, pause * 1000));
    try { await send({ ...m, password: await reveal(env, m.password) }, m.to, `New enquiry: ${q.product}, ${q.emirate}`, text, once); return report(null); }
    catch (e) { await report(e instanceof MailProblem ? e.message : 'Open Email alerts and enter the password again.'); if (!e.later) return; }
  }
}
async function setMail(env, d) {
  if (d.off === true) { await env.DB.prepare("DELETE FROM settings WHERE name = 'mail'").run(); return mail(env); }
  const box = { to: line(d.to, 'The address for the alerts', 120), from: line(d.from, 'The mailbox', 120), host: line(d.host, 'The mail server', 120).toLowerCase() }, kept = await settings(env);
  for (const [k, label] of [['to', 'the address for the alerts'], ['from', 'the mailbox']]) if (!EMAIL.test(box[k])) throw new Problem(400, `Check ${label}.`);
  if (!/^([a-z\d]([a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,}$/.test(box.host)) throw new Problem(400, 'Check the mail server. It looks like mail.company.com');
  let password = d.password; if (!password && kept && kept.from === box.from && kept.host === box.host) password = await reveal(env, kept.password); // a saved password is only ever used with the mailbox and server it was entered for
  if (typeof password !== 'string' || !/^[^\x00-\x1f\x7f]{1,200}$/.test(password)) throw new Problem(400, 'Enter the password of the mailbox.'); if (box.host === 'smtp.gmail.com') password = password.replaceAll(' ', ''); // Google shows its app passwords with spaces
  try { await send({ ...box, password }, box.to, 'Email alerts are on', 'New enquiries from the website will be sent to this address.', random(16)); } catch (e) { throw new Problem(e.later ? 502 : 400, e.message); } // saved only when this works
  await keep(env, { ...box, password: await hide(env, password), problem: null }); return mail(env);
}

/* ---------- the addresses ---------- */
async function answer(env, ctx, request, url, path) {
  const at = `${request.method} ${path}`, size = +(request.headers.get('Content-Length') || 0); if (size > (path === 'photo' ? 8_000_000 : path === 'content' ? 600_000 : 20_000)) throw new Problem(413, 'This file is too large.');
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) throw new Problem(403, 'This request came from another website.');
  const read = async () => { const text = await request.text(); let d = null; if (text.length <= 600_000) try { d = JSON.parse(text); } catch {} if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Problem(400, 'The request could not be read.'); return d; };
  if (at === 'GET enquiry') return [{ open: true }]; // tells the website that enquiries can be sent here
  if (at === 'POST enquiry') { await ask(env, ctx, request, await read()); return [{ sent: true }]; }
  if (at === 'POST setup') return setup(env, request, await read());
  if (at === 'POST login') return login(env, request, await read());
  const { id, email } = await who(env, request);
  if (at === 'GET session') return [{ signedIn: !!email, email: email || null, setup: false, stretch: true }];
  if (!email) throw new Problem(401, 'Please sign in again.');
  if (at === 'POST logout') { await env.DB.prepare('DELETE FROM sessions WHERE key = ?').bind(id).run(); return [{ signedIn: false }, `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`]; }
  if (at === 'GET content') return [await content(env, request)];
  if (at === 'PUT content') return [await save(env, request, await read())];
  if (at === 'POST photo') return [await photo(env, request)];
  if (at === 'GET enquiries') return [await enquiries(env)];
  if (at === 'POST enquiries') return [await sort(env, await read())];
  if (at === 'GET mail') return [await mail(env)];
  if (at === 'POST mail') return [await setMail(env, await read())];
  throw new Problem(404, 'Not found.');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), old = /^\/v2(\/|$)/.test(url.pathname), path = old ? url.pathname.slice(3) || '/' : url.pathname; // the website used to be under /v2/
    if (path.startsWith('/api/')) {
      let code = 200, data, cookie; try { [data, cookie] = await answer(env, ctx, request, url, path.slice(5)); } catch (e) { if (!(e instanceof Problem)) console.error(path, e.message); code = e instanceof Problem ? e.code : 500; data = { error: e instanceof Problem ? e.message : 'Something went wrong. Please try again.' }; }
      return Response.json(data, { status: code, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(cookie && { 'Set-Cookie': cookie }) } });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Not allowed', { status: 405 });
    if (old) return Response.redirect(new URL(path.replace(/^\/+/, '/') + url.search, url.origin).href, 301);
    if (path === '/data/content.json') try { return await shown(env, request); } catch (e) { console.error(path, e.message); } // should the database not answer, visitors still get the website's own list below
    if (path === '/services' || path.startsWith('/services/')) return path === '/services' ? Response.redirect(url.origin + '/services/', 301) : services(env, request, url, path);
    if (path === '/sitemap.xml') return sitemap(env, request, url);
    if (path.startsWith('/uploads/')) return picture(env, path.slice(1));
    return env.ASSETS.fetch(request);
  }
};
