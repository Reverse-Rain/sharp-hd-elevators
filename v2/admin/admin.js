// The client's portal: enquiries, services, projects, clients and brands of the website. Everything it saves goes through the addresses under ../api/
import { CONTACT } from '../../shared/enquiry.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const make = (tag, more = {}, ...inside) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(more)) { if (k === 'click') e.addEventListener('click', v); else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); } e.append(...inside.filter(Boolean)); return e; };
const root = new URL('../', location.href), file = p => new URL(p, root).href, icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
let content = null, asks = [], mail = { to: '' }, tab = ['services', 'clients', 'projects', 'brands'].find(t => location.hash === '#' + t) || 'enquiries';

/* ---------- talking to the website ---------- */
class Refused extends Error { constructor(text, code) { super(text); this.code = code; } }
async function api(path, method = 'GET', body) {
  const raw = body instanceof Blob; let r; try { r = await fetch(new URL('api/' + path, root), { method, cache: 'no-store', headers: body && !raw ? { 'Content-Type': 'application/json' } : {}, body: raw || !body ? body : JSON.stringify(body) }); } catch { throw new Refused('The website cannot be reached. Check the connection and try again.', 0); }
  const d = await r.json().catch(() => null); if (!d) throw new Refused('The portal does not run at this address.', 404); if (!r.ok) throw new Refused(d.error, r.status); return d;
}
let hush = 0; function say(text, bad = false) { const t = $('.toast'); t.textContent = text; t.classList.toggle('bad', bad); t.classList.add('on'); clearTimeout(hush); hush = setTimeout(() => t.classList.remove('on'), bad ? 7000 : 3500); }
// saves the whole list. If somebody else was faster, the newest list is shown instead
async function save(change, done) {
  const next = structuredClone(content); change(next);
  try { content = await api('content', 'PUT', next); } catch (e) { if (e.code === 409) { content = await api('content'); draw(); } if (e.code === 401) enter(); throw e; }
  draw(); say(done);
}
const quick = (change, done) => save(change, done).catch(e => say(e.message, true));

/* ---------- signing in ---------- */
// online, the password never leaves this browser: only what 600,000 rounds of scrambling make of it is sent
let online = false; const invited = () => new URLSearchParams(location.hash.slice(1)).get('invite');
async function stretch(email, password) { const text = t => new TextEncoder().encode(t), key = await crypto.subtle.importKey('raw', text(password), 'PBKDF2', false, ['deriveBits']); return [...new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text('sharp-hd-portal:' + email), iterations: 600000 }, key, 256))].map(n => n.toString(16).padStart(2, '0')).join(''); }
async function enter() {
  $$('dialog[open]').forEach(d => d.close()); let s; try { s = await api('session'); } catch (e) { s = { off: e.message }; }
  online = !!s.stretch; const invite = online && invited(); if (s.signedIn && !invite) { [content, asks, mail] = await Promise.all([api('content'), api('enquiries'), api('mail')]); $('#door').hidden = true; $('.bar').hidden = $('#desk').hidden = false; return draw(); }
  const f = $('#door form'), fresh = !!s.setup || !!invite; $('.bar').hidden = $('#desk').hidden = true; $('#door').hidden = false; f.dataset.to = fresh ? 'setup' : 'login'; f.password.value = ''; f.password.autocomplete = fresh ? 'new-password' : 'current-password';
  $('h1', f).textContent = s.off ? 'Not available' : fresh ? 'Create your sign-in' : 'Sign in'; $('.note', f).textContent = s.off || (fresh ? 'Choose the email and password for this portal. Use at least 10 characters for the password.' : 'Read the enquiries, and change the services, the work and the brands on the website.'); $('.btn', f).textContent = fresh ? 'Create sign-in' : 'Sign in'; $$('.field, .btn', f).forEach(x => { x.hidden = !!s.off; }); if (!s.off) f.email.focus();
}
$('#door form').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, bad = $('.error', f), b = $('.btn', f); bad.hidden = true; b.disabled = true;
  try {
    const email = f.email.value.trim().toLowerCase(), fresh = f.dataset.to === 'setup'; if (online && !f.email.checkValidity() || !email) throw new Refused('Check the email address.'); if (online && fresh && f.password.value.length < 10) throw new Refused('Choose a password with at least 10 characters.');
    await api(f.dataset.to, 'POST', { email, password: online ? await stretch(email, f.password.value) : f.password.value, ...(online && fresh && { invite: invited() }) }); if (invited()) history.replaceState(null, '', location.pathname); await enter();
  } catch (x) { bad.textContent = x.message; bad.hidden = false; f.password.focus(); } b.disabled = false;
});
$('#out').addEventListener('click', async () => { await api('logout', 'POST').catch(() => {}); content = null; asks = []; mail = { to: '' }; $('#mail form').reset(); count(); $('#list').replaceChildren(); enter(); });

/* ---------- the lists ---------- */
const WORDS = { enquiries: { title: 'Enquiries', add: 'Email alerts', note: 'Sent with the form on the website. The newest is at the top.', none: 'No enquiries yet. New ones appear here by themselves.', page: '../#f0' }, services: { title: 'Services', add: 'Add a service', note: 'Everything on the Services page, in this order. Each lift type has a page of its own.', none: 'No services yet. Add the first one.', page: '../services/' }, projects: { title: 'Project photos', add: 'Add a project', note: 'Large photos of finished projects on the Our work page. The first one fills the whole screen at the top, so put your best wide photo there.', none: 'No project photos yet. Until you add one, the page shows a picture of the website and your clients.', page: '../work/' }, clients: { title: 'Our work', add: 'Add a client', note: 'The clients you have worked for: logo, name and what was done. The page shows them in this order.', none: 'No clients yet. Add the first one.', page: '../work/' }, brands: { title: 'Brands', add: 'Add a brand', note: 'The logos appear on the page in this order.', none: 'No brands yet. Add the first one.', page: '../brands/' } };
const UP = 'M12 19V5M6 11l6-6 6 6', DOWN = 'M12 5v14M6 13l6 6 6-6';
function buttons(x, n, all) {
  const k = tab, find = c => c[k].findIndex(q => q.id === x.id), move = by => () => quick(c => { const i = find(c), j = c[k].findIndex(q => q.id === all[n + by].id); [c[k][i], c[k][j]] = [c[k][j], c[k][i]]; }, 'Order saved.').then(() => $(`[data-id="${x.id}"] [data-move="${by}"]:not(:disabled)`)?.focus());
  return make('div', { class: 'does' }, make('button', { type: 'button', 'data-move': -1, 'aria-label': `Move ${x.name} up`, title: 'Move up', disabled: n === 0, click: move(-1) }, icon(UP)), make('button', { type: 'button', 'data-move': 1, 'aria-label': `Move ${x.name} down`, title: 'Move down', disabled: n === all.length - 1, click: move(1) }, icon(DOWN)),
    make('button', { type: 'button', 'aria-label': `Edit ${x.name}`, click: () => open(k, x) }, 'Edit'), make('button', { type: 'button', 'aria-label': `${x.hidden ? 'Show' : 'Hide'} ${x.name}`, click: () => quick(c => { c[k][find(c)].hidden = !x.hidden; }, x.hidden ? 'It is on the website again.' : 'Hidden from the website.') }, x.hidden ? 'Show' : 'Hide'),
    make('button', { type: 'button', class: 'delete', 'aria-label': `Delete ${x.name}`, click: async () => { if (await sure(x.name)) quick(c => { c[k].splice(find(c), 1); }, 'Deleted.'); } }, 'Delete'));
}
// ---------- enquiries ----------
const PHONE = p => { const d = p.replace(/\D/g, ''); return /^\s*\+/.test(p) ? d : d.startsWith('00') ? d.slice(2) : d.startsWith('0') ? '971' + d.slice(1) : d.length === 9 && d[0] === '5' ? '971' + d : d; }; // 050 123 4567 → 971501234567
const when = t => { const d = new Date(t * 1000), o = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }; if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric'; return new Intl.DateTimeFormat('en-GB', o).format(d); };
function count() { const n = asks.filter(q => !q.answered).length, b = $('.new'); b.hidden = !n; b.textContent = n; b.setAttribute('aria-label', `${n} new`); document.title = (n ? `(${n}) ` : '') + 'Website portal | SHARP HD'; }
async function sort(q, change, done) { try { asks = await api('enquiries', 'POST', { id: q.id, ...change }); say(done); } catch (e) { say(e.message, true); if (e.code === 401) return enter(); asks = await api('enquiries').catch(() => asks); } draw(); }
const ask = q => make('li', { 'data-id': q.id, class: q.answered ? 'off' : undefined }, make('div', { class: 'who-asks' }, make('h2', {}, q.name), make('p', {}, make('a', { href: 'tel:' + q.phone.replace(/[^+\d]/g, '') }, q.phone)), make('p', {}, `${q.product}, ${q.service.toLowerCase()}`), make('p', {}, q.emirate), q.note && make('p', { class: 'says' }, q.note), make('div', { class: 'states' }, !q.answered && make('span', { class: 'sample' }, 'New'), q.whatsapp && make('span', { class: 'state' }, 'Also sent on WhatsApp'), make('time', { datetime: new Date(q.time * 1000).toISOString() }, when(q.time)))),
  make('div', { class: 'does' }, make('a', { href: `https://wa.me/${PHONE(q.phone)}?text=${encodeURIComponent(`Hello ${q.name}, this is SHARP HD Elevators. Thank you for your enquiry.`)}`, target: '_blank', rel: 'noopener', 'aria-label': `Reply to ${q.name} on WhatsApp` }, 'Reply on WhatsApp'), make('button', { type: 'button', 'aria-label': `Mark ${q.name} as ${q.answered ? 'new' : 'answered'}`, click: () => sort(q, { answered: !q.answered }, q.answered ? 'Marked as new.' : 'Marked as answered.') }, q.answered ? 'Mark as new' : 'Mark as answered'),
    make('button', { type: 'button', class: 'delete', 'aria-label': `Delete the enquiry from ${q.name}`, click: async () => { if (await sure(`the enquiry from ${q.name}`, 'It cannot be brought back.')) sort(q, { delete: true }, 'Deleted.'); } }, 'Delete')));
// new ones appear by themselves
async function lookAgain() { if (!content || document.hidden || $('dialog[open]')) return; try { const [now, post] = await Promise.all([api('enquiries'), api('mail')]), fresh = now.filter(q => !asks.some(o => o.id === q.id)); if (JSON.stringify([now, post]) === JSON.stringify([asks, mail])) return; asks = now; mail = post; tab === 'enquiries' ? draw() : count(); if (fresh.length) say(fresh.length > 1 ? `${fresh.length} new enquiries.` : `New enquiry from ${fresh[0].name}.`); } catch (e) { if (e.code === 401) enter(); } }
setInterval(lookAgain, 20000); document.addEventListener('visibilitychange', lookAgain);

function draw() {
  count(); const w = WORDS[tab], all = tab === 'enquiries' ? asks : content[tab], lead = all.find(p => !p.hidden), states = x => make('div', { class: 'states' }, tab === 'projects' && x === lead && make('span', { class: 'state' }, 'Opens the page'), x.hidden && make('span', { class: 'state' }, 'Hidden'), x.sample && make('span', { class: 'sample' }, 'Sample'));
  $$('[data-tab]').forEach(b => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }); $('#list').setAttribute('aria-labelledby', 'tab-' + tab); $('#desk h1').textContent = w.title; $('#desk .note').textContent = tab !== 'enquiries' || !mail.to ? w.note : mail.problem ? `The last email alert was not sent. ${mail.problem} The enquiry is safe here.` : `${w.note} Each one is also emailed to ${mail.to}.`; $('#add').textContent = w.add; $('#add').classList.toggle('solid', tab !== 'enquiries'); $('#view').href = tab === 'enquiries' ? w.page : `${w.page}?new=${content.rev}`; /* browsers keep a page for ten seconds: with the number of the last save it is always the newest one */
  const row = (x, n, all, photo, ...text) => make('li', { 'data-id': x.id, class: [x.hidden && 'off', !photo && 'bare'].filter(Boolean).join(' ') || undefined }, photo && make('img', { src: file(photo), alt: '', loading: 'lazy', style: `object-position: ${x.focus[0]}% ${x.focus[1]}%` }), make('div', {}, make('h3', {}, x.name), ...text.map(p => make('p', {}, p)), states(x)), buttons(x, n, all));
  const card = (x, n, all, more) => make('li', { 'data-id': x.id, class: [x.hidden && 'off', more].filter(Boolean).join(' ') || undefined }, make('div', { class: 'logo' }, make('img', { src: file(x.logo), alt: '', loading: 'lazy' })), make('h3', {}, x.name), x.text && make('p', {}, x.text), states(x), buttons(x, n, all));
  const lists = { enquiries: () => [make('ol', { class: 'asks' }, ...all.map(ask))], projects: () => [make('ol', { class: 'works' }, ...all.map((p, n) => row(p, n, all, p.photo, p.lift, p.emirate + (p.year ? `, ${p.year}` : ''))))],
    services: () => [['Services', 'work'], ['Lift types', 'lift']].flatMap(([title, kind]) => { const part = all.filter(s => s.kind === kind); return part.length ? [make('h2', { class: 'part' }, title), make('ol', { class: 'works' }, ...part.map((s, n) => row(s, n, part, s.photo, s.text)))] : []; }),
    clients: () => [make('ol', { class: 'makes' }, ...all.map((c, n) => card(c, n, all, 'card')))], brands: () => [make('ol', { class: 'makes' }, ...all.map((b, n) => card(b, n, all, b.colour ? 'own' : 'white')))] };
  $('#list').replaceChildren(...all.length ? lists[tab]() : [make('p', { class: 'empty' }, w.none)]);
}
$$('[data-tab]').forEach(b => { b.addEventListener('click', () => { tab = b.dataset.tab; history.replaceState(null, '', '#' + tab); draw(); b.scrollIntoView({ block: 'nearest', inline: 'center' }); }); b.addEventListener('keydown', e => { if (/^Arrow(Left|Right)$/.test(e.key)) { const t = $$('[data-tab]'), o = t[(t.indexOf(b) + (e.key === 'ArrowRight' ? 1 : t.length - 1)) % t.length]; o.click(); o.focus(); } }); });
const sure = (name, text = 'It disappears from the website. To take it off only for a while, use Hide instead.') => new Promise(done => { const d = $('#ask'); $('h2', d).textContent = `Delete ${name}?`; $('p', d).textContent = text; let yes = false; $$('button', d).forEach(b => { b.onclick = () => { yes = !!b.value; d.close(); }; }); d.onclose = () => done(yes); d.showModal(); });

/* ---------- pictures: made smaller here, before they are sent ---------- */
async function read(f) {
  let blob = f; if (/svg/.test(f.type) || /\.svg$/i.test(f.name)) { // a drawing without a size gets one, so that it comes out sharp
    const d = new DOMParser().parseFromString(await f.text(), 'image/svg+xml'), s = d.documentElement; if (s.nodeName !== 'svg') throw new Error(); const v = (s.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), w = v[2] || parseFloat(s.getAttribute('width')) || 300, h = v[3] || parseFloat(s.getAttribute('height')) || 150; if (v.length !== 4) s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('width', 1200); s.setAttribute('height', 1200 * h / w); blob = new Blob([new XMLSerializer().serializeToString(d)], { type: 'image/svg+xml' }); }
  const url = URL.createObjectURL(blob), i = new Image(); i.src = url; try { await i.decode(); } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); } return i;
}
const paper = (i, most) => { const k = Math.min(1, most / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); c.getContext('2d', { willReadFrequently: true }).drawImage(i, 0, 0, c.width, c.height); return c; };
const blob = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
async function asPhoto(f) { const i = await read(f), c = paper(i, 2200); let b = await blob(c, 'image/webp', .82); if (b?.type !== 'image/webp') b = await blob(c, 'image/jpeg', .86); /* Safari cannot write WebP */ return { b, warn: Math.max(i.naturalWidth, i.naturalHeight) < 1200 ? 'This photo is small and may look blurred on large screens.' : '' }; }
// a logo on a plain background loses that background, then its empty edges
async function asLogo(f) {
  const c = paper(await read(f), 1200), q = c.getContext('2d'), { width: W, height: H } = c, im = q.getImageData(0, 0, W, H), d = im.data, at = (x, y) => d.subarray((y * W + x) * 4, (y * W + x) * 4 + 4), corners = [at(0, 0), at(W - 1, 0), at(0, H - 1), at(W - 1, H - 1)].map(p => [...p]); let warn = '';
  if (corners.every(p => p[3] > 250)) {
    const g = corners[0]; if (corners.every(p => p.every((v, k) => Math.abs(v - g[k]) < 14))) { let far = 0; const off = new Float32Array(W * H); for (let i = 0; i < W * H; i++) { const v = Math.max(Math.abs(d[i * 4] - g[0]), Math.abs(d[i * 4 + 1] - g[1]), Math.abs(d[i * 4 + 2] - g[2])); off[i] = v; if (v > far) far = v; } if (far < 24) throw new Error(); const full = Math.min(far * .55, 110); for (let i = 0; i < W * H; i++) d[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (off[i] - 14) / (full - 14))); warn = 'The plain background was removed. Check that the logo looks right.'; }
    else warn = 'This logo has a picture or pattern behind it. Use a file with a clear background.';
  }
  let x0 = W, y0 = H, x1 = -1, y1 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 16) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (x1 < 0) throw new Error();
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').putImageData(im, -x0, -y0); return { b: await blob(o, 'image/png'), warn };
}

// the logo of a client keeps its own colours and stands on a card of one size. What is around it becomes the card
async function asCard(f) {
  const c = paper(await read(f), 1200), { width: W, height: H } = c, d = c.getContext('2d').getImageData(0, 0, W, H).data, px = i => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2], d[i * 4 + 3]], corners = [0, W - 1, W * (H - 1), W * H - 1].map(px), solid = corners.every(p => p[3] > 250), plain = solid && corners.every(p => p.every((v, k) => Math.abs(v - corners[0][k]) < 14)), o = document.createElement('canvas'), q = o.getContext('2d'); let back = '#fff', x0 = 0, y0 = 0, x1 = W - 1, y1 = H - 1;
  if (plain || !solid) { // without its empty edges
    let light = 0, seen = 0; x0 = W; y0 = H; x1 = y1 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = px(y * W + x); if (solid ? p.some((v, k) => Math.abs(v - corners[0][k]) > 20) : p[3] > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); light += p[0] * .3 + p[1] * .59 + p[2] * .11; seen++; } } if (!seen) throw new Error();
    if (solid) back = `rgb(${corners[0].slice(0, 3)})`; else if (light / seen > 200) back = '#1b2328'; // a white logo needs a dark card
  }
  o.width = 960; o.height = 681; q.fillStyle = back; q.fillRect(0, 0, 960, 681); const w = x1 - x0 + 1, h = y1 - y0 + 1, k = solid && !plain ? Math.min(960 / w, 681 / h) : Math.min(720 / w, 480 / h); q.imageSmoothingQuality = 'high'; q.drawImage(c, x0, y0, w, h, (960 - w * k) / 2, (681 - h * k) / 2, w * k, h * k);
  let b = await blob(o, 'image/webp', .88); if (b?.type !== 'image/webp') b = await blob(o, 'image/jpeg', .9); return { b, warn: Math.max(w, h) < 240 ? 'This logo is small and may look blurred.' : '' };
}

/* ---------- the forms ---------- */
// "Title: text" on each line, as it stands in the form, and back
const asLines = l => (l || []).map(([t, p]) => p ? `${t}: ${p}` : t).join('\n');
function asPairs(field, what) {
  const l = field.value.split('\n').map(x => x.trim()).filter(Boolean).map(x => { const [, t, p] = x.match(/^([^:]+):\s*(.*)$/) || [, x, '']; return [t.trim(), p.trim()]; });
  if (l.length > 24) throw new Wrong(`There is room for 24 ${what}.`, field); for (const [t, p] of l) { if (t.length > 80) throw new Wrong(`This title is too long: “${t.slice(0, 40)}…”. Put a colon after the title.`, field); if (p.length > 240) throw new Wrong(`The text after “${t}” is too long.`, field); } return l;
}
class Wrong extends Error { constructor(text, field) { super(text); this.field = field; } }
const filled = (field, text) => { if (!field.value.trim()) throw new Wrong(text, field); return field.value; };
// what is different from form to form. put: from the entry into the form, get: back again
const FORMS = {
  services: { form: '#service', one: 'service', picture: 'photo', read: asPhoto, name: 'Type the name.', put(f, s) { f.kind.value = s.kind; f.text.value = s.text; f.intro.value = s.intro || ''; f.points.value = asLines(s.points); f.specs.value = asLines(s.specs); },
    get: f => ({ kind: f.kind.value, text: filled(f.text, 'Type the short text.').replace(/\s+/g, ' '), intro: f.intro.value, points: asPairs(f.points, 'features'), specs: asPairs(f.specs, 'specifications'), focus: now.focus }) },
  projects: { form: '#project', one: 'project', picture: 'photo', read: asPhoto, name: 'Type the building name.', put(f, p) { f.lift.value = p.lift; f.emirate.value = p.emirate; f.year.value = p.year || ''; },
    get(f) { const lift = filled(f.lift, 'Type the lift type.'), year = f.year.value.trim(); if (year && !(/^\d{4}$/.test(year) && +year >= 1970 && +year <= new Date().getFullYear() + 1)) throw new Wrong('Type the year with four digits, for example 2026.', f.year); return { lift, emirate: f.emirate.value, year: year ? +year : '', focus: now.focus }; } },
  clients: { form: '#client', one: 'client', picture: 'logo', read: asCard, name: 'Type the name of the client.', put(f, c) { f.text.value = c.text || ''; }, get: f => ({ text: f.text.value }) },
  brands: { form: '#brand', one: 'brand', picture: 'logo', read: asLogo, name: 'Type the brand name.', put(f, b) { f.colour.value = b.colour ? '1' : ''; }, get: f => ({ colour: !!f.colour.value }) },
};
let now = null; // what is being edited: { kind, item, picture, focus, touched, gone }
function open(kind, item = null) {
  const k = FORMS[kind], d = $(k.form), f = $('form', d); f.reset(); now = { kind, what: k.picture, item, picture: null, focus: item?.focus ? [...item.focus] : [50, 50], touched: false, gone: false, d, f }; $('h2', d).textContent = item ? `Edit ${k.one}` : WORDS[kind].add; $('.error', d).hidden = $('[data-warn]', d).hidden = true; $$('[aria-invalid]', d).forEach(i => i.removeAttribute('aria-invalid'));
  if (item) { f.name.value = item.name; k.put(f, item); } const src = item && (item.photo || item.logo);
  look(src && file(src)); if (item?.sample) warn(k.picture === 'photo' ? 'This is a sample. Choose your own photo to replace it.' : 'This is a sample. Choose the real logo to replace it.'); d.showModal(); $('.body', d).scrollTop = 0; $('.body input:not([type=radio]), .body input:checked', d).focus();
}
const warn = text => { const w = $('[data-warn]', now.d); w.textContent = text; w.hidden = !text; };
function look(src) {
  const box = $('.drop', now.d), seen = $('.aim, .seen', box), i = $('img', seen); box.classList.toggle('full', !!src); seen.hidden = !src; if (src) i.src = src; else i.removeAttribute('src'); $('label b', box).textContent = src ? `Choose another ${now.what}` : `Choose a ${now.what}`;
  if (now.what === 'photo') { $$('[data-aim]', now.d).forEach(h => { h.hidden = !src; }); dot(); } tint();
}
function tint() { // what depends on the choices in the form
  if (now.kind === 'brands') $('.seen', now.d).classList.toggle('white', !now.f.colour.value);
  if (now.kind === 'services') $('[data-kind]', now.d).textContent = now.f.kind.value === 'lift' ? 'Shown with its photo under “Lift types”.' : 'Shown as a short text at the top of the Services page. A photo is optional and appears only on its own page.';
}
function dot() { const i = $('.aim img', now.d), m = $('.aim i', now.d); m.style.left = i.offsetLeft + i.offsetWidth * now.focus[0] / 100 + 'px'; m.style.top = i.offsetTop + i.offsetHeight * now.focus[1] / 100 + 'px'; }
const aimAt = (x, y) => { now.focus = [x, y].map(v => Math.min(100, Math.max(0, v))); now.touched = true; dot(); };
addEventListener('resize', () => now?.what === 'photo' && now.d.open && dot());
$$('.aim').forEach(a => {
  $('img', a).addEventListener('load', () => now && dot()); a.addEventListener('click', e => { const r = $('img', a).getBoundingClientRect(); aimAt((e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100); });
  a.addEventListener('keydown', e => { const by = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]; if (by) { e.preventDefault(); aimAt(now.focus[0] + by[0], now.focus[1] + by[1]); } });
});
$('[data-remove]').addEventListener('click', () => { now.picture = null; now.gone = now.touched = true; now.focus = [50, 50]; look(null); warn(''); $('.drop input', now.d).focus(); });
async function take(f) {
  if (!f) return; const mine = now; warn('Preparing the picture…'); try { const p = await FORMS[mine.kind].read(f); if (now !== mine) return; mine.picture = p.b; mine.touched = true; mine.gone = false; mine.focus = [50, 50]; $('.error', mine.d).hidden = true; look(URL.createObjectURL(p.b)); warn(p.warn); } catch { if (now === mine) warn(mine.what === 'photo' ? 'This file could not be read. Save the photo as JPG and try again.' : 'This logo could not be read. Try a PNG or SVG file.'); }
}
$$('.drop').forEach(b => { $('input', b).addEventListener('change', e => { take(e.target.files[0]); e.target.value = ''; }); for (const k of ['dragenter', 'dragover']) b.addEventListener(k, e => { e.preventDefault(); b.classList.add('over'); }); for (const k of ['dragleave', 'drop']) b.addEventListener(k, e => { e.preventDefault(); b.classList.remove('over'); }); b.addEventListener('drop', e => take(e.dataTransfer.files[0])); });
// a file dropped beside the box must not replace the page
for (const k of ['dragover', 'drop']) addEventListener(k, e => e.preventDefault());

$$(Object.values(FORMS).map(k => k.form).join()).forEach(d => {
  const f = $('form', d), bad = $('.error', d), leave = () => { if (!now.touched || confirm('Close without saving?')) d.close(); };
  f.addEventListener('input', e => { now.touched = bad.hidden = true; e.target.removeAttribute('aria-invalid'); tint(); }); $$('[data-close]', d).forEach(b => b.addEventListener('click', leave)); d.addEventListener('cancel', e => { if (e.target === d) { e.preventDefault(); leave(); } });
  f.addEventListener('submit', async e => {
    e.preventDefault(); const { kind, item, picture, gone, what } = now, k = FORMS[kind], stop = (text, field) => { bad.textContent = text; bad.hidden = false; $$('[aria-invalid]', d).forEach(i => i.removeAttribute('aria-invalid')); if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); } bad.scrollIntoView({ block: 'nearest' }); }; bad.hidden = true; let x;
    const has = picture || !gone && item?.[what]; if (!has && !(kind === 'services' && f.kind.value === 'work')) return stop(`Choose a ${what} first.`);
    try { x = { name: filled(f.name, k.name), ...k.get(f) }; } catch (w) { if (w instanceof Wrong) return stop(w.message, w.field); throw w; }
    const b = $('[type=submit]', d); b.disabled = true; b.textContent = 'Saving…';
    try {
      if (picture) { x[what] = (await api('photo', 'POST', picture)).path; x.sample = false; } else if (gone) x[what] = '';
      await save(c => { if (item) { const old = c[kind].find(q => q.id === item.id); if (!old) throw new Refused('This entry was deleted in the meantime.', 409); Object.assign(old, x); } else c[kind].push({ id: crypto.randomUUID(), ...x }); }, item?.hidden ? 'Saved. It is still hidden.' : 'Saved. It is on the website now.'); d.close();
    } catch (x) { if (x.code !== 401) stop(x.message); } b.disabled = false; b.textContent = 'Save';
  });
});
$('#add').addEventListener('click', () => tab === 'enquiries' ? openMail() : open(tab));

/* ---------- email alerts ---------- */
const server = box => { const d = (box.split('@')[1] || '').trim().toLowerCase(); return !d ? '' : /^(gmail|googlemail)\.com$/.test(d) ? 'smtp.gmail.com' : 'mail.' + d; }; // where most companies have theirs. It can be changed in the form
function hints(f) { const host = f.host.value.trim(); $('[data-gmail]', f).hidden = host !== 'smtp.gmail.com'; f.password.placeholder = mail.to && f.from.value.trim() === mail.from && host === mail.host ? 'Saved. Leave empty to keep it' : ''; }
function openMail() {
  const d = $('#mail'), f = $('form', d), p = $('[data-problem]', d); f.reset(); f.to.value = mail.to || CONTACT.email; f.from.value = mail.from || CONTACT.email; f.host.value = mail.host || server(f.from.value); hints(f);
  $('[data-off]', d).textContent = mail.to ? 'Turn off' : 'Cancel'; p.textContent = mail.problem || ''; p.hidden = !mail.problem; $('.error', d).hidden = true;
  d.showModal(); (mail.to ? f.to : f.password).focus();
}
{
  const d = $('#mail'), f = $('form', d), bad = $('.error', d), b = $('[type=submit]', d); $('[data-shut]', d).addEventListener('click', () => d.close()); f.addEventListener('input', () => { bad.hidden = true; });
  $('[data-off]', d).addEventListener('click', async () => { if (!mail.to) return d.close(); try { mail = await api('mail', 'POST', { off: true }); d.close(); draw(); say('Email alerts are off.'); } catch (x) { bad.textContent = x.message; bad.hidden = false; } });
  let was = ''; f.from.addEventListener('focus', () => { was = server(f.from.value); }); f.from.addEventListener('input', () => { const now = server(f.from.value); if (f.host.value === was) f.host.value = now; was = now; }); f.addEventListener('input', () => hints(f));
  f.addEventListener('submit', async e => { e.preventDefault(); bad.hidden = true; b.disabled = true; b.textContent = 'Sending a test…'; try { mail = await api('mail', 'POST', { to: f.to.value, from: f.from.value, host: f.host.value, password: f.password.value }); f.reset(); d.close(); draw(); say(`Saved. A test email is on its way to ${mail.to}.`); } catch (x) { if (x.code === 401) enter(); bad.textContent = x.message; bad.hidden = false; bad.scrollIntoView({ block: 'nearest' }); } b.disabled = false; b.textContent = 'Save and send a test'; });
}
enter();
