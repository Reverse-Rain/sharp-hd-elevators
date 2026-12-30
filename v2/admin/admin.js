// The client's portal: enquiries, projects and brands of the website. Everything it saves goes through the addresses under ../api/
import { CONTACT } from '../../shared/enquiry.js';
import { preview, previewApi } from '../js/preview.js'; // on GitHub Pages there is no server: the portal can be tried out there, and keeps everything in the browser
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const make = (tag, more = {}, ...inside) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(more)) { if (k === 'click') e.addEventListener('click', v); else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); } e.append(...inside.filter(Boolean)); return e; };
const root = new URL('../', location.href), file = p => new URL(p, root).href, icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
let content = null, asks = [], mail = { to: '' }, tab = ['projects', 'brands'].find(t => location.hash === '#' + t) || 'enquiries';

/* ---------- talking to the website ---------- */
class Refused extends Error { constructor(text, code) { super(text); this.code = code; } }
async function api(path, method = 'GET', body) {
  if (preview) return previewApi(path, method, body);
  const raw = body instanceof Blob; let r; try { r = await fetch(new URL('api/' + path, root), { method, cache: 'no-store', headers: body && !raw ? { 'Content-Type': 'application/json' } : {}, body: raw || !body ? body : JSON.stringify(body) }); } catch { throw new Refused('The website cannot be reached. Check the connection and try again.', 0); }
  const d = await r.json().catch(() => null); if (!d) throw new Refused('The portal is not connected yet.', 404); if (!r.ok) throw new Refused(d.error, r.status); return d;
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
async function enter() {
  $$('dialog[open]').forEach(d => d.close()); let s; try { s = await api('session'); } catch (e) { s = { off: e.message }; }
  if (s.signedIn) { [content, asks, mail] = await Promise.all([api('content'), api('enquiries'), api('mail')]); $('#door').hidden = true; $('.bar').hidden = $('#desk').hidden = false; $('#trial').hidden = !preview; return draw(); }
  const f = $('#door form'), fresh = !!s.setup; $('.bar').hidden = $('#desk').hidden = true; $('#door').hidden = false; f.dataset.to = fresh ? 'setup' : 'login'; f.password.value = ''; f.password.autocomplete = fresh ? 'new-password' : 'current-password';
  $('h1', f).textContent = s.off ? 'Not available' : fresh ? 'Create your sign-in' : 'Sign in'; $('.note', f).textContent = s.off || (fresh ? 'Choose the email and password for this portal. Use at least 10 characters for the password.' : 'Read the enquiries, and change the projects and brands on the website.'); $('.btn', f).textContent = fresh ? 'Create sign-in' : 'Sign in'; $$('.field, .btn', f).forEach(x => { x.hidden = !!s.off; }); if (s.preview) return welcome(f); if (!s.off) f.email.focus();
}
const welcome = f => { $('.note', f).textContent = 'This is a test version of your portal. Use the test email and password you received, not a password of your own.'; f.email.autocomplete = f.password.autocomplete = 'off'; f.email.focus(); }; // preview only
$('#trial button').addEventListener('click', async () => { if (!confirm('Remove your changes and start again with the samples?')) return; await api('reset', 'POST'); await enter(); say('The test version starts again.'); });
if (preview) $('#list').addEventListener('click', e => { if (e.target.closest('.asks a')) { e.preventDefault(); say('This is a sample enquiry. In your portal, this button contacts the visitor.'); } });
$('#door form').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, bad = $('.error', f), b = $('.btn', f); bad.hidden = true; b.disabled = true;
  try { await api(f.dataset.to, 'POST', { email: f.email.value, password: f.password.value }); await enter(); } catch (x) { bad.textContent = x.message; bad.hidden = false; f.password.focus(); } b.disabled = false;
});
$('#out').addEventListener('click', async () => { await api('logout', 'POST').catch(() => {}); content = null; asks = []; mail = { to: '' }; $('#mail form').reset(); count(); $('#list').replaceChildren(); enter(); });

/* ---------- the lists ---------- */
const WORDS = { enquiries: { title: 'Enquiries', add: 'Email alerts', note: 'Sent with the form on the website. The newest is at the top.', none: 'No enquiries yet. New ones appear here by themselves.', page: '../#f0' }, projects: { title: 'Our work', add: 'Add a project', note: 'The first project fills the whole screen at the top of the page. Put your best wide photo there.', none: 'No projects yet. Add the first one.', page: '../work/' }, brands: { title: 'Brands', add: 'Add a brand', note: 'The logos appear on the page in this order.', none: 'No brands yet. Add the first one.', page: '../brands/' } };
const UP = 'M12 19V5M6 11l6-6 6 6', DOWN = 'M12 5v14M6 13l6 6 6-6';
function buttons(x, n, all) {
  const k = tab, find = c => c[k].findIndex(q => q.id === x.id), move = by => () => quick(c => { const i = find(c); c[k].splice(i + by, 0, ...c[k].splice(i, 1)); }, 'Order saved.').then(() => $(`[data-id="${x.id}"] [data-move="${by}"]:not(:disabled)`)?.focus());
  return make('div', { class: 'does' }, make('button', { type: 'button', 'data-move': -1, 'aria-label': `Move ${x.name} up`, title: 'Move up', disabled: n === 0, click: move(-1) }, icon(UP)), make('button', { type: 'button', 'data-move': 1, 'aria-label': `Move ${x.name} down`, title: 'Move down', disabled: n === all.length - 1, click: move(1) }, icon(DOWN)),
    make('button', { type: 'button', 'aria-label': `Edit ${x.name}`, click: () => open(k, x) }, 'Edit'), make('button', { type: 'button', 'aria-label': `${x.hidden ? 'Show' : 'Hide'} ${x.name}`, click: () => quick(c => { c[k][find(c)].hidden = !x.hidden; }, (x.hidden ? 'It is on the website again.' : 'Hidden from the website.') + (preview ? ' Only in this test version.' : '')) }, x.hidden ? 'Show' : 'Hide'),
    make('button', { type: 'button', class: 'delete', 'aria-label': `Delete ${x.name}`, click: async () => { if (await sure(x.name)) quick(c => { c[k].splice(find(c), 1); }, 'Deleted.'); } }, 'Delete'));
}
// ---------- enquiries ----------
const PHONE = p => { const d = p.replace(/\D/g, ''); return /^\s*\+/.test(p) ? d : d.startsWith('00') ? d.slice(2) : d.startsWith('0') ? '971' + d.slice(1) : d.length === 9 && d[0] === '5' ? '971' + d : d; }; // 050 123 4567 → 971501234567
const when = t => { const d = new Date(t * 1000), o = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }; if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric'; return new Intl.DateTimeFormat('en-GB', o).format(d); };
function count() { const n = asks.filter(q => !q.answered).length, b = $('.new'); b.hidden = !n; b.textContent = n; b.setAttribute('aria-label', `${n} new`); document.title = (n ? `(${n}) ` : '') + 'Website portal | SHARP HD'; }
async function sort(q, change, done) { try { asks = await api('enquiries', 'POST', { id: q.id, ...change }); say(done); } catch (e) { say(e.message, true); if (e.code === 401) return enter(); asks = await api('enquiries').catch(() => asks); } draw(); }
const ask = q => make('li', { 'data-id': q.id, class: q.answered ? 'off' : undefined }, make('div', { class: 'who-asks' }, make('h2', {}, q.name), make('p', {}, make('a', { href: 'tel:' + q.phone.replace(/[^+\d]/g, '') }, q.phone)), make('p', {}, `${q.product}, ${q.service.toLowerCase()}`), make('p', {}, q.emirate), q.note && make('p', { class: 'says' }, q.note), make('div', { class: 'states' }, !q.answered && make('span', { class: 'sample' }, 'New'), q.sample && make('span', { class: 'state' }, 'Sample'), q.whatsapp && make('span', { class: 'state' }, 'Also sent on WhatsApp'), make('time', { datetime: new Date(q.time * 1000).toISOString() }, when(q.time)))),
  make('div', { class: 'does' }, make('a', { href: `https://wa.me/${PHONE(q.phone)}?text=${encodeURIComponent(`Hello ${q.name}, this is SHARP HD Elevators. Thank you for your enquiry.`)}`, target: '_blank', rel: 'noopener', 'aria-label': `Reply to ${q.name} on WhatsApp` }, 'Reply on WhatsApp'), make('button', { type: 'button', 'aria-label': `Mark ${q.name} as ${q.answered ? 'new' : 'answered'}`, click: () => sort(q, { answered: !q.answered }, q.answered ? 'Marked as new.' : 'Marked as answered.') }, q.answered ? 'Mark as new' : 'Mark as answered'),
    make('button', { type: 'button', class: 'delete', 'aria-label': `Delete the enquiry from ${q.name}`, click: async () => { if (await sure(`the enquiry from ${q.name}`, 'It cannot be brought back.')) sort(q, { delete: true }, 'Deleted.'); } }, 'Delete')));
// new ones appear by themselves
async function lookAgain() { if (!content || document.hidden || $('dialog[open]')) return; try { const [now, post] = await Promise.all([api('enquiries'), api('mail')]), fresh = now.filter(q => !asks.some(o => o.id === q.id)); if (JSON.stringify([now, post]) === JSON.stringify([asks, mail])) return; asks = now; mail = post; tab === 'enquiries' ? draw() : count(); if (fresh.length) say(fresh.length > 1 ? `${fresh.length} new enquiries.` : `New enquiry from ${fresh[0].name}.`); } catch (e) { if (e.code === 401) enter(); } }
setInterval(lookAgain, 20000); document.addEventListener('visibilitychange', lookAgain);

function draw() {
  count(); const w = WORDS[tab], all = tab === 'enquiries' ? asks : content[tab], lead = all.find(p => !p.hidden), states = x => make('div', { class: 'states' }, tab === 'projects' && x === lead && make('span', { class: 'state' }, 'Opens the page'), x.hidden && make('span', { class: 'state' }, 'Hidden'), x.sample && make('span', { class: 'sample' }, 'Sample'));
  $$('[data-tab]').forEach(b => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }); $('#list').setAttribute('aria-labelledby', 'tab-' + tab); $('#desk h1').textContent = w.title; $('#desk .note').textContent = tab !== 'enquiries' || !mail.to ? w.note : mail.problem ? `The last email alert was not sent. ${mail.problem} The enquiry is safe here.` : `${w.note} Each one is also emailed to ${mail.to}.`; $('#add').textContent = w.add; $('#add').classList.toggle('solid', tab !== 'enquiries'); $('#view').href = w.page;
  $('#list').replaceChildren(!all.length ? make('p', { class: 'empty' }, w.none) : tab === 'enquiries' ? make('ol', { class: 'asks' }, ...all.map(ask)) : tab === 'projects'
    ? make('ol', { class: 'works' }, ...all.map((p, n) => make('li', { 'data-id': p.id, class: p.hidden ? 'off' : undefined }, make('img', { src: file(p.photo), alt: '', loading: 'lazy', style: `object-position: ${p.focus[0]}% ${p.focus[1]}%` }), make('div', {}, make('h2', {}, p.name), make('p', {}, p.lift), make('p', {}, p.emirate + (p.year ? `, ${p.year}` : '')), states(p)), buttons(p, n, all))))
    : make('ol', { class: 'makes' }, ...all.map((b, n) => make('li', { 'data-id': b.id, class: [b.hidden && 'off', b.colour && 'own'].filter(Boolean).join(' ') || undefined }, make('div', { class: 'logo' }, make('img', { src: file(b.logo), alt: '' })), make('h2', {}, b.name), states(b), buttons(b, n, all)))));
}
$$('[data-tab]').forEach(b => { b.addEventListener('click', () => { tab = b.dataset.tab; history.replaceState(null, '', '#' + tab); draw(); }); b.addEventListener('keydown', e => { if (/^Arrow(Left|Right)$/.test(e.key)) { const t = $$('[data-tab]'), o = t[(t.indexOf(b) + (e.key === 'ArrowRight' ? 1 : t.length - 1)) % t.length]; o.click(); o.focus(); } }); });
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

/* ---------- the two forms ---------- */
let now = null; // what is being edited: { kind, item, picture, focus, touched }
function open(kind, item = null) {
  const d = $(kind === 'projects' ? '#project' : '#brand'), f = $('form', d); f.reset(); now = { kind, item, picture: null, focus: item?.focus ? [...item.focus] : [50, 50], touched: false, d, f }; $('h2', d).textContent = item ? 'Edit ' + (kind === 'projects' ? 'project' : 'brand') : WORDS[kind].add; $('.error', d).hidden = $('[data-warn]', d).hidden = true; $$('[aria-invalid]', d).forEach(i => i.removeAttribute('aria-invalid'));
  if (item) { f.name.value = item.name; if (kind === 'projects') { f.lift.value = item.lift; f.emirate.value = item.emirate; f.year.value = item.year || ''; } else f.colour.value = item.colour ? '1' : ''; }
  look(item && file(item.photo || item.logo)); if (item?.sample) warn(kind === 'projects' ? 'This is a sample. Choose your own photo to replace it.' : 'This is a sample. Choose the real logo to replace it.'); d.showModal(); $('.body', d).scrollTop = 0; $('.drop input', d).focus();
}
const warn = text => { const w = $('[data-warn]', now.d); w.textContent = text; w.hidden = !text; };
function look(src) {
  const box = $('.drop', now.d), seen = $('.aim, .seen', box), i = $('img', seen); box.classList.toggle('full', !!src); seen.hidden = !src; if (src) i.src = src; else i.removeAttribute('src'); $('label b', box).textContent = src ? (now.kind === 'projects' ? 'Choose another photo' : 'Choose another logo') : (now.kind === 'projects' ? 'Choose a photo' : 'Choose a logo');
  if (now.kind === 'projects') { $('[data-aim]', now.d).hidden = !src; dot(); } else tint();
}
const tint = () => $('.seen', now.d).classList.toggle('white', !now.f.colour.value);
function dot() { const i = $('#project .aim img'), m = $('#project .aim i'); m.style.left = i.offsetLeft + i.offsetWidth * now.focus[0] / 100 + 'px'; m.style.top = i.offsetTop + i.offsetHeight * now.focus[1] / 100 + 'px'; }
const aimAt = (x, y) => { now.focus = [x, y].map(v => Math.min(100, Math.max(0, v))); now.touched = true; dot(); };
$('#project .aim img').addEventListener('load', () => now && dot()); addEventListener('resize', () => now?.kind === 'projects' && now.d.open && dot());
$('.aim').addEventListener('click', e => { const r = $('.aim img').getBoundingClientRect(); aimAt((e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100); });
$('.aim').addEventListener('keydown', e => { const by = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]; if (by) { e.preventDefault(); aimAt(now.focus[0] + by[0], now.focus[1] + by[1]); } });
async function take(f) {
  if (!f) return; const mine = now; warn('Preparing the picture…'); try { const p = await (mine.kind === 'projects' ? asPhoto : asLogo)(f); if (now !== mine) return; mine.picture = p.b; mine.touched = true; mine.focus = [50, 50]; $('.error', mine.d).hidden = true; look(URL.createObjectURL(p.b)); warn(p.warn); } catch { if (now === mine) warn(mine.kind === 'projects' ? 'This file could not be read. Save the photo as JPG and try again.' : 'This logo could not be read. Try a PNG or SVG file.'); }
}
$$('.drop').forEach(b => { $('input', b).addEventListener('change', e => { take(e.target.files[0]); e.target.value = ''; }); for (const k of ['dragenter', 'dragover']) b.addEventListener(k, e => { e.preventDefault(); b.classList.add('over'); }); for (const k of ['dragleave', 'drop']) b.addEventListener(k, e => { e.preventDefault(); b.classList.remove('over'); }); b.addEventListener('drop', e => take(e.dataTransfer.files[0])); });
// a file dropped beside the box must not replace the page
for (const k of ['dragover', 'drop']) addEventListener(k, e => e.preventDefault());

$$('#project, #brand').forEach(d => {
  const f = $('form', d), bad = $('.error', d), leave = () => { if (!now.touched || confirm('Close without saving?')) d.close(); };
  f.addEventListener('input', e => { now.touched = bad.hidden = true; e.target.removeAttribute('aria-invalid'); if (now.kind === 'brands') tint(); }); $$('[data-close]', d).forEach(b => b.addEventListener('click', leave)); d.addEventListener('cancel', e => { if (e.target === d) { e.preventDefault(); leave(); } });
  f.addEventListener('submit', async e => {
    e.preventDefault(); const { kind, item, picture, focus } = now, project = kind === 'projects', stop = (text, field) => { bad.textContent = text; bad.hidden = false; $$('[aria-invalid]', d).forEach(i => i.removeAttribute('aria-invalid')); if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); } bad.scrollIntoView({ block: 'nearest' }); }; bad.hidden = true;
    if (!item && !picture) return stop(project ? 'Choose a photo first.' : 'Choose a logo first.'); if (!f.name.value.trim()) return stop(project ? 'Type the building name.' : 'Type the brand name.', f.name);
    const year = project ? f.year.value.trim() : ''; if (project) { if (!f.lift.value.trim()) return stop('Type the lift type.', f.lift); if (year && !(/^\d{4}$/.test(year) && +year >= 1970 && +year <= new Date().getFullYear() + 1)) return stop('Type the year with four digits, for example 2026.', f.year); }
    const b = $('[type=submit]', d); b.disabled = true; b.textContent = 'Saving…';
    try {
      const path = picture ? (await api('photo', 'POST', picture)).path : null, x = project ? { name: f.name.value, lift: f.lift.value, emirate: f.emirate.value, year: year ? +year : '', focus } : { name: f.name.value, colour: !!f.colour.value }; if (path) { x[project ? 'photo' : 'logo'] = path; x.sample = false; }
      await save(c => { if (item) { const old = c[kind].find(q => q.id === item.id); if (!old) throw new Refused('This entry was deleted in the meantime.', 409); Object.assign(old, x); } else c[kind].push({ id: crypto.randomUUID(), ...x }); }, item?.hidden ? 'Saved. It is still hidden.' : preview ? 'Saved in this test version. Select “View the page” to see it.' : 'Saved. It is on the website now.'); d.close();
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
  if (preview) { $$('input', f).forEach(i => { i.disabled = true; }); f.password.closest('.field').hidden = $('[type=submit]', f).hidden = true; $('[data-off]', d).textContent = 'Close'; $('.note', f).textContent = 'Get an email for every new enquiry. You can switch this on when the portal is ready for use.'; $('[data-how]', f).textContent = 'The alerts are sent from your own mailbox, so no other service is needed.'; return d.showModal(); }
  d.showModal(); (mail.to ? f.to : f.password).focus();
}
{
  const d = $('#mail'), f = $('form', d), bad = $('.error', d), b = $('[type=submit]', d); $('[data-shut]', d).addEventListener('click', () => d.close()); f.addEventListener('input', () => { bad.hidden = true; });
  $('[data-off]', d).addEventListener('click', async () => { if (!mail.to) return d.close(); try { mail = await api('mail', 'POST', { off: true }); d.close(); draw(); say('Email alerts are off.'); } catch (x) { bad.textContent = x.message; bad.hidden = false; } });
  let was = ''; f.from.addEventListener('focus', () => { was = server(f.from.value); }); f.from.addEventListener('input', () => { const now = server(f.from.value); if (f.host.value === was) f.host.value = now; was = now; }); f.addEventListener('input', () => hints(f));
  f.addEventListener('submit', async e => { e.preventDefault(); bad.hidden = true; b.disabled = true; b.textContent = 'Sending a test…'; try { mail = await api('mail', 'POST', { to: f.to.value, from: f.from.value, host: f.host.value, password: f.password.value }); f.reset(); d.close(); draw(); say(`Saved. A test email is on its way to ${mail.to}.`); } catch (x) { if (x.code === 401) enter(); bad.textContent = x.message; bad.hidden = false; bad.scrollIntoView({ block: 'nearest' }); } b.disabled = false; b.textContent = 'Save and send a test'; });
}
enter();
